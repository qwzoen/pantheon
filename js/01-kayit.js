"use strict";
/* 01-kayit.js — IndexedDB katmanı ve sürümlü otomatik yedek (kayıt/okuma)
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= IndexedDB katmanı (Hafıza V2: state + blobs) ================= */
  const DB_NAME = "notHubDB";
  const DB_VERSION = 2;
  const STORE = "state";
  const BLOB_STORE = "blobs";
  const KEY = "appState";
  const STATE_SCHEMA_VERSION = 2;
  const BLOB_REF_PREFIX = "nhblob://";
  const BLOB_MIN_INLINE_LEN = 2048; // 2 KB üstü data:image / data:audio verileri blobs deposuna ayrılır

  let _mainDbPromise = null;
  const _persistedBlobKeys = new Set();
  let _persistBusy = false;
  let _persistPending = false;
  let _snapshotBusy = false;
  let _blobGcScheduled = false;

  function openDB() {
    if (_mainDbPromise) return _mainDbPromise;
    _mainDbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        _mainDbPromise = null;
        return reject(new Error("IndexedDB desteklenmiyor"));
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
        if (!db.objectStoreNames.contains(BLOB_STORE)) db.createObjectStore(BLOB_STORE);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => { _mainDbPromise = null; };
        db.onversionchange = () => { db.close(); _mainDbPromise = null; };
        resolve(db);
      };
      req.onerror = () => { _mainDbPromise = null; reject(req.error); };
      req.onblocked = () => { _mainDbPromise = null; reject(new Error("IndexedDB engellendi")); };
    });
    return _mainDbPromise;
  }

  function isOffloadableDataUrl(val) {
    if (typeof val !== "string" || val.length < BLOB_MIN_INLINE_LEN) return false;
    return val.startsWith("data:image/") || val.startsWith("data:audio/") || val.startsWith("data:font/") || val.startsWith("data:application/");
  }

  function makeBlobKey(dataUrl) {
    const h1 = (fastChecksum(dataUrl) >>> 0).toString(36);
    const sample = dataUrl.slice(0, 64) + dataUrl.slice(-64);
    const h2 = (fastChecksum(sample) >>> 0).toString(36);
    return "b_" + h1 + "_" + h2 + "_" + dataUrl.length.toString(36);
  }

  // Persisted state kopyasındaki büyük data: URL'lerini nhblob://<key> referanslarına çevirir
  function extractBlobsForPersistence(rootObj) {
    const blobsToPut = new Map();
    function walk(node) {
      if (!node || typeof node !== "object") return node;
      if (Array.isArray(node)) return node.map(walk);
      const out = {};
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = node[k];
        if (typeof v === "string") {
          if (isOffloadableDataUrl(v)) {
            const bk = makeBlobKey(v);
            if (!blobsToPut.has(bk)) blobsToPut.set(bk, v);
            out[k] = BLOB_REF_PREFIX + bk;
          } else {
            out[k] = v;
          }
        } else if (v && typeof v === "object") {
          out[k] = walk(v);
        } else {
          out[k] = v;
        }
      }
      return out;
    }
    const dehydrated = walk(rootObj);
    return { state: dehydrated, blobs: blobsToPut };
  }

  function collectBlobRefs(rootObj, setOut) {
    const refs = setOut || new Set();
    function walk(node) {
      if (!node) return;
      if (typeof node === "string") {
        if (node.startsWith(BLOB_REF_PREFIX)) refs.add(node.slice(BLOB_REF_PREFIX.length));
        return;
      }
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) walk(node[i]);
        return;
      }
      if (typeof node === "object") {
        const keys = Object.keys(node);
        for (let i = 0; i < keys.length; i++) walk(node[keys[i]]);
      }
    }
    walk(rootObj);
    return refs;
  }

  function hydrateBlobsWithMap(rootObj, blobMap) {
    if (!rootObj || !blobMap || !blobMap.size) return rootObj;
    function walk(node) {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          const item = node[i];
          if (typeof item === "string" && item.startsWith(BLOB_REF_PREFIX)) {
            const bk = item.slice(BLOB_REF_PREFIX.length);
            if (blobMap.has(bk)) node[i] = blobMap.get(bk);
          } else if (item && typeof item === "object") {
            walk(item);
          }
        }
        return;
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const v = node[k];
        if (typeof v === "string" && v.startsWith(BLOB_REF_PREFIX)) {
          const bk = v.slice(BLOB_REF_PREFIX.length);
          if (blobMap.has(bk)) node[k] = blobMap.get(bk);
        } else if (v && typeof v === "object") {
          walk(v);
        }
      }
    }
    walk(rootObj);
    return rootObj;
  }

  async function hydrateBlobsInState(st) {
    if (!st || typeof st !== "object") return st;
    const refs = collectBlobRefs(st);
    if (!refs.size) return st;
    try {
      const db = await openDB();
      if (!db.objectStoreNames.contains(BLOB_STORE)) return st;
      const blobMap = await new Promise((resolve) => {
        const map = new Map();
        const tx = db.transaction(BLOB_STORE, "readonly");
        const store = tx.objectStore(BLOB_STORE);
        refs.forEach((bk) => {
          const req = store.get(bk);
          req.onsuccess = () => {
            if (typeof req.result === "string") {
              map.set(bk, req.result);
              _persistedBlobKeys.add(bk);
            }
          };
        });
        tx.oncomplete = () => resolve(map);
        tx.onerror = () => resolve(map);
        tx.onabort = () => resolve(map);
      });
      hydrateBlobsWithMap(st, blobMap);
    } catch (e) {
      console.warn("hydrateBlobsInState hatası:", e);
    }
    return st;
  }

  async function gcOrphanBlobs(activeKeys) {
    try {
      const db = await openDB();
      if (!db.objectStoreNames.contains(BLOB_STORE)) return 0;
      let keep;
      if (activeKeys instanceof Set || Array.isArray(activeKeys)) {
        keep = activeKeys instanceof Set ? new Set(activeKeys) : new Set(activeKeys);
      } else {
        keep = new Set();
        try {
          const persisted = await new Promise((resolve) => {
            const tx = db.transaction(STORE, "readonly");
            const req = tx.objectStore(STORE).get(KEY);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
            tx.onabort = () => resolve(null);
          });
          if (persisted) collectBlobRefs(persisted, keep);
        } catch (_) {}
        try {
          if (typeof state !== "undefined" && state && typeof state === "object") {
            const ext = extractBlobsForPersistence(buildCleanStateForPersistence(state));
            collectBlobRefs(ext.state, keep);
          }
        } catch (_) {}
      }
      const allKeys = await new Promise((resolve) => {
        const tx = db.transaction(BLOB_STORE, "readonly");
        const req = tx.objectStore(BLOB_STORE).getAllKeys();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
        tx.onabort = () => resolve([]);
      });
      const orphans = allKeys.filter((k) => !keep.has(k));
      if (!orphans.length) return 0;
      await new Promise((resolve) => {
        const tx = db.transaction(BLOB_STORE, "readwrite");
        const bStore = tx.objectStore(BLOB_STORE);
        orphans.forEach((k) => {
          bStore.delete(k);
          _persistedBlobKeys.delete(k);
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
      return orphans.length;
    } catch (e) {
      return 0;
    }
  }

  async function getBlob(key) {
    try {
      const db = await openDB();
      if (!db.objectStoreNames.contains(BLOB_STORE)) return null;
      return await new Promise((resolve) => {
        const tx = db.transaction(BLOB_STORE, "readonly");
        const req = tx.objectStore(BLOB_STORE).get(key);
        req.onsuccess = () => resolve(typeof req.result === "string" ? req.result : null);
        req.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      });
    } catch (_) { return null; }
  }

  async function putBlob(key, dataUrl) {
    if (!key || typeof dataUrl !== "string") return false;
    try {
      const db = await openDB();
      if (!db.objectStoreNames.contains(BLOB_STORE)) return false;
      return await new Promise((resolve) => {
        const tx = db.transaction(BLOB_STORE, "readwrite");
        tx.objectStore(BLOB_STORE).put(dataUrl, key);
        tx.oncomplete = () => { _persistedBlobKeys.add(key); resolve(true); };
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      });
    } catch (_) { return false; }
  }

  async function hasBlob(key) {
    const val = await getBlob(key);
    if (val !== null) { _persistedBlobKeys.add(key); return true; }
    _persistedBlobKeys.delete(key);
    return false;
  }

  // V1 -> V2 şema migrasyonu (mevcut kullanıcı verilerini %100 korur, senkron için updatedAt ekler)
  function migrateStateSchema(raw) {
    if (!raw || typeof raw !== "object") return raw;
    const now = Date.now();
    if (!raw.schemaVersion || raw.schemaVersion < STATE_SCHEMA_VERSION) {
      raw.schemaVersion = STATE_SCHEMA_VERSION;
    }
    if (typeof raw.updatedAt !== "number") raw.updatedAt = now;
    if (Array.isArray(raw.widgets)) {
      raw.widgets.forEach((w) => {
        if (w && typeof w === "object" && typeof w.updatedAt !== "number") {
          w.updatedAt = now;
        }
      });
    }
    return raw;
  }

  async function loadState() {
    try {
      const db = await openDB();
      const raw = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
        tx.onabort = () => reject(tx.error || new Error("IndexedDB okuma iptal edildi"));
      });
      if (!raw) return null;
      await hydrateBlobsInState(raw);
      const migrated = migrateStateSchema(raw);
      seedWidgetChecksums(migrated);
      return migrated;
    } catch (e) {
      console.error("loadState hatası:", e);
      return null;
    }
  }

  const HAFIZA_HANDLE_KEY = "hafizaFileHandle";
  let hafizaFileHandle = null;
  let hafizaPermissionState = "disconnected"; // "connected" | "prompt" | "disconnected"
  let hafizaWriteBusy = false;
  let hafizaWritePending = false;

  async function loadHafizaHandleFromDB() {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(HAFIZA_HANDLE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) {
      return null;
    }
  }

  async function saveHafizaHandleToDB(handle) {
    try {
      const db = await openDB();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE, "readwrite");
        if (handle) tx.objectStore(STORE).put(handle, HAFIZA_HANDLE_KEY);
        else tx.objectStore(STORE).delete(HAFIZA_HANDLE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) { /* yoksay */ }
  }

  function stripHtmlToPlainText(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html || "";
    return (tmp.textContent || tmp.innerText || "").trim();
  }

  const _lastWidgetChecksums = new Map();
  function seedWidgetChecksums(st) {
    _lastWidgetChecksums.clear();
    if (!st || typeof st !== "object") return;
    const rec = (w) => {
      if (!w || typeof w !== "object" || !w.id) return;
      const chkObj = {};
      Object.keys(w).forEach((k) => { if (!k.startsWith("_") && k !== "updatedAt") chkObj[k] = w[k]; });
      try { _lastWidgetChecksums.set(w.id, fastChecksum(JSON.stringify(chkObj))); } catch (_) {}
    };
    if (Array.isArray(st.widgets)) st.widgets.forEach(rec);
    if (Array.isArray(st.trash)) st.trash.forEach(rec);
  }
  function buildCleanStateForPersistence(st) {
    if (!st || typeof st !== "object") return st;
    const now = Date.now();
    const strip = (w) => {
      if (!w || typeof w !== "object") return w;
      const out = {};
      Object.keys(w).forEach((k) => { if (!k.startsWith("_")) out[k] = w[k]; });
      const prevTs = typeof out.updatedAt === "number" ? out.updatedAt : 0;
      const chkObj = Object.assign({}, out);
      delete chkObj.updatedAt;
      let hash = 0;
      try { hash = fastChecksum(JSON.stringify(chkObj)); } catch (_) {}
      if (out.id) {
        const prevHash = _lastWidgetChecksums.get(out.id);
        if (prevHash !== undefined && prevHash !== hash) {
          out.updatedAt = now;
          w.updatedAt = now;
        } else if (!prevTs) {
          out.updatedAt = now;
          w.updatedAt = now;
        }
        _lastWidgetChecksums.set(out.id, hash);
      } else if (!prevTs) {
        out.updatedAt = now;
      }
      return out;
    };
    const copy = Object.assign({}, st);
    delete copy.theme;
    copy.schemaVersion = STATE_SCHEMA_VERSION;
    copy.updatedAt = typeof st.updatedAt === "number" ? st.updatedAt : now;
    if (Array.isArray(copy.widgets)) copy.widgets = copy.widgets.map(strip);
    if (Array.isArray(copy.trash)) copy.trash = copy.trash.map(strip);
    return copy;
  }

  function serializeCleanState(st) {
    return JSON.stringify(buildCleanStateForPersistence(st));
  }

  function formatBlocksReadable(blocks, indent, widgetList) {
    const lines = [];
    const pad = indent || "  ";
    let numIdx = 0;
    (blocks || []).forEach((b) => {
      if (!b) return;
      if (b.type === "numbered") numIdx++;
      else numIdx = 0;
      const txt = stripHtmlToPlainText(b.html);
      if (b.type === "checkbox") {
        lines.push(pad + "- [" + (b.checked ? "x" : " ") + "] " + txt);
      } else if (b.type === "bulleted") {
        lines.push(pad + "• " + txt);
      } else if (b.type === "numbered") {
        lines.push(pad + numIdx + ". " + txt);
      } else if (b.type === "toggle") {
        lines.push(pad + "▸ " + txt);
        if (b.children && b.children.length) {
          lines.push.apply(lines, formatBlocksReadable(b.children, pad + "  ", widgetList));
        }
      } else if (b.type === "row" && Array.isArray(b.columns)) {
        b.columns.forEach((col) => {
          lines.push.apply(lines, formatBlocksReadable(col, pad, widgetList));
        });
      } else if (b.type === "table" && Array.isArray(b.rows)) {
        b.rows.forEach((row) => {
          lines.push(pad + "| " + (row || []).map((c) => String(c || "").replace(/\r?\n/g, " ")).join(" | ") + " |");
        });
      } else if (b.type === "image") {
        lines.push(pad + "[Görsel" + (b.caption ? ": " + b.caption : "") + "]");
      } else if (b.type === "noteref") {
        const ref = (widgetList || []).find((x) => x.id === b.refId);
        lines.push(pad + "[[" + (ref ? (ref.title || "Adsız Not") : "silinmiş not") + "]]");
      } else if (b.type === "divider") {
        lines.push(pad + "---");
      } else if (txt) {
        lines.push(pad + txt);
      }
    });
    return lines;
  }

  function buildHafizaTxtContent(st) {
    const nowStr = new Date().toLocaleString("tr-TR");
    const lines = [
      "================================================================",
      "NOT HUB - YEREL HAFIZA BELGESİ (hafiza.txt)",
      "Son Güncelleme: " + nowStr,
      "================================================================",
      ""
    ];

    const folders = {};
    (st.widgetFolders || []).forEach((f) => { folders[f.id] = f.name; });

    const widgets = st.widgets || [];
    const textWidgets = widgets.filter((w) => (w.type === "text" || w.type === "generic" || w.type === "sticky"));
    lines.push("[NOTLAR (" + textWidgets.length + ")]");
    if (textWidgets.length === 0) {
      lines.push("  (Henüz metin notu yok)");
    } else {
      textWidgets.forEach((w) => {
        const fName = w.folderId && folders[w.folderId] ? " [" + folders[w.folderId] + "]" : "";
        const hiddenTag = w.hidden ? " [Gizli/Gömülü]" : "";
        if (w.password) { lines.push("• " + (w.title || "Adsız Not") + fName + hiddenTag + " (id: " + w.id + "): (şifreli — içerik burada gösterilmez)"); return; }
        lines.push("• " + (w.title || "Adsız Not") + fName + hiddenTag + " (id: " + w.id + "):");
        if (w.blocks && w.blocks.length) {
          const bLines = formatBlocksReadable(w.blocks, "    ", widgets);
          if (bLines.length) lines.push.apply(lines, bLines);
          else lines.push("    (Boş)");
        } else {
          const plain = stripHtmlToPlainText(w.content);
          lines.push("    " + (plain || "(Boş)"));
        }
      });
    }
    lines.push("");

    const moneyWidgets = widgets.filter((w) => w.type === "money" && !w.hidden);
    if (moneyWidgets.length) {
      lines.push("[PARA & BÜTÇE]");
      moneyWidgets.forEach((w) => {
        const entries = w.moneyEntries || [];
        const totalIn = (w.moneyBudget || 0) + entries.filter((e) => e.sign === "+").reduce((s, e) => s + e.amount, 0);
        const totalOut = entries.filter((e) => e.sign === "-").reduce((s, e) => s + e.amount, 0);
        const net = totalIn - totalOut;
        lines.push("• " + (w.title || "Para") + " — Bütçe: " + (w.moneyBudget || 0) + " | Net Bakiye: " + net);
        entries.forEach((e) => {
          lines.push("    " + (e.sign === "+" ? "(+)" : "(-)") + " " + e.amount + " : " + e.label + (e.recurring ? " [Sürekli]" : ""));
        });
      });
      lines.push("");
    }

    const timeWidgets = widgets.filter((w) => w.type === "timepie" && !w.hidden);
    if (timeWidgets.length) {
      lines.push("[24 SAAT ZAMAN DAĞILIMI]");
      timeWidgets.forEach((w) => {
        const parts = (w.timeEntries || []).map((e) => e.label + ": " + e.hours + " sa");
        lines.push("• " + (w.title || "24 Saat") + ": " + (parts.join(" | ") || "(Boş)"));
      });
      lines.push("");
    }

    const calWidget = widgets.find((w) => w.type === "calendar");
    if (calWidget && calWidget.calNotes && Object.keys(calWidget.calNotes).length) {
      lines.push("[TAKVİM NOTLARI]");
      Object.keys(calWidget.calNotes).sort().forEach((k) => {
        const val = (calWidget.calNotes[k] || "").trim();
        if (val) lines.push("• " + k + ": " + val.replace(/\r?\n/g, " / "));
      });
      lines.push("");
    }

    lines.push("----------------------------------------------------------------");
    lines.push("[SİSTEM VERİSİ - OTOMATİK YÜKLEME İÇİN SİLMEYİNİZ]");
    lines.push("[NOT_HUB_STATE_JSON_START]");
    lines.push(serializeCleanState(st));
    lines.push("[NOT_HUB_STATE_JSON_END]");
    return lines.join("\r\n");
  }

  function parseHafizaTxtContent(rawText) {
    const str = (rawText || "").trim();
    if (!str) throw new Error("Dosya boş");
    const startTag = "[NOT_HUB_STATE_JSON_START]";
    const endTag = "[NOT_HUB_STATE_JSON_END]";
    const sIdx = str.lastIndexOf(startTag);
    const eIdx = str.lastIndexOf(endTag);
    if (sIdx !== -1 && eIdx !== -1 && eIdx > sIdx) {
      const jsonPart = str.slice(sIdx + startTag.length, eIdx).trim();
      return JSON.parse(jsonPart);
    }
    return JSON.parse(str);
  }

  let _lastSaveErrToastAt = 0;
  function notifySaveErrorThrottled(msg) {
    const now = Date.now();
    if (now - _lastSaveErrToastAt < 10000) return;
    _lastSaveErrToastAt = now;
    if (typeof showToast === "function") showToast(msg);
  }

  async function writeStateToHafizaFile() {
    if (!hafizaFileHandle || hafizaPermissionState !== "connected") return;
    if (hafizaWriteBusy) {
      hafizaWritePending = true;
      return;
    }
    hafizaWriteBusy = true;
    try {
      const writable = await hafizaFileHandle.createWritable();
      await writable.write(buildHafizaTxtContent(state));
      await writable.close();
      updateHafizaReconnectPill();
    } catch (err) {
      console.warn("hafiza.txt yazma hatası:", err);
      hafizaPermissionState = "prompt";
      if (typeof updateHafizaReconnectPill === "function") updateHafizaReconnectPill();
      notifySaveErrorThrottled("hafiza.txt yazma izni kesildi — yeniden izin verin.");
    } finally {
      hafizaWriteBusy = false;
      if (hafizaWritePending) {
        hafizaWritePending = false;
        writeStateToHafizaFile();
      }
    }
  }

  async function persistState(opts) {
    if (_persistBusy) {
      _persistPending = true;
      return;
    }
    _persistBusy = true;
    const forceGc = !!(opts && opts.gcBlobs);
    try {
      if (state && typeof state === "object") {
        state.schemaVersion = STATE_SCHEMA_VERSION;
        state.updatedAt = Date.now();
      }
      const cleanState = buildCleanStateForPersistence(state);
      const db = await openDB();
      const hasBlobStore = db.objectStoreNames.contains(BLOB_STORE);
      if (hasBlobStore) {
        const extracted = extractBlobsForPersistence(cleanState);
        const newBlobs = [];
        extracted.blobs.forEach((val, key) => {
          if (!_persistedBlobKeys.has(key)) newBlobs.push([key, val]);
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction([STORE, BLOB_STORE], "readwrite");
          const bStore = tx.objectStore(BLOB_STORE);
          newBlobs.forEach(([key, val]) => bStore.put(val, key));
          tx.objectStore(STORE).put(extracted.state, KEY);
          tx.oncomplete = () => {
            newBlobs.forEach(([key]) => _persistedBlobKeys.add(key));
            resolve();
          };
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error("IndexedDB yazma iptal edildi"));
        });
        if (forceGc || !_blobGcScheduled) {
          _blobGcScheduled = true;
          setTimeout(async () => {
            try { await gcOrphanBlobs(); } finally { _blobGcScheduled = false; }
          }, forceGc ? 100 : 12000);
        }
      } else {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE, "readwrite");
          tx.objectStore(STORE).put(cleanState, KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error("IndexedDB yazma iptal edildi"));
        });
      }
    } catch (e) {
      console.error("persistState hatası:", e);
      notifySaveErrorThrottled("Tarayıcı kaydı başarısız — depolama alanını kontrol edin.");
    } finally {
      _persistBusy = false;
      if (_persistPending) {
        _persistPending = false;
        persistState();
      }
    }
    writeStateToHafizaFile();
    takeSnapshotIfDue().catch((e) => console.warn(e));
  }

  window.NHStorage = {
    SCHEMA_VERSION: STATE_SCHEMA_VERSION,
    BLOB_REF_PREFIX: BLOB_REF_PREFIX,
    migrateStateSchema: migrateStateSchema,
    extractBlobsForPersistence: extractBlobsForPersistence,
    hydrateBlobsWithMap: hydrateBlobsWithMap,
    hydrateBlobsInState: hydrateBlobsInState,
    collectBlobRefs: collectBlobRefs,
    gcOrphanBlobs: gcOrphanBlobs,
    getBlob: getBlob,
    putBlob: putBlob,
    hasBlob: hasBlob,
    seedWidgetChecksums: seedWidgetChecksums,
    buildCleanStateForPersistence: buildCleanStateForPersistence,
  };

  let saveTimer = null;
  function scheduleSave() {
    if (typeof state !== "undefined" && state && typeof state === "object") {
      state.updatedAt = Date.now();
    }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persistState();
    }, 500);
    if (window.NHSync && typeof window.NHSync.schedulePush === "function") {
      window.NHSync.schedulePush();
    }
    if (window.NHOSWidgets && typeof window.NHOSWidgets.schedulePush === "function") {
      window.NHOSWidgets.schedulePush();
    }
    if (window.NHNative && typeof window.NHNative.scheduleNotificationSync === "function") {
      window.NHNative.scheduleNotificationSync();
    }
  }
  function flushPendingSave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      persistState();
    }
  }
  window.addEventListener("beforeunload", flushPendingSave);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPendingSave();
  });

  /* ================= Sürümlü Otomatik Yedek (Snapshots) ================= */
  const BACKUP_DB_NAME = "notHubBackups";
  const BACKUP_STORE = "snapshots";
  const BACKUP_DB_VERSION = 1;
  let _lastSnapshotId = 0;
  let _lastAutoSnapshotAt = null; // bellekteki önbellek (null = henüz okunmadı)

  function nextSnapshotId() {
    let now = Date.now();
    if (now <= _lastSnapshotId) now = _lastSnapshotId + 1;
    _lastSnapshotId = now;
    return now;
  }

  let _backupDbPromise = null;
  function openBackupDB() {
    if (_backupDbPromise) return _backupDbPromise;
    _backupDbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { _backupDbPromise = null; return reject(new Error("IndexedDB desteklenmiyor")); }
      const req = indexedDB.open(BACKUP_DB_NAME, BACKUP_DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(BACKUP_STORE)) {
          db.createObjectStore(BACKUP_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => { _backupDbPromise = null; };
        db.onversionchange = () => { db.close(); _backupDbPromise = null; };
        resolve(db);
      };
      req.onerror = () => { _backupDbPromise = null; reject(req.error); };
    });
    return _backupDbPromise;
  }

  function fastChecksum(str) {
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash) + str.charCodeAt(i);
      hash |= 0;
    }
    return hash;
  }

  function formatDateTime(ts) {
    try {
      const d = new Date(ts);
      return d.toLocaleString("tr-TR", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (e) {
      return String(ts);
    }
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 KB";
    if (bytes < 1024 * 1024) {
      return (bytes / 1024).toFixed(1) + " KB";
    }
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  async function getAllSnapshots() {
    try {
      const db = await openBackupDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(BACKUP_STORE, "readonly");
        const req = tx.objectStore(BACKUP_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn("getAllSnapshots hatası:", e);
      return [];
    }
  }

  async function getSnapshotById(id) {
    try {
      const db = await openBackupDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(BACKUP_STORE, "readonly");
        const req = tx.objectStore(BACKUP_STORE).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn("getSnapshotById hatası:", e);
      return null;
    }
  }

  async function deleteSnapshotById(id) {
    try {
      const db = await openBackupDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(BACKUP_STORE, "readwrite");
        const req = tx.objectStore(BACKUP_STORE).delete(id);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      console.warn("deleteSnapshotById hatası:", e);
      return false;
    }
  }

  async function pruneSnapshots() {
    try {
      const snapshots = await getAllSnapshots();
      if (!snapshots || snapshots.length === 0) return;

      snapshots.sort((a, b) => b.at - a.at);

      const now = Date.now();
      const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
      const MAX_TOTAL_SIZE = 200 * 1024 * 1024; // 200 MB

      const getDayKey = (ts) => {
        const d = new Date(ts);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      };

      // "içe aktarma öncesi" ve "geri yükleme öncesi" en yeni 2 tanesi saklanma süresine bakılmaksızın korunsun
      const specialSnapshots = snapshots.filter(
        (s) => s.label === "içe aktarma öncesi" || s.label === "geri yükleme öncesi"
      );
      const specialProtectedIds = new Set(specialSnapshots.slice(0, 2).map((s) => s.id));

      const toKeep = new Set();
      const seenDays = new Set();

      snapshots.forEach((s, idx) => {
        // En yeni 6 sürümü hep koru
        if (idx < 6) {
          toKeep.add(s.id);
          seenDays.add(getDayKey(s.at));
          return;
        }

        // En yeni 2 özel sürüm saklanma süresine bakılmaksızın korunsun
        if (specialProtectedIds.has(s.id)) {
          toKeep.add(s.id);
          seenDays.add(getDayKey(s.at));
          return;
        }

        // 7 günden eski olanları sil
        if (now - s.at > SEVEN_DAYS_MS) {
          return;
        }

        // Son 7 takvim günü için her günün SADECE en yeni sürümünü koru
        const dayKey = getDayKey(s.at);
        if (!seenDays.has(dayKey)) {
          seenDays.add(dayKey);
          toKeep.add(s.id);
        }
      });

      // Ek güvenlik: toplam boyut 200 MB'ı geçerse en eskiden başlayarak sil (en yeni 3 sürüm dokunulmaz kalsın)
      let keptList = snapshots.filter((s) => toKeep.has(s.id));
      let totalSize = keptList.reduce((acc, s) => acc + (s.size || 0), 0);

      if (totalSize > MAX_TOTAL_SIZE) {
        const oldestFirst = keptList.slice().sort((a, b) => a.at - b.at);
        const top3InviolableIds = new Set(snapshots.slice(0, 3).map((s) => s.id));
        let keptCount = keptList.length;

        for (const s of oldestFirst) {
          if (totalSize <= MAX_TOTAL_SIZE || keptCount <= 3) break;
          if (!top3InviolableIds.has(s.id)) {
            toKeep.delete(s.id);
            keptCount--;
            totalSize -= (s.size || 0);
          }
        }
      }

      const toDeleteIds = snapshots.filter((s) => !toKeep.has(s.id)).map((s) => s.id);
      if (toDeleteIds.length === 0) return;

      const db = await openBackupDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(BACKUP_STORE, "readwrite");
        const store = tx.objectStore(BACKUP_STORE);
        toDeleteIds.forEach((id) => store.delete(id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error("Snapshot silme iptal edildi"));
      });
    } catch (e) {
      console.warn("pruneSnapshots hatası:", e);
    }
  }

  async function takeSnapshot(label) {
    try {
      if (!state || !state.widgets) return null;
      const data = serializeCleanState(state);
      const size = new Blob([data]).size;
      const at = Date.now();
      const id = nextSnapshotId();
      const record = { id, at, label, size, data };

      const db = await openBackupDB();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(BACKUP_STORE, "readwrite");
        tx.objectStore(BACKUP_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error("Snapshot kayıt iptal edildi"));
      });

      await pruneSnapshots();
      return record;
    } catch (e) {
      console.warn("takeSnapshot hatası:", e);
      return null;
    }
  }

  async function takeSnapshotIfDue() {
    if (_snapshotBusy) return;
    _snapshotBusy = true;
    try {
      if (!state || !state.widgets) return;
      const SIXTY_MIN_MS = 60 * 60 * 1000;

      // Bu fonksiyon her kayıtta çalışır: tüm sürümleri (büyük veri) her seferinde okumamak için
      // son otomatik sürüm zamanı bellekte tutulur, sürümler sadece süre dolunca okunur.
      if (_lastAutoSnapshotAt !== null && Date.now() - _lastAutoSnapshotAt < SIXTY_MIN_MS) {
        return;
      }

      const snapshots = await getAllSnapshots();
      snapshots.sort((a, b) => b.at - a.at);

      const lastAuto = snapshots.find((s) => s.label === "otomatik");
      _lastAutoSnapshotAt = lastAuto ? lastAuto.at : 0;

      if (Date.now() - _lastAutoSnapshotAt < SIXTY_MIN_MS) {
        return;
      }

      const latest = snapshots[0];
      const dataStr = serializeCleanState(state);
      if (latest) {
        const currentHash = fastChecksum(dataStr);
        const latestHash = fastChecksum(latest.data);
        const dataSize = new Blob([dataStr]).size;
        if (dataSize === latest.size && currentHash === latestHash) {
          _lastAutoSnapshotAt = Date.now();
          return;
        }
      }

      await takeSnapshot("otomatik");
      _lastAutoSnapshotAt = Date.now();
    } catch (e) {
      console.warn("takeSnapshotIfDue hatası:", e);
    } finally {
      _snapshotBusy = false;
    }
  }
