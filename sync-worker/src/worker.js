/**
 * Pantheon Sync v1 — Cloudflare Workers + D1 (5 GB Ücretsiz, Kartsız)
 * Uçtan uca şifreli (AES-256-GCM) state + tekilleştirilmiş blob senkronizasyonu.
 *
 * Uç noktalar:
 *   GET  /sync/health       -> Bağlantı & D1 istatistikleri
 *   GET  /sync/meta         -> Hafif revizyon kontrolü { rev, updatedAt, deviceId }
 *   GET  /sync/state        -> Sunucudaki son şifreli state + blob anahtarları
 *   PUT  /sync/state        -> Optimistic locking (baseRev) ile state yazma (409 Conflict destekli)
 *   POST /sync/blobs/check  -> Eksik blob anahtarlarını toplu sorgulama
 *   GET  /sync/blob/:key    -> Tekil şifreli blob indirme
 *   PUT  /sync/blob/:key    -> Tekil şifreli blob yükleme
 *   POST /sync/blobs/gc     -> Artık referans verilmeyen yetim blob'ları temizleme
 */

const MAX_STATE_BYTES = 4 * 1024 * 1024; // 4 MB (metin + yapısal JSON için fazlasıyla yeterli)
const MAX_BLOB_BYTES = 4 * 1024 * 1024;  // 4 MB (WebP görseller & 2 MB özel sesler)

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin === "null" ? "*" : origin,
    "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
  };
}

function jsonResp(request, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(request),
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}

function checkAuth(request, env) {
  const expected = env && env.SYNC_TOKEN ? String(env.SYNC_TOKEN).trim() : "";
  if (!expected) return { ok: false, status: 500, error: "SYNC_TOKEN sunucuda tanımlı değil" };
  const auth = request.headers.get("Authorization") || "";
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!m || !timingSafeEqual(m[1].trim(), expected)) {
    return { ok: false, status: 401, error: "Yetkisiz erişim (token hatalı)" };
  }
  return { ok: true };
}

function sanitizeBlobKey(raw) {
  const k = decodeURIComponent(String(raw || "")).trim();
  if (!k || k.length > 128 || !/^[a-zA-Z0-9._-]+$/.test(k)) return null;
  return k;
}

let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS sync_state (id INTEGER PRIMARY KEY CHECK (id = 1), rev INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0, device_id TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL DEFAULT '', blob_keys TEXT NOT NULL DEFAULT '[]')"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS sync_blobs (blob_key TEXT PRIMARY KEY, data TEXT NOT NULL, size_bytes INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0)"
    ),
  ]);
  schemaReady = true;
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (path === "/" && request.method === "GET") {
      return jsonResp(request, { service: "pantheon-sync", version: 1, ok: true });
    }

    const auth = checkAuth(request, env);
    if (!auth.ok) return jsonResp(request, { ok: false, error: auth.error }, auth.status);

    if (!env || !env.DB) {
      return jsonResp(request, { ok: false, error: "D1 veritabanı (DB) bağlı değil" }, 500);
    }

    try {
      await ensureSchema(env.DB);

      // 1. Sağlık & istatistikler
      if (path === "/sync/health" && request.method === "GET") {
        const st = await env.DB.prepare("SELECT rev, updated_at, device_id, length(payload) AS state_bytes FROM sync_state WHERE id = 1").first();
        const bl = await env.DB.prepare("SELECT COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS total_bytes FROM sync_blobs").first();
        return jsonResp(request, {
          ok: true,
          rev: st ? st.rev : 0,
          updatedAt: st ? st.updated_at : 0,
          deviceId: st ? st.device_id : "",
          stateBytes: st ? st.state_bytes : 0,
          blobCount: bl ? bl.count : 0,
          blobBytes: bl ? bl.total_bytes : 0,
        });
      }

      // 2. Hafif revizyon kontrolü
      if (path === "/sync/meta" && request.method === "GET") {
        const st = await env.DB.prepare("SELECT rev, updated_at, device_id FROM sync_state WHERE id = 1").first();
        return jsonResp(request, {
          ok: true,
          rev: st ? st.rev : 0,
          updatedAt: st ? st.updated_at : 0,
          deviceId: st ? st.device_id : "",
        });
      }

      // 3. State çekme
      if (path === "/sync/state" && request.method === "GET") {
        const st = await env.DB.prepare("SELECT rev, updated_at, device_id, payload, blob_keys FROM sync_state WHERE id = 1").first();
        if (!st) {
          return jsonResp(request, { ok: true, rev: 0, updatedAt: 0, deviceId: "", payload: null, blobKeys: [] });
        }
        let blobKeys = [];
        try { blobKeys = JSON.parse(st.blob_keys || "[]"); } catch (_) {}
        return jsonResp(request, {
          ok: true,
          rev: st.rev,
          updatedAt: st.updated_at,
          deviceId: st.device_id,
          payload: st.payload,
          blobKeys,
        });
      }

      // 4. State yazma (Atomik Optimistic Locking — baseRev eşleşmezse 409 Conflict)
      if (path === "/sync/state" && request.method === "PUT") {
        const body = await request.json().catch(() => null);
        if (!body || typeof body.payload !== "string" || !body.payload) {
          return jsonResp(request, { ok: false, error: "Geçersiz payload" }, 400);
        }
        if (body.payload.length > MAX_STATE_BYTES) {
          return jsonResp(request, { ok: false, error: "State boyutu sınırı aşıyor (4 MB)" }, 413);
        }

        const baseRev = Number.isInteger(body.baseRev) ? body.baseRev : 0;
        const deviceId = String(body.deviceId || "").slice(0, 64);
        const updatedAt = Number.isFinite(Number(body.updatedAt)) ? Math.floor(Number(body.updatedAt)) : Date.now();
        const blobKeys = Array.isArray(body.blobKeys) ? body.blobKeys.filter((k) => typeof k === "string").slice(0, 5000) : [];
        const blobKeysJson = JSON.stringify(blobKeys);

        const buildConflictResp = async () => {
          const cur = await env.DB.prepare("SELECT rev, updated_at, device_id, payload, blob_keys FROM sync_state WHERE id = 1").first();
          let curBlobKeys = [];
          try { curBlobKeys = JSON.parse((cur && cur.blob_keys) || "[]"); } catch (_) {}
          return jsonResp(request, {
            ok: false,
            conflict: true,
            rev: cur ? cur.rev : 0,
            updatedAt: cur ? cur.updated_at : 0,
            deviceId: cur ? cur.device_id : "",
            payload: cur ? cur.payload : null,
            blobKeys: curBlobKeys,
          }, 409);
        };

        if (body.force) {
          const cur = await env.DB.prepare("SELECT rev FROM sync_state WHERE id = 1").first();
          const nextRev = (cur ? cur.rev : 0) + 1;
          await env.DB.prepare(
            "INSERT INTO sync_state (id, rev, updated_at, device_id, payload, blob_keys) VALUES (1, ?, ?, ?, ?, ?) " +
            "ON CONFLICT(id) DO UPDATE SET rev = excluded.rev, updated_at = excluded.updated_at, device_id = excluded.device_id, payload = excluded.payload, blob_keys = excluded.blob_keys"
          ).bind(nextRev, updatedAt, deviceId, body.payload, blobKeysJson).run();
          return jsonResp(request, { ok: true, rev: nextRev, updatedAt });
        }

        if (baseRev === 0) {
          const ins = await env.DB.prepare(
            "INSERT OR IGNORE INTO sync_state (id, rev, updated_at, device_id, payload, blob_keys) VALUES (1, 1, ?, ?, ?, ?)"
          ).bind(updatedAt, deviceId, body.payload, blobKeysJson).run();
          if (ins && ins.meta && ins.meta.changes === 1) {
            return jsonResp(request, { ok: true, rev: 1, updatedAt });
          }
          return await buildConflictResp();
        }

        const upd = await env.DB.prepare(
          "UPDATE sync_state SET rev = rev + 1, updated_at = ?, device_id = ?, payload = ?, blob_keys = ? WHERE id = 1 AND rev = ?"
        ).bind(updatedAt, deviceId, body.payload, blobKeysJson, baseRev).run();
        if (upd && upd.meta && upd.meta.changes === 1) {
          return jsonResp(request, { ok: true, rev: baseRev + 1, updatedAt });
        }
        return await buildConflictResp();
      }

      // 5. Eksik blob anahtarlarını toplu sorgula
      if (path === "/sync/blobs/check" && request.method === "POST") {
        const body = await request.json().catch(() => null);
        const keys = Array.isArray(body && body.keys) ? body.keys.map(sanitizeBlobKey).filter(Boolean) : [];
        if (!keys.length) return jsonResp(request, { ok: true, existing: [], missing: [] });

        const existingSet = new Set();
        // SQLite bind limiti için 80'lik parçalar halinde sorgula
        for (let i = 0; i < keys.length; i += 80) {
          const chunk = keys.slice(i, i + 80);
          const placeholders = chunk.map(() => "?").join(",");
          const res = await env.DB.prepare("SELECT blob_key FROM sync_blobs WHERE blob_key IN (" + placeholders + ")").bind(...chunk).all();
          (res.results || []).forEach((r) => existingSet.add(r.blob_key));
        }
        const existing = keys.filter((k) => existingSet.has(k));
        const missing = keys.filter((k) => !existingSet.has(k));
        return jsonResp(request, { ok: true, existing, missing });
      }

      // 6. Yetim blob temizliği (GC)
      if (path === "/sync/blobs/gc" && request.method === "POST") {
        const body = await request.json().catch(() => null);
        const keep = new Set(Array.isArray(body && body.keepKeys) ? body.keepKeys.map(sanitizeBlobKey).filter(Boolean) : []);
        const allRes = await env.DB.prepare("SELECT blob_key FROM sync_blobs").all();
        const toDelete = (allRes.results || []).map((r) => r.blob_key).filter((k) => !keep.has(k));
        for (let i = 0; i < toDelete.length; i += 80) {
          const chunk = toDelete.slice(i, i + 80);
          const placeholders = chunk.map(() => "?").join(",");
          await env.DB.prepare("DELETE FROM sync_blobs WHERE blob_key IN (" + placeholders + ")").bind(...chunk).run();
        }
        return jsonResp(request, { ok: true, deleted: toDelete.length });
      }

      // 7. Tekil blob indir / yükle (/sync/blob/:key)
      if (path.startsWith("/sync/blob/")) {
        const key = sanitizeBlobKey(path.slice("/sync/blob/".length));
        if (!key) return jsonResp(request, { ok: false, error: "Geçersiz blob anahtarı" }, 400);

        if (request.method === "GET") {
          const row = await env.DB.prepare("SELECT data, size_bytes, updated_at FROM sync_blobs WHERE blob_key = ?").bind(key).first();
          if (!row) return jsonResp(request, { ok: false, error: "Blob bulunamadı" }, 404);
          return jsonResp(request, { ok: true, key, data: row.data, sizeBytes: row.size_bytes, updatedAt: row.updated_at });
        }

        if (request.method === "PUT") {
          const body = await request.json().catch(() => null);
          const data = body && typeof body.data === "string" ? body.data : "";
          if (!data) return jsonResp(request, { ok: false, error: "Boş blob verisi" }, 400);
          if (data.length > MAX_BLOB_BYTES) {
            return jsonResp(request, { ok: false, error: "Blob boyutu sınırı aşıyor (4 MB)" }, 413);
          }
          const now = Date.now();
          await env.DB.prepare(
            "INSERT INTO sync_blobs (blob_key, data, size_bytes, updated_at) VALUES (?, ?, ?, ?) " +
            "ON CONFLICT(blob_key) DO UPDATE SET data = excluded.data, size_bytes = excluded.size_bytes, updated_at = excluded.updated_at"
          ).bind(key, data, data.length, now).run();
          return jsonResp(request, { ok: true, key, sizeBytes: data.length });
        }
      }

      return jsonResp(request, { ok: false, error: "Bilinmeyen uç nokta" }, 404);
    } catch (err) {
      return jsonResp(request, { ok: false, error: String(err && err.message ? err.message : err) }, 500);
    }
  },
};
