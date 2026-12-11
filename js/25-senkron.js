"use strict";
/* js/25-senkron.js — Pantheon Bulut Senkronizasyon Motoru (Cloudflare Workers + D1 + AES-256-GCM E2EE)
   - Uçtan uca şifreleme (AES-256-GCM + PBKDF2 100k): sunucu içeriği asla okuyamaz
   - Tekilleştirilmiş nhblob:// senkronu (resimler/sesler yalnızca eksikse yüklenir/indirilir)
   - 409 Conflict'te widget/takvim/alışkanlık bazlı akıllı birleştirme (Smart Merge)
   - Tek tıkla cihaz eşleştirme kodu (PANTHEON-SYNC:...)
   - Çevrimdışı kuyruk + 2.5 sn debounce push + 30 sn hafif meta kontrolü */

(function initPantheonSync() {
  const CFG_KEY = "pantheon-sync-cfg-v1";
  const E2EE_PREFIX = "NHSYNC_E2EE_V1:";
  const PAIRING_PREFIX = "PANTHEON-SYNC:";
  const CLOUD_QUOTA_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB (Cloudflare D1 ücretsiz katman)
  const PBKDF2_ITERS = 100000;
  const PUSH_DEBOUNCE_MS = 2500;
  const META_POLL_MS = 15000;
  const FETCH_TIMEOUT_MS = 15000;

  let syncBusy = false;
  let tabRev = null; // Bu sekmenin bellekteki son uygulanan revizyonu (aynı tarayıcıdaki 2 sekmenin birbirini görmesi için)
  let pushTimer = null;
  let pollTimer = null;
  let pendingPushAfterBusy = false;
  let suppressPush = false;
  let localDirty = false;
  let lastCloudGcAt = 0;
  let lastPushedBlobCount = null;
  let statusState = "idle"; // "idle" | "syncing" | "synced" | "offline" | "error"
  let statusMessage = "";
  const listeners = new Set();

  function isStandaloneOsWidgetWindow() {
    try {
      return !!(window.__PANTHEON_OS_WIDGET__ || new URLSearchParams(window.location.search || "").get("osWidget"));
    } catch (_) {
      return false;
    }
  }

  function generateDeviceId() {
    const isMob = typeof window !== "undefined" && window.innerWidth <= 768;
    const prefix = isMob ? "mob" : "pc";
    return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function loadConfig() {
    const def = {
      enabled: false,
      url: "",
      token: "",
      passphrase: "",
      deviceId: "",
      lastRev: 0,
      lastSyncAt: 0,
      lastError: "",
      lastUsage: null,
    };
    try {
      const raw = localStorage.getItem(CFG_KEY);
      if (raw) Object.assign(def, JSON.parse(raw));
    } catch (_) {}
    if (!def.deviceId) {
      def.deviceId = generateDeviceId();
      saveConfig(def);
    }
    return def;
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    } catch (_) {}
    emitStatus();
  }

  function patchConfig(patch) {
    const next = Object.assign(loadConfig(), patch || {});
    saveConfig(next);
    return next;
  }

  function normalizeBaseUrl(raw) {
    let u = String(raw || "").trim().replace(/\/+$/, "");
    if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;
    return u;
  }

  function setStatus(nextState, msg) {
    statusState = nextState;
    statusMessage = msg || "";
    emitStatus();
  }

  function emitStatus() {
    const cfg = loadConfig();
    const snap = {
      enabled: !!cfg.enabled,
      state: statusState,
      message: statusMessage,
      lastRev: cfg.lastRev || 0,
      lastSyncAt: cfg.lastSyncAt || 0,
      lastError: cfg.lastError || "",
    };
    listeners.forEach((fn) => {
      try { fn(snap); } catch (_) {}
    });
    updateInlineSyncBadges(snap);
  }

  function updateInlineSyncBadges(snap) {
    document.querySelectorAll(".sync-live-status").forEach((el) => {
      el.dataset.syncState = snap.enabled ? snap.state : "off";
      const txtEl = el.querySelector(".sync-live-txt");
      if (!txtEl) return;
      if (!snap.enabled) {
        txtEl.textContent = "Kapalı";
      } else if (snap.state === "syncing") {
        txtEl.textContent = snap.message || "Eşitleniyor…";
      } else if (snap.state === "error") {
        txtEl.textContent = snap.message || snap.lastError || "Senkron hatası";
      } else if (snap.state === "offline") {
        txtEl.textContent = "Çevrimdışı (beklemede)";
      } else if (snap.lastSyncAt) {
        const d = new Date(snap.lastSyncAt);
        const hm = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
        txtEl.textContent = "Eşitlendi · " + hm + " (v" + (snap.lastRev || 0) + ")";
      } else {
        txtEl.textContent = "Hazır (henüz eşitlenmedi)";
      }
    });
  }

  /* ================= AES-256-GCM E2EE (Web Crypto API) ================= */
  function bytesToBase64(bytes) {
    let bin = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function deriveAesKey(passphrase, saltBytes) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("Bu ortamda Web Crypto (AES-GCM) desteklenmiyor.");
    }
    const enc = new TextEncoder();
    const keyMat = await crypto.subtle.importKey(
      "raw",
      enc.encode(String(passphrase)),
      { name: "PBKDF2" },
      false,
      ["deriveKey"]
    );
    const iters = (typeof window !== "undefined" && Number(window.__NH_SYNC_TEST_ITERS__)) || PBKDF2_ITERS;
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations: iters, hash: "SHA-256" },
      keyMat,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptText(plainText, passphrase) {
    if (!passphrase) throw new Error("E2EE şifreleme parolası boş olamaz.");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(passphrase, salt);
    const enc = new TextEncoder();
    const cipherBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      enc.encode(String(plainText))
    );
    const cipherBytes = new Uint8Array(cipherBuf);
    const combined = new Uint8Array(16 + 12 + cipherBytes.length);
    combined.set(salt, 0);
    combined.set(iv, 16);
    combined.set(cipherBytes, 28);
    return E2EE_PREFIX + bytesToBase64(combined);
  }

  async function decryptText(payloadStr, passphrase) {
    if (typeof payloadStr !== "string") throw new Error("Geçersiz şifreli veri.");
    if (!payloadStr.startsWith(E2EE_PREFIX)) {
      throw new Error("Bilinmeyen şifreleme biçimi.");
    }
    if (!passphrase) throw new Error("E2EE parolası gerekli.");
    const combined = base64ToBytes(payloadStr.slice(E2EE_PREFIX.length));
    if (combined.length < 29) throw new Error("Şifreli veri bozuk.");
    const salt = combined.slice(0, 16);
    const iv = combined.slice(16, 28);
    const cipherBytes = combined.slice(28);
    const key = await deriveAesKey(passphrase, salt);
    try {
      const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipherBytes);
      return new TextDecoder().decode(plainBuf);
    } catch (_) {
      throw new Error("Senkron şifreleme parolası hatalı.");
    }
  }

  /* ================= Akıllı Birleştirme (Smart Merge) ================= */
  function mergeCalendarWidgets(localW, remoteW) {
    const newer = (remoteW.updatedAt || 0) >= (localW.updatedAt || 0) ? remoteW : localW;
    const older = newer === remoteW ? localW : remoteW;
    const merged = Object.assign({}, older, newer);

    // Gün notları, ekstralar, yapısal öğeler ve hatırlatıcıları anahtar/id bazında birleştir
    merged.calNotes = Object.assign({}, older.calNotes || {}, newer.calNotes || {});
    merged.calExtras = Object.assign({}, older.calExtras || {}, newer.calExtras || {});
    merged.calNoteCats = Object.assign({}, older.calNoteCats || {}, newer.calNoteCats || {});

    const mergedItems = {};
    const olderItems = (older.calNoteItems && typeof older.calNoteItems === "object") ? older.calNoteItems : {};
    const newerItems = (newer.calNoteItems && typeof newer.calNoteItems === "object") ? newer.calNoteItems : {};
    const allDayKeys = new Set([...Object.keys(olderItems), ...Object.keys(newerItems)]);
    allDayKeys.forEach((dk) => {
      const a = Array.isArray(olderItems[dk]) ? olderItems[dk] : [];
      const b = Array.isArray(newerItems[dk]) ? newerItems[dk] : [];
      const itemMap = new Map();
      let anonIdx = 0;
      a.forEach((it) => { if (it && typeof it === "object") itemMap.set(it.id || ("_a" + (++anonIdx)), it); });
      b.forEach((it) => { if (it && typeof it === "object") itemMap.set(it.id || ("_b" + (++anonIdx)), it); });
      if (itemMap.size) mergedItems[dk] = Array.from(itemMap.values());
    });
    if (Object.keys(mergedItems).length || older.calNoteItems || newer.calNoteItems) {
      merged.calNoteItems = mergedItems;
    }

    // Hatırlatıcıları id bazında birleştir
    const remMap = new Map();
    (Array.isArray(older.noteReminders) ? older.noteReminders : []).forEach((r) => {
      if (r && r.id) remMap.set(r.id, r);
    });
    (Array.isArray(newer.noteReminders) ? newer.noteReminders : []).forEach((r) => {
      if (r && r.id) remMap.set(r.id, r);
    });
    merged.noteReminders = Array.from(remMap.values());
    merged.updatedAt = Math.max(localW.updatedAt || 0, remoteW.updatedAt || 0, Date.now());
    return merged;
  }

  function mergeHabitWidgets(localW, remoteW) {
    const newer = (remoteW.updatedAt || 0) >= (localW.updatedAt || 0) ? remoteW : localW;
    const older = newer === remoteW ? localW : remoteW;
    const merged = Object.assign({}, older, newer);
    merged.habitDone = Object.assign({}, older.habitDone || {}, newer.habitDone || {});
    merged.updatedAt = Math.max(localW.updatedAt || 0, remoteW.updatedAt || 0, Date.now());
    return merged;
  }

  function mergeByIdArray(localArr, remoteArr, preferRemote) {
    const map = new Map();
    const first = preferRemote ? localArr : remoteArr;
    const second = preferRemote ? remoteArr : localArr;
    (Array.isArray(first) ? first : []).forEach((item) => {
      if (item && item.id) map.set(item.id, item);
    });
    (Array.isArray(second) ? second : []).forEach((item) => {
      if (item && item.id) map.set(item.id, item);
    });
    return Array.from(map.values());
  }

  function mergeStates(localSt, remoteSt) {
    if (!remoteSt || !Array.isArray(remoteSt.widgets)) return localSt;
    if (!localSt || !Array.isArray(localSt.widgets)) return remoteSt;

    const remoteNewer = (remoteSt.updatedAt || 0) >= (localSt.updatedAt || 0);
    const base = Object.assign({}, remoteNewer ? localSt : remoteSt, remoteNewer ? remoteSt : localSt);

    // Çöp kutularını birleştir (silinmiş widget'lar diğer cihazda daha eskiyse dirilmesin)
    const trashMap = new Map();
    const addTrash = (arr) => {
      (Array.isArray(arr) ? arr : []).forEach((tw) => {
        if (!tw || !tw.id) return;
        const prev = trashMap.get(tw.id);
        if (!prev || (tw.deletedAt || 0) > (prev.deletedAt || 0)) trashMap.set(tw.id, tw);
      });
    };
    addTrash(localSt.trash);
    addTrash(remoteSt.trash);

    const localMap = new Map();
    const remoteMap = new Map();
    localSt.widgets.forEach((w) => { if (w && w.id) localMap.set(w.id, w); });
    remoteSt.widgets.forEach((w) => { if (w && w.id) remoteMap.set(w.id, w); });

    const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);
    const mergedWidgets = [];
    allIds.forEach((id) => {
      const lw = localMap.get(id);
      const rw = remoteMap.get(id);
      const tr = trashMap.get(id);

      if (lw && rw) {
        const reg = window.NHWidgets && typeof window.NHWidgets.get === "function" ? window.NHWidgets.get(lw.type) : null;
        if (reg && typeof reg.merge === "function") {
          mergedWidgets.push(reg.merge(lw, rw));
        } else if (lw.type === "calendar" && rw.type === "calendar") {
          mergedWidgets.push(mergeCalendarWidgets(lw, rw));
        } else if (lw.type === "habit" && rw.type === "habit") {
          mergedWidgets.push(mergeHabitWidgets(lw, rw));
        } else {
          mergedWidgets.push((rw.updatedAt || 0) >= (lw.updatedAt || 0) ? rw : lw);
        }
        trashMap.delete(id);
      } else {
        const only = lw || rw;
        if (tr && (tr.deletedAt || 0) > (only.updatedAt || 0)) {
          // Diğer cihazda daha yeni silinmiş -> çöpte kalsın
          return;
        }
        mergedWidgets.push(only);
        if (tr) trashMap.delete(id);
      }
    });

    base.widgets = mergedWidgets;
    base.trash = Array.from(trashMap.values());
    base.workspaces = mergeByIdArray(localSt.workspaces, remoteSt.workspaces, remoteNewer);
    if (!base.workspaces.length) base.workspaces = [{ id: "home", name: "ana_ekran" }];
    base.widgetFolders = mergeByIdArray(localSt.widgetFolders, remoteSt.widgetFolders, remoteNewer);
    base.connections = mergeByIdArray(localSt.connections, remoteSt.connections, remoteNewer);
    base.strokes = mergeByIdArray(localSt.strokes, remoteSt.strokes, remoteNewer);
    base.customStylePacks = mergeByIdArray(localSt.customStylePacks, remoteSt.customStylePacks, remoteNewer);
    base.customColorPresets = mergeByIdArray(localSt.customColorPresets, remoteSt.customColorPresets, remoteNewer);
    base.nextZ = Math.max(localSt.nextZ || 10, remoteSt.nextZ || 10);
    base.schemaVersion = typeof STATE_SCHEMA_VERSION !== "undefined" ? STATE_SCHEMA_VERSION : 2;
    base.updatedAt = Math.max(localSt.updatedAt || 0, remoteSt.updatedAt || 0, Date.now());
    return base;
  }

  /* ================= HTTP Yardımcıları ================= */
  async function syncFetch(cfg, path, opts) {
    const base = normalizeBaseUrl(cfg.url);
    if (!base) throw new Error("Sunucu URL'si girilmedi.");
    if (!cfg.token) throw new Error("Erişim anahtarı (token) girilmedi.");

    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tid = ctrl ? setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS) : null;
    try {
      const headers = Object.assign(
        { Authorization: "Bearer " + cfg.token.trim() },
        (opts && opts.body) ? { "Content-Type": "application/json" } : {},
        (opts && opts.headers) || {}
      );
      const res = await fetch(base + path, {
        method: (opts && opts.method) || "GET",
        headers,
        body: opts && opts.body ? JSON.stringify(opts.body) : undefined,
        signal: ctrl ? ctrl.signal : undefined,
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, ok: res.ok, data: json };
    } catch (err) {
      if (err && err.name === "AbortError") throw new Error("Sunucu yanıt vermedi (zaman aşımı).");
      throw new Error("Sunucuya ulaşılamadı (bağlantıyı kontrol et).");
    } finally {
      if (tid) clearTimeout(tid);
    }
  }

  /* ================= Blob Yükleme / İndirme ================= */
  async function uploadMissingBlobs(cfg, blobMap, allBlobKeys) {
    const keySet = new Set(blobMap ? Array.from(blobMap.keys()) : []);
    if (Array.isArray(allBlobKeys)) {
      allBlobKeys.forEach((k) => { if (k) keySet.add(k); });
    }
    const keys = Array.from(keySet);
    if (!keys.length) return 0;
    const chk = await syncFetch(cfg, "/sync/blobs/check", { method: "POST", body: { keys } });
    if (!chk.ok) throw new Error(chk.data.error || "Blob kontrolü başarısız.");
    const missing = Array.isArray(chk.data.missing) ? chk.data.missing : [];
    let uploaded = 0;
    for (const k of missing) {
      const rawDataUrl = (blobMap && blobMap.get(k)) || (window.NHStorage && await window.NHStorage.getBlob(k));
      if (!rawDataUrl) continue;
      const encData = await encryptText(rawDataUrl, cfg.passphrase);
      const putRes = await syncFetch(cfg, "/sync/blob/" + encodeURIComponent(k), {
        method: "PUT",
        body: { data: encData },
      });
      if (!putRes.ok) throw new Error(putRes.data.error || ("Blob yüklenemedi: " + k));
      uploaded++;
    }
    return uploaded;
  }

  async function downloadMissingBlobs(cfg, blobKeys) {
    if (!Array.isArray(blobKeys) || !blobKeys.length) return 0;
    let downloaded = 0;
    for (const k of blobKeys) {
      if (window.NHStorage && typeof window.NHStorage.hasBlob === "function") {
        const exists = await window.NHStorage.hasBlob(k);
        if (exists) continue;
      }
      const res = await syncFetch(cfg, "/sync/blob/" + encodeURIComponent(k), { method: "GET" });
      if (!res.ok || !res.data || typeof res.data.data !== "string") continue;
      const plainDataUrl = await decryptText(res.data.data, cfg.passphrase);
      if (window.NHStorage && typeof window.NHStorage.putBlob === "function") {
        await window.NHStorage.putBlob(k, plainDataUrl);
      }
      downloaded++;
    }
    return downloaded;
  }

  function prepareLocalPayload() {
    const clean = (window.NHStorage && typeof window.NHStorage.buildCleanStateForPersistence === "function")
      ? window.NHStorage.buildCleanStateForPersistence(state)
      : JSON.parse(JSON.stringify(state));
    if (window.NHStorage && typeof window.NHStorage.extractBlobsForPersistence === "function") {
      const ext = window.NHStorage.extractBlobsForPersistence(clean);
      const allRefs = window.NHStorage.collectBlobRefs ? Array.from(window.NHStorage.collectBlobRefs(ext.state)) : Array.from(ext.blobs.keys());
      return { strippedState: ext.state, blobs: ext.blobs, blobKeys: allRefs };
    }
    return { strippedState: clean, blobs: new Map(), blobKeys: [] };
  }

  async function applyRemoteStateCleanly(targetState) {
    suppressPush = true;
    try {
      if (typeof applyImportedStateObject === "function") {
        await applyImportedStateObject(targetState);
      }
      if (window.NHNative && typeof window.NHNative.scheduleNotificationSync === "function") {
        window.NHNative.scheduleNotificationSync();
      }
    } finally {
      suppressPush = false;
    }
  }

  function maybeGcCloudBlobs(cfg, blobKeys) {
    const keys = Array.isArray(blobKeys) ? blobKeys : [];
    const prevCount = lastPushedBlobCount;
    lastPushedBlobCount = keys.length;
    if (prevCount === null || keys.length >= prevCount) return;
    const now = Date.now();
    if (now - lastCloudGcAt < 600000) return;
    lastCloudGcAt = now;
    syncFetch(cfg, "/sync/blobs/gc", { method: "POST", body: { keepKeys: keys } }).catch(() => {});
  }

  async function pushMergedWithRetry(cfg, remoteParsed, initialBaseRev) {
    let curRemote = remoteParsed;
    let curBaseRev = initialBaseRev;
    for (let attempt = 0; attempt < 2; attempt++) {
      const merged = mergeStates(state, curRemote);
      await applyRemoteStateCleanly(merged);
      const prep = prepareLocalPayload();
      await uploadMissingBlobs(cfg, prep.blobs, prep.blobKeys);
      const encPayload = await encryptText(JSON.stringify(prep.strippedState), cfg.passphrase);
      const putRes = await syncFetch(cfg, "/sync/state", {
        method: "PUT",
        body: {
          baseRev: curBaseRev,
          deviceId: cfg.deviceId,
          updatedAt: merged.updatedAt || Date.now(),
          payload: encPayload,
          blobKeys: prep.blobKeys,
        },
      });
      if (putRes.ok) {
        return { putRes, prep };
      }
      if (putRes.status === 409 && attempt === 0 && putRes.data && putRes.data.payload) {
        await downloadMissingBlobs(cfg, putRes.data.blobKeys || []);
        const nextPlain = await decryptText(putRes.data.payload, cfg.passphrase);
        curRemote = JSON.parse(nextPlain);
        if (window.NHStorage && typeof window.NHStorage.hydrateBlobsInState === "function") {
          await window.NHStorage.hydrateBlobsInState(curRemote);
        }
        curBaseRev = putRes.data.rev;
        continue;
      }
      return { putRes, prep };
    }
    return { putRes: { ok: false, data: { error: "Çakışma çözülemedi." } }, prep: { blobKeys: [] } };
  }

  /* ================= Ana Senkron Akışı ================= */
  async function syncNow(opts) {
    if (isStandaloneOsWidgetWindow()) return { ok: false, skipped: true };
    const o = opts || {};
    const cfg = loadConfig();
    if (!cfg.enabled && !o.force) return { ok: false, skipped: true };
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setStatus("offline", "Çevrimdışı");
      return { ok: false, offline: true };
    }
    if (syncBusy) {
      pendingPushAfterBusy = true;
      return { ok: false, busy: true };
    }

    syncBusy = true;
    setStatus("syncing", "Eşitleniyor…");
    try {
      try {
        if (window.__nhStateReady && typeof window.__nhStateReady.then === "function") {
          await window.__nhStateReady;
        }
      } catch (_) {}

      // 1. Önce sunucudaki revizyonu kontrol et
      const metaRes = await syncFetch(cfg, "/sync/meta", { method: "GET" });
      if (!metaRes.ok) throw new Error(metaRes.data.error || "Sunucu kontrolü başarısız.");
      const remoteRev = Number(metaRes.data.rev) || 0;
      const localRev = tabRev != null ? tabRev : (Number(cfg.lastRev) || 0);

      // Durum A: Sunucu bizden daha yeni -> çek + birleştir + (değişiklik varsa) geri gönder
      if (remoteRev > localRev) {
        const getRes = await syncFetch(cfg, "/sync/state", { method: "GET" });
        if (!getRes.ok) throw new Error(getRes.data.error || "Uzak veri çekilemedi.");
        if (getRes.data.payload) {
          await downloadMissingBlobs(cfg, getRes.data.blobKeys || []);
          const remotePlain = await decryptText(getRes.data.payload, cfg.passphrase);
          const remoteParsed = JSON.parse(remotePlain);
          if (window.NHStorage && typeof window.NHStorage.hydrateBlobsInState === "function") {
            await window.NHStorage.hydrateBlobsInState(remoteParsed);
          }

          const shouldMerge = (!o.pullOnly && (o.pushChanges || localRev > 0)) || localDirty || !!pushTimer;
          let finalRev = remoteRev;
          if (shouldMerge) {
            const mRes = await pushMergedWithRetry(cfg, remoteParsed, remoteRev);
            if (!mRes.putRes.ok) throw new Error((mRes.putRes.data && mRes.putRes.data.error) || "Birleştirilmiş veri gönderilemedi.");
            finalRev = mRes.putRes.data.rev;
            if (!pushTimer) localDirty = false;
            maybeGcCloudBlobs(cfg, mRes.prep.blobKeys);
          } else {
            await applyRemoteStateCleanly(remoteParsed);
            if (!pushTimer) localDirty = false;
          }
          tabRev = finalRev;
          patchConfig({ lastRev: finalRev, lastSyncAt: Date.now(), lastError: "" });
          setStatus("synced", "Eşitlendi");
          return { ok: true, rev: finalRev, action: shouldMerge ? "merged" : "pulled" };
        }
      }

      // Durum B: Sadece meta çekme isteğiyse ve sunucu aynıysa çık
      if (o.pullOnly && remoteRev === localRev && !o.pushChanges && !localDirty) {
        patchConfig({ lastSyncAt: Date.now(), lastError: "" });
        setStatus("synced", "Güncel");
        return { ok: true, rev: localRev, action: "up-to-date" };
      }

      // Durum C: Yerel veriyi yükle (409 çakışma olursa birleştirip tekrar dene)
      const prep = prepareLocalPayload();
      await uploadMissingBlobs(cfg, prep.blobs, prep.blobKeys);
      const encPayload = await encryptText(JSON.stringify(prep.strippedState), cfg.passphrase);
      let putRes = await syncFetch(cfg, "/sync/state", {
        method: "PUT",
        body: {
          baseRev: remoteRev,
          deviceId: cfg.deviceId,
          updatedAt: (state && state.updatedAt) || Date.now(),
          payload: encPayload,
          blobKeys: prep.blobKeys,
        },
      });
      let finalPrep = prep;

      if (putRes.status === 409 && putRes.data && putRes.data.payload) {
        await downloadMissingBlobs(cfg, putRes.data.blobKeys || []);
        const remotePlain = await decryptText(putRes.data.payload, cfg.passphrase);
        const remoteParsed = JSON.parse(remotePlain);
        if (window.NHStorage && typeof window.NHStorage.hydrateBlobsInState === "function") {
          await window.NHStorage.hydrateBlobsInState(remoteParsed);
        }
        const mRes = await pushMergedWithRetry(cfg, remoteParsed, putRes.data.rev);
        putRes = mRes.putRes;
        finalPrep = mRes.prep;
      }

      if (!putRes.ok) throw new Error((putRes.data && putRes.data.error) || "Veri gönderilemedi.");
      tabRev = putRes.data.rev;
      if (!pushTimer) localDirty = false;
      patchConfig({ lastRev: putRes.data.rev, lastSyncAt: Date.now(), lastError: "" });
      maybeGcCloudBlobs(cfg, finalPrep.blobKeys);
      setStatus("synced", "Eşitlendi");
      return { ok: true, rev: putRes.data.rev, action: "pushed" };
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      patchConfig({ lastError: msg });
      setStatus("error", msg);
      return { ok: false, error: msg };
    } finally {
      syncBusy = false;
      if (pendingPushAfterBusy) {
        pendingPushAfterBusy = false;
        schedulePush();
      }
    }
  }

  function formatUsageBytes(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b < 1024) return b + " B";
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " KB";
    if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + " MB";
    return (b / (1024 * 1024 * 1024)).toFixed(2) + " GB";
  }

  function formatUsagePct(bytes) {
    const pct = (Math.max(0, Number(bytes) || 0) / CLOUD_QUOTA_BYTES) * 100;
    if (pct <= 0) return "%0";
    if (pct < 0.01) return "<%0.01";
    if (pct < 1) return "%" + pct.toFixed(2);
    return "%" + Math.min(100, pct).toFixed(1);
  }

  function updateQuotaBoxes(usage) {
    document.querySelectorAll(".sync-quota-box").forEach((box) => {
      const valEl = box.querySelector(".sync-quota-val");
      const fillEl = box.querySelector(".sync-quota-fill");
      const subEl = box.querySelector(".sync-quota-sub");
      if (!usage) {
        if (valEl) valEl.textContent = "— / 5 GB";
        if (fillEl) { fillEl.style.width = "0%"; fillEl.dataset.level = "ok"; }
        if (subEl) subEl.textContent = "Sunucu bağlandığında doluluk burada görünür";
        return;
      }
      const total = (Number(usage.stateBytes) || 0) + (Number(usage.blobBytes) || 0);
      const pctNum = Math.min(100, (total / CLOUD_QUOTA_BYTES) * 100);
      const visualW = total > 0 ? Math.max(1.5, pctNum) : 0;
      if (valEl) valEl.textContent = formatUsageBytes(total) + " / 5 GB · " + formatUsagePct(total);
      if (fillEl) {
        fillEl.style.width = visualW.toFixed(2) + "%";
        fillEl.dataset.level = pctNum >= 90 ? "danger" : pctNum >= 75 ? "warn" : "ok";
      }
      if (subEl) {
        subEl.textContent = "Notlar: " + formatUsageBytes(usage.stateBytes || 0) + " · Medya: " + formatUsageBytes(usage.blobBytes || 0) + " (" + (usage.blobCount || 0) + " dosya)";
      }
    });
  }

  async function testConnection(overrideCfg) {
    const cfg = Object.assign(loadConfig(), overrideCfg || {});
    if (!cfg.url || !cfg.token) {
      return { ok: false, error: "Sunucu URL'si ve erişim anahtarı gerekli." };
    }
    try {
      const res = await syncFetch(cfg, "/sync/health", { method: "GET" });
      if (!res.ok) return { ok: false, error: res.data.error || ("HTTP " + res.status) };
      const usage = {
        stateBytes: Number(res.data.stateBytes) || 0,
        blobBytes: Number(res.data.blobBytes) || 0,
        blobCount: Number(res.data.blobCount) || 0,
        fetchedAt: Date.now(),
      };
      const liveCfg = loadConfig();
      liveCfg.lastUsage = usage;
      saveConfig(liveCfg);
      updateQuotaBoxes(usage);
      return { ok: true, info: res.data, usage };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  }

  async function fetchUsage() {
    const cfg = loadConfig();
    if (!cfg.url || !cfg.token) return null;
    const res = await testConnection();
    return res.ok ? res.usage : null;
  }

  function schedulePush() {
    if (isStandaloneOsWidgetWindow()) return;
    if (suppressPush) return;
    localDirty = true;
    const cfg = loadConfig();
    if (!cfg.enabled || !cfg.url || !cfg.token || !cfg.passphrase) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      syncNow({ pushChanges: true });
    }, PUSH_DEBOUNCE_MS);
  }

  /* ================= Cihaz Eşleştirme Kodu (PC -> Telefon) ================= */
  function exportPairingCode() {
    const cfg = loadConfig();
    if (!cfg.url || !cfg.token || !cfg.passphrase) {
      throw new Error("Önce URL, erişim anahtarı ve şifreleme parolasını doldur.");
    }
    const payload = JSON.stringify({
      v: 1,
      url: normalizeBaseUrl(cfg.url),
      token: cfg.token.trim(),
      passphrase: cfg.passphrase,
    });
    const bytes = new TextEncoder().encode(payload);
    return PAIRING_PREFIX + bytesToBase64(bytes);
  }

  function importPairingCode(rawCode) {
    const s = String(rawCode || "").trim();
    if (!s.startsWith(PAIRING_PREFIX)) {
      throw new Error("Geçersiz eşleştirme kodu (PANTHEON-SYNC: ile başlamalı).");
    }
    let parsed;
    try {
      const bytes = base64ToBytes(s.slice(PAIRING_PREFIX.length));
      parsed = JSON.parse(new TextDecoder().decode(bytes));
    } catch (_) {
      throw new Error("Eşleştirme kodu okunamadı.");
    }
    if (!parsed || !parsed.url || !parsed.token || !parsed.passphrase) {
      throw new Error("Eşleştirme kodu eksik alan içeriyor.");
    }
    const cfg = loadConfig();
    cfg.url = normalizeBaseUrl(parsed.url);
    cfg.token = String(parsed.token).trim();
    cfg.passphrase = String(parsed.passphrase);
    cfg.enabled = true;
    cfg.lastRev = 0; // Yeni cihaz ilk seferde sunucudan çeksin
    tabRev = 0;
    clearTimeout(pushTimer);
    pushTimer = null;
    localDirty = false;
    cfg.lastError = "";
    saveConfig(cfg);
    startAutoPoll();
    return cfg;
  }

  function startAutoPoll() {
    clearInterval(pollTimer);
    const cfg = loadConfig();
    if (!cfg.enabled) return;
    pollTimer = setInterval(() => {
      if (document.hidden) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      syncNow({ pullOnly: true });
    }, META_POLL_MS);
  }

  function bootSync() {
    if (isStandaloneOsWidgetWindow()) return;
    const cfg = loadConfig();
    tabRev = Number(cfg.lastRev) || 0;
    if (cfg.enabled) {
      startAutoPoll();
      setTimeout(() => { syncNow({ pullOnly: true }); }, 1600);
    }
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && loadConfig().enabled) {
        syncNow({ pullOnly: true });
      }
    });
    // Aynı tarayıcıda açık başka bir sekme yeni revizyon yüklerse anında çek
    window.addEventListener("storage", (e) => {
      if (e.key !== CFG_KEY || !e.newValue) return;
      try {
        const nextCfg = JSON.parse(e.newValue);
        if (nextCfg && nextCfg.enabled) {
          startAutoPoll();
          const nextRev = Number(nextCfg.lastRev) || 0;
          if (tabRev != null && nextRev > tabRev) {
            syncNow({ pullOnly: true });
          }
        }
      } catch (_) {}
    });
    window.addEventListener("online", () => {
      if (loadConfig().enabled) syncNow({ pushChanges: true });
    });
    window.addEventListener("offline", () => {
      if (loadConfig().enabled) setStatus("offline", "Çevrimdışı");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootSync);
  } else {
    bootSync();
  }

  window.NHSync = {
    getConfig: loadConfig,
    updateConfig: (patch) => {
      const cfg = Object.assign(loadConfig(), patch || {});
      if (cfg.url) cfg.url = normalizeBaseUrl(cfg.url);
      if (patch && patch.lastRev !== undefined) tabRev = Number(patch.lastRev) || 0;
      saveConfig(cfg);
      if (cfg.enabled) startAutoPoll();
      else clearInterval(pollTimer);
      return cfg;
    },
    getStatus: () => ({ state: statusState, message: statusMessage, config: loadConfig() }),
    onStatus: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    testConnection,
    fetchUsage,
    updateQuotaBoxes,
    QUOTA_BYTES: CLOUD_QUOTA_BYTES,
    syncNow,
    schedulePush,
    exportPairingCode,
    importPairingCode,
    // Test / geliştirici yardımcıları
    _encryptText: encryptText,
    _decryptText: decryptText,
    _mergeStates: mergeStates,
  };
})();
