"use strict";
/* js/26-native-ota.js — Windows (Tauri 2) & Android (Capacitor + Capgo Self-Hosted OTA) Köprüsü
   Normal web tarayıcısında sıfır hata ile pasif kalır; native pakette otomatik devreye girer. */

(function () {
  const APP_VERSION = "1.1.0";
  const OTA_URL_KEY = "pantheon_ota_manifest_url_v1";
  const NOTIF_PREFS_KEY = "pantheon_notif_prefs_v1";
  const PC_UPDATE_DISMISSED_KEY = "pantheon_dismissed_pc_update_v1";
  const AUTOSTART_SILENT_KEY = "pantheon_autostart_silent_v1";
  const DEFAULT_OTA_MANIFEST_URL = ""; // GitHub Actions veya kullanıcı ayarından doldurulur
  const DEFAULT_WINDOWS_RELEASE_URL = ""; // GitHub Actions tarafından release URL'si ile doldurulur

  function normalizeNotifHHMM(val, fallback) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(val || "").trim());
    if (!m) return fallback;
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
    return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
  }

  function isInQuietHours(tsOrDate, prefsObj) {
    const p = prefsObj || getNotificationPrefs();
    if (!p || !p.dndEnabled) return false;
    const startMin = parseNotifHHMM(p.dndStart);
    const endMin = parseNotifHHMM(p.dndEnd);
    if (startMin === null || endMin === null || startMin === endMin) return false;
    const d = tsOrDate instanceof Date
      ? tsOrDate
      : new Date(tsOrDate != null ? Number(tsOrDate) : Date.now());
    if (isNaN(d.getTime())) return false;
    const curMin = d.getHours() * 60 + d.getMinutes();
    if (startMin < endMin) return curMin >= startMin && curMin < endMin;
    return curMin >= startMin || curMin < endMin;
  }

  function getNotificationPrefs() {
    let raw = null;
    try {
      if (typeof state !== "undefined" && state && state.notificationSettings && typeof state.notificationSettings === "object") {
        raw = state.notificationSettings;
      }
    } catch (_) {}
    if (!raw) {
      try {
        const s = localStorage.getItem(NOTIF_PREFS_KEY);
        if (s) raw = JSON.parse(s);
      } catch (_) {}
    }
    const rTypes = raw && raw.types && typeof raw.types === "object" ? raw.types : null;
    return {
      sound: !!(raw && raw.sound === true),
      vibrate: raw ? (raw.vibrate !== false) : true,
      haptics: raw ? (raw.haptics !== false) : true,
      dndEnabled: !!(raw && raw.dndEnabled === true),
      dndStart: normalizeNotifHHMM(raw && raw.dndStart, "23:00"),
      dndEnd: normalizeNotifHHMM(raw && raw.dndEnd, "08:00"),
      types: {
        reminders: rTypes ? (rTypes.reminders !== false) : true,
        timeblock: rTypes ? (rTypes.timeblock !== false) : true,
        habits: rTypes ? (rTypes.habits !== false) : true,
        countdown: rTypes ? (rTypes.countdown !== false) : true,
      },
    };
  }

  function setNotificationPrefs(patch) {
    const cur = getNotificationPrefs();
    const p = patch && typeof patch === "object" ? patch : {};
    const curTypes = cur.types || { reminders: true, timeblock: true, habits: true, countdown: true };
    const patchTypes = p.types && typeof p.types === "object" ? p.types : {};
    const next = {
      sound: p.sound !== undefined ? !!p.sound : cur.sound,
      vibrate: p.vibrate !== undefined ? !!p.vibrate : cur.vibrate,
      haptics: p.haptics !== undefined ? !!p.haptics : cur.haptics,
      dndEnabled: p.dndEnabled !== undefined ? !!p.dndEnabled : cur.dndEnabled,
      dndStart: p.dndStart !== undefined ? normalizeNotifHHMM(p.dndStart, cur.dndStart) : cur.dndStart,
      dndEnd: p.dndEnd !== undefined ? normalizeNotifHHMM(p.dndEnd, cur.dndEnd) : cur.dndEnd,
      types: {
        reminders: patchTypes.reminders !== undefined ? !!patchTypes.reminders : (curTypes.reminders !== false),
        timeblock: patchTypes.timeblock !== undefined ? !!patchTypes.timeblock : (curTypes.timeblock !== false),
        habits: patchTypes.habits !== undefined ? !!patchTypes.habits : (curTypes.habits !== false),
        countdown: patchTypes.countdown !== undefined ? !!patchTypes.countdown : (curTypes.countdown !== false),
      },
    };
    try {
      localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(next));
    } catch (_) {}
    try {
      if (typeof state !== "undefined" && state) {
        state.notificationSettings = Object.assign({}, next, { types: Object.assign({}, next.types) });
        if (typeof scheduleSave === "function") scheduleSave();
      }
    } catch (_) {}
    syncTrayNotificationSound(next.sound);
    scheduleNotificationSync();
    return next;
  }

  async function syncTrayNotificationSound(enabled) {
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function") {
        await window.__TAURI__.core.invoke("sync_tray_notif_sound", { enabled: !!enabled });
        return true;
      }
    } catch (_) {}
    return false;
  }

  let _notifAudioCtx = null;
  function playSoftNotificationChime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      if (!_notifAudioCtx || _notifAudioCtx.state === "closed") {
        _notifAudioCtx = new AC();
      }
      if (_notifAudioCtx.state === "suspended") {
        _notifAudioCtx.resume().catch(() => {});
      }
      const now = _notifAudioCtx.currentTime;
      [660, 880].forEach((freq, idx) => {
        const osc = _notifAudioCtx.createOscillator();
        const gain = _notifAudioCtx.createGain();
        const t0 = now + idx * 0.11;
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        osc.connect(gain);
        gain.connect(_notifAudioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.3);
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  function isTauriEnv() {
    return !!(window.__TAURI_INTERNALS__ || window.__TAURI__);
  }

  function isCapacitorEnv() {
    try {
      return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
    } catch (_) {
      return false;
    }
  }

  function getPlatform() {
    if (isTauriEnv()) return "windows";
    if (isCapacitorEnv()) return "android";
    return "web";
  }

  function parseSemver(v) {
    return String(v || "0.0.0")
      .replace(/^v/i, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  }

  function isNewerVersion(remote, current) {
    const r = parseSemver(remote);
    const c = parseSemver(current);
    const len = Math.max(r.length, c.length, 3);
    for (let i = 0; i < len; i++) {
      const rv = r[i] || 0;
      const cv = c[i] || 0;
      if (rv > cv) return true;
      if (rv < cv) return false;
    }
    return false;
  }

  function getOtaManifestUrl() {
    try {
      const saved = localStorage.getItem(OTA_URL_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch (_) {}
    if (typeof window.NH_OTA_MANIFEST_URL === "string" && window.NH_OTA_MANIFEST_URL.trim()) {
      return window.NH_OTA_MANIFEST_URL.trim();
    }
    return DEFAULT_OTA_MANIFEST_URL;
  }

  function setOtaManifestUrl(url) {
    const clean = String(url || "").trim();
    try {
      if (clean) localStorage.setItem(OTA_URL_KEY, clean);
      else localStorage.removeItem(OTA_URL_KEY);
    } catch (_) {}
    return clean;
  }

  function getCapacitorUpdater() {
    try {
      const plugins = window.Capacitor && window.Capacitor.Plugins;
      return (plugins && plugins.CapacitorUpdater) || null;
    } catch (_) {
      return null;
    }
  }

  async function notifyOtaReady() {
    const updater = getCapacitorUpdater();
    if (!updater || typeof updater.notifyAppReady !== "function") return;
    try {
      await updater.notifyAppReady();
    } catch (_) {}
  }

  async function fetchOtaJson(url) {
    if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function") {
      try {
        const raw = await window.__TAURI__.core.invoke("fetch_ota_json", { url: String(url || "") });
        if (typeof raw === "string" && raw.trim()) return JSON.parse(raw);
      } catch (_) {}
    }
    const capHttp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorHttp;
    if (isCapacitorEnv() && capHttp && typeof capHttp.get === "function") {
      const resp = await capHttp.get({
        url: url,
        headers: { "Cache-Control": "no-cache" },
      });
      if (!resp || (resp.status && (resp.status < 200 || resp.status >= 300))) {
        throw new Error("HTTP " + (resp ? resp.status : "ERR"));
      }
      return typeof resp.data === "string" ? JSON.parse(resp.data) : resp.data;
    }
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return await res.json();
  }

  async function checkAndroidOta(manual) {
    const updater = getCapacitorUpdater();
    const manifestUrl = getOtaManifestUrl();
    if (!manifestUrl) {
      if (manual && typeof showToast === "function") {
        showToast("OTA güncelleme adresi (version.json) henüz ayarlanmadı.");
      }
      return { ok: false, reason: "no_url" };
    }
    try {
      const sep = manifestUrl.includes("?") ? "&" : "?";
      const data = await fetchOtaJson(manifestUrl + sep + "t=" + Date.now());
      const remoteVer = String(data && data.version || "").trim();
      const rawZipUrl = String(data && data.url || "").trim();
      if (!remoteVer || !rawZipUrl) throw new Error("Geçersiz manifest");
      const zipUrl = new URL(rawZipUrl, manifestUrl).href;
      if (!isNewerVersion(remoteVer, APP_VERSION)) {
        if (manual && typeof showToast === "function") {
          showToast("Pantheon güncel (v" + APP_VERSION + ").");
        }
        return { ok: true, updated: false, version: APP_VERSION };
      }
      if (!updater || typeof updater.download !== "function") {
        if (manual && typeof showToast === "function") {
          showToast("Yeni sürüm mevcut: v" + remoteVer);
        }
        return { ok: true, updated: false, available: remoteVer };
      }
      if (manual && typeof showToast === "function") {
        showToast("v" + remoteVer + " indiriliyor...");
      }
      const bundle = await updater.download({
        id: "pantheon-" + remoteVer,
        url: zipUrl,
        version: remoteVer,
      });
      const applyNow = typeof nhConfirm === "function"
        ? await nhConfirm({
            title: "Yeni Sürüm Hazır (v" + remoteVer + ")",
            message: (data.notes ? data.notes + "\n\n" : "") + "Güncelleme indirildi. Uygulama şimdi yenilensin mi?",
            confirmText: "Şimdi Yenile",
            cancelText: "Sonra",
          })
        : true;
      if (applyNow && bundle && bundle.id && typeof updater.set === "function") {
        await updater.set({ id: bundle.id });
      } else {
        if (bundle && bundle.id && typeof updater.next === "function") {
          try { await updater.next({ id: bundle.id }); } catch (_) {}
        }
        if (typeof showToast === "function") {
          showToast("v" + remoteVer + " hazır — sonraki açılışta uygulanacak.");
        }
      }
      return { ok: true, updated: true, version: remoteVer };
    } catch (err) {
      if (manual && typeof showToast === "function") {
        showToast("Güncelleme kontrolü başarısız: " + (err && err.message ? err.message : "Ağ hatası"));
      }
      return { ok: false, error: String(err) };
    }
  }

  function showPcUpdateBanner(info) {
    const opts = info || {};
    const ver = String(opts.version || "").trim();
    if (!ver) return null;
    const dlUrl = String(opts.downloadUrl || opts.releaseUrl || DEFAULT_WINDOWS_RELEASE_URL || "").trim();
    const notes = String(opts.notes || "").trim();

    const existing = document.getElementById("pc-update-banner");
    if (existing) existing.remove();

    const banner = document.createElement("div");
    banner.id = "pc-update-banner";
    banner.className = "pc-update-banner";
    banner.setAttribute("role", "status");

    const meta = document.createElement("div");
    meta.className = "pc-update-banner-meta";
    const titleEl = document.createElement("div");
    titleEl.className = "pc-update-banner-title";
    titleEl.textContent = "Yeni Pantheon v" + ver + " hazır";
    const subEl = document.createElement("div");
    subEl.className = "pc-update-banner-sub";
    subEl.textContent = notes || "Windows kurulum paketini indirip güncelleyebilirsin.";
    meta.appendChild(titleEl);
    meta.appendChild(subEl);

    const dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.className = "pc-update-dl-btn";
    dlBtn.textContent = "İndir";
    dlBtn.addEventListener("click", () => {
      if (dlUrl) openExternalUrl(dlUrl);
    });

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pc-update-close-btn";
    closeBtn.title = "Kapat";
    closeBtn.setAttribute("aria-label", "Kapat");
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => {
      try { sessionStorage.setItem(PC_UPDATE_DISMISSED_KEY, ver); } catch (_) {}
      banner.remove();
    });

    banner.appendChild(meta);
    banner.appendChild(dlBtn);
    banner.appendChild(closeBtn);
    document.body.appendChild(banner);
    return banner;
  }

  async function checkTauriUpdater(manual) {
    try {
      const tauri = window.__TAURI__;
      if (tauri && tauri.updater && typeof tauri.updater.check === "function") {
        const update = await tauri.updater.check();
        if (!update) {
          if (manual && typeof showToast === "function") {
            showToast("Pantheon güncel (v" + APP_VERSION + ").");
          }
          return { ok: true, updated: false, version: APP_VERSION };
        }
        const ok = typeof nhConfirm === "function"
          ? await nhConfirm({
              title: "Yeni Sürüm Hazır (v" + update.version + ")",
              message: (update.body ? update.body + "\n\n" : "") + "Güncelleme indirilip kurulsun mu?",
              confirmText: "Güncelle",
              cancelText: "Sonra",
            })
          : false;
        if (!ok) return { ok: true, updated: false, available: update.version };
        if (typeof showToast === "function") showToast("v" + update.version + " indiriliyor...");
        await update.downloadAndInstall();
        if (tauri.process && typeof tauri.process.relaunch === "function") {
          await tauri.process.relaunch();
        }
        return { ok: true, updated: true, version: update.version };
      }

      const manifestUrl = getOtaManifestUrl();
      if (!manifestUrl) {
        if (manual && typeof showToast === "function") {
          showToast("Güncelleme adresi (version.json) ayarlanmadı.");
        }
        return { ok: false, reason: "no_url" };
      }
      const sep = manifestUrl.includes("?") ? "&" : "?";
      const data = await fetchOtaJson(manifestUrl + sep + "t=" + Date.now());
      const remoteVer = String((data && data.version) || "").trim();
      if (!remoteVer) throw new Error("Geçersiz manifest");
      if (!isNewerVersion(remoteVer, APP_VERSION)) {
        if (manual && typeof showToast === "function") {
          showToast("Pantheon güncel (v" + APP_VERSION + ").");
        }
        return { ok: true, updated: false, version: APP_VERSION };
      }
      const dlUrl = String((data && (data.windowsUrl || data.releaseUrl)) || DEFAULT_WINDOWS_RELEASE_URL || manifestUrl).trim();
      let dismissedVer = "";
      try { dismissedVer = sessionStorage.getItem(PC_UPDATE_DISMISSED_KEY) || ""; } catch (_) {}
      if (manual || dismissedVer !== remoteVer) {
        showPcUpdateBanner({
          version: remoteVer,
          notes: data && data.notes,
          downloadUrl: dlUrl,
          releaseUrl: (data && data.releaseUrl) || DEFAULT_WINDOWS_RELEASE_URL,
        });
      }
      return { ok: true, updated: false, available: remoteVer, downloadUrl: dlUrl };
    } catch (err) {
      if (manual && typeof showToast === "function") {
        showToast("Güncelleme kontrolü başarısız.");
      }
      return { ok: false, error: String(err) };
    }
  }

  async function checkForUpdates(manual) {
    const plat = getPlatform();
    if (plat === "windows") return checkTauriUpdater(!!manual);
    if (plat === "android") return checkAndroidOta(!!manual);
    if (getOtaManifestUrl()) return checkAndroidOta(!!manual);
    if (manual && typeof showToast === "function") {
      showToast("Pantheon Web v" + APP_VERSION + " — uygulama içi güncelleme .exe / .apk içinde aktiftir.");
    }
    return { ok: true, updated: false, platform: "web" };
  }

  async function openExternalUrl(url) {
    const target = String(url || "").trim();
    if (!target) return false;
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.opener && typeof window.__TAURI__.opener.openUrl === "function") {
        await window.__TAURI__.opener.openUrl(target);
        return true;
      }
    } catch (_) {}
    window.open(target, "_blank", "noopener,noreferrer");
    return true;
  }

  function getWidgetBridgePlugin() {
    try {
      return (isCapacitorEnv() && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PantheonWidgetBridge) || null;
    } catch (_) {
      return null;
    }
  }

  async function getNotificationPermissionStatus() {
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.notification) {
        const g = await window.__TAURI__.notification.isPermissionGranted();
        return g ? "granted" : "default";
      }
      const ln = isCapacitorEnv() && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
      if (ln && typeof ln.checkPermissions === "function") {
        const perm = await ln.checkPermissions();
        return (perm && perm.display) || "default";
      }
      if ("Notification" in window) return Notification.permission || "default";
    } catch (_) {}
    return "unsupported";
  }

  async function ensureNotificationPermission() {
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.notification) {
        const notif = window.__TAURI__.notification;
        let granted = await notif.isPermissionGranted();
        if (!granted) granted = (await notif.requestPermission()) === "granted";
        return !!granted;
      }
      const ln = isCapacitorEnv() && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
      if (ln) {
        let perm = typeof ln.checkPermissions === "function" ? await ln.checkPermissions() : { display: "granted" };
        if (perm && perm.display !== "granted" && typeof ln.requestPermissions === "function") {
          perm = await ln.requestPermissions();
        }
        return !!(perm && perm.display === "granted");
      }
      if ("Notification" in window) {
        if (Notification.permission === "default") {
          return (await Notification.requestPermission()) === "granted";
        }
        return Notification.permission === "granted";
      }
    } catch (_) {}
    return false;
  }

  async function triggerNativeAlert(opts) {
    const prefs = getNotificationPrefs();
    const cfg = opts && typeof opts === "object" ? opts : {};
    const quietNow = cfg.ignoreDnd !== true && isInQuietHours(Date.now(), prefs);
    const wantSound = quietNow ? false : (cfg.sound !== undefined ? !!cfg.sound : !!prefs.sound);
    const wantVibrate = quietNow ? false : (cfg.vibrate !== undefined ? !!cfg.vibrate : (prefs.vibrate !== false));
    const wb = getWidgetBridgePlugin();
    if (wb && typeof wb.triggerAlert === "function") {
      try {
        await wb.triggerAlert({ sound: wantSound, vibrate: wantVibrate });
        return true;
      } catch (_) {}
    }
    if (wantVibrate) triggerHaptic("vibrate");
    if (wantSound) playSoftNotificationChime();
    return wantSound || wantVibrate;
  }

  function markReminderHandled(dedupeKey) {
    if (!dedupeKey) return;
    try {
      const wb = getWidgetBridgePlugin();
      if (wb && typeof wb.markReminderHandled === "function") {
        wb.markReminderHandled({ dedupeKey: String(dedupeKey) });
      }
    } catch (_) {}
  }

  async function sendNativeNotification(title, body, opts) {
    const t = String(title || "Pantheon");
    const b = String(body || "");
    const cfg = opts && typeof opts === "object" ? opts : {};
    const prefs = getNotificationPrefs();
    const quietNow = cfg.ignoreDnd !== true && isInQuietHours(Date.now(), prefs);
    const wantSound = quietNow ? false : (cfg.sound !== undefined ? !!cfg.sound : !!prefs.sound);
    const wantVibrate = quietNow ? false : (cfg.vibrate !== undefined ? !!cfg.vibrate : (prefs.vibrate !== false));

    // 1. Windows (Tauri 2) sistem bildirimi
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.notification) {
        const notif = window.__TAURI__.notification;
        let granted = await notif.isPermissionGranted();
        if (!granted) {
          const perm = await notif.requestPermission();
          granted = perm === "granted";
        }
        if (granted) {
          notif.sendNotification({ title: t, body: b, silent: !wantSound });
          if (wantSound && cfg.playWebChime !== false) playSoftNotificationChime();
          return true;
        }
      }
    } catch (_) {}
    // 2. Android (Native Receiver / Capacitor LocalNotifications) sistem bildirimi
    try {
      if (isCapacitorEnv()) {
        const granted = await ensureNotificationPermission();
        if (granted) {
          const wb = getWidgetBridgePlugin();
          if (wb && typeof wb.showNotification === "function") {
            await wb.showNotification({
              id: Math.floor(Date.now() % 2000000000),
              title: t,
              body: b,
              sound: wantSound,
              vibrate: wantVibrate,
              dedupeKey: String(cfg.dedupeKey || ""),
            });
            return true;
          }
          const ln = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
          if (ln && typeof ln.schedule === "function") {
            const chId = await ensureFallbackChannel(ln, wantSound, wantVibrate);
            await ln.schedule({
              notifications: [{
                id: Math.floor(Date.now() % 2147480000),
                title: t,
                body: b,
                channelId: chId,
                schedule: { at: new Date(Date.now() + 150), allowWhileIdle: true }
              }]
            });
            return true;
          }
        }
      }
    } catch (_) {}
    // 3. Web Tarayıcı bildirimi
    try {
      if ("Notification" in window) {
        if (Notification.permission === "default") {
          await Notification.requestPermission();
        }
        if (Notification.permission === "granted") {
          const customIcon = cfg.icon || (typeof state !== "undefined" && state && state.appIcon ? state.appIcon : "");
          const payload = { body: b, silent: !wantSound };
          if (customIcon) payload.icon = customIcon;
          if (wantVibrate) payload.vibrate = [220, 90, 260];
          new Notification(t, payload);
          if (wantSound && cfg.playWebChime !== false) playSoftNotificationChime();
          if (wantVibrate) triggerHaptic("vibrate");
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  const readyFallbackChannels = {};
  async function ensureFallbackChannel(ln, sound, vibrate) {
    const key = "pantheon_notif_v2_" + (sound ? "s" : "") + (vibrate ? "v" : "q");
    if (readyFallbackChannels[key] || !ln || typeof ln.createChannel !== "function") return key;
    try {
      await ln.createChannel({
        id: key,
        name: "Pantheon Bildirimleri",
        description: "Pantheon ses ve titreşim bildirim kanalı",
        importance: 4,
        visibility: 1,
        vibration: !!vibrate,
        sound: sound ? undefined : null,
        lights: true,
      });
      readyFallbackChannels[key] = true;
    } catch (_) {}
    return key;
  }

  function triggerHaptic(style) {
    try {
      if (style !== "vibrate" && getNotificationPrefs().haptics === false) return;
      const hap = isCapacitorEnv() && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
      if (hap) {
        if (style === "vibrate" && typeof hap.vibrate === "function") {
          hap.vibrate({ duration: 320 });
          return;
        }
        if (style === "selection") {
          if (typeof hap.selectionChanged === "function") {
            hap.selectionChanged();
            return;
          }
          if (typeof hap.impact === "function") {
            hap.impact({ style: "LIGHT" });
            return;
          }
        }
        if (style === "warning" && typeof hap.notification === "function") {
          hap.notification({ type: "WARNING" });
          return;
        }
        if (style === "success" && typeof hap.notification === "function") {
          hap.notification({ type: "SUCCESS" });
          return;
        }
        if (typeof hap.impact === "function") {
          const impStyle = style === "heavy" ? "HEAVY" : (style === "medium" ? "MEDIUM" : "LIGHT");
          hap.impact({ style: impStyle });
          return;
        }
      }
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        if (style === "vibrate") {
          navigator.vibrate([220, 90, 260]);
        } else if (document.body.classList.contains("mobile-ui-active")) {
          const ms = style === "selection" ? 5 : (style === "warning" || style === "heavy" ? 20 : (style === "medium" ? 16 : 8));
          navigator.vibrate(ms);
        }
      }
    } catch (_) {}
  }

  async function getAutostartEnabled() {
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function") {
        return !!(await window.__TAURI__.core.invoke("plugin:autostart|is_enabled"));
      }
    } catch (_) {}
    return false;
  }

  async function setAutostartEnabled(on) {
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function") {
        await window.__TAURI__.core.invoke(on ? "plugin:autostart|enable" : "plugin:autostart|disable");
        return true;
      }
    } catch (_) {}
    return false;
  }

  async function getAutostartSilent() {
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function") {
        const res = await window.__TAURI__.core.invoke("get_autostart_silent");
        const val = res !== false;
        try { localStorage.setItem(AUTOSTART_SILENT_KEY, val ? "1" : "0"); } catch (_) {}
        return val;
      }
    } catch (_) {}
    try {
      const saved = localStorage.getItem(AUTOSTART_SILENT_KEY);
      if (saved === "0") return false;
    } catch (_) {}
    return true;
  }

  async function setAutostartSilent(silent) {
    const val = !!silent;
    try { localStorage.setItem(AUTOSTART_SILENT_KEY, val ? "1" : "0"); } catch (_) {}
    try {
      if (isTauriEnv() && window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function") {
        await window.__TAURI__.core.invoke("set_autostart_silent", { silent: val });
        return true;
      }
    } catch (_) {
      return false;
    }
    return true;
  }

  const SCHED_BASE_ID = 41000;
  let schedSyncTimer = null;
  let smartNotifTimer = null;
  let lastNotifFiredMap = {};

  function parseNotifHHMM(str) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || "").trim());
    if (!m) return null;
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh < 0 || hh > 24 || mm < 0 || mm > 59 || (hh === 24 && mm > 0)) return null;
    return hh * 60 + mm;
  }

  function resolveTimePieSlicesForNotif(w) {
    if (!w || w.type !== "timepie") return [];
    const list = (Array.isArray(w.timeEntries) && w.timeEntries.length)
      ? w.timeEntries
      : (Array.isArray(w.timeSlices) ? w.timeSlices : []);
    if (!list.length) return [];
    const parsedStart = parseNotifHHMM(w.timeDayStart);
    const dayStartMin = parsedStart !== null ? parsedStart : 480;
    let cursor = 0;
    const resolved = [];
    for (const sl of list) {
      if (!sl) continue;
      const customStart = parseNotifHHMM(sl.startTime);
      const customEnd = parseNotifHHMM(sl.endTime);
      let startTotalMin;
      if (customStart !== null) {
        startTotalMin = customStart % 1440;
        const durMins = customEnd !== null
          ? (customEnd > customStart ? (customEnd - customStart) : (1440 - customStart + customEnd))
          : Math.max(0, (Number(sl.hours) || 0) * 60);
        const rel = ((customStart - dayStartMin) % 1440 + 1440) % 1440;
        cursor = rel + durMins;
      } else {
        const dur = Math.max(0, (Number(sl.hours) || 0) * 60);
        if (dur <= 0) continue;
        startTotalMin = ((dayStartMin + cursor) % 1440 + 1440) % 1440;
        cursor += dur;
      }
      resolved.push({
        label: sl.label || "Blok",
        startMin: Math.round(startTotalMin),
      });
    }
    return resolved;
  }

  function buildUpcomingNotifications() {
    const items = [];
    if (typeof state === "undefined" || !state || !Array.isArray(state.widgets)) return items;
    const prefs = getNotificationPrefs();
    const tPref = prefs.types || {};
    const alertFlagsFor = (atMs) => {
      const q = isInQuietHours(atMs, prefs);
      return {
        sound: q ? false : !!prefs.sound,
        vibrate: q ? false : (prefs.vibrate !== false),
      };
    };
    const now = new Date();
    const nowMs = now.getTime();
    const horizonMs = nowMs + 24 * 60 * 60 * 1000;
    const todayKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();

    for (const w of state.widgets) {
      if (!w) continue;
      // 1. Saat Alarmları (her zaman aktif — DND ve filtrelerden bağımsız)
      if (w.type === "clock") {
        const alarms = (Array.isArray(w.clockAlarms) && w.clockAlarms.length)
          ? w.clockAlarms
          : (Array.isArray(w.alarms) ? w.alarms : []);
        for (const al of alarms) {
          if (!al || !al.enabled) continue;
          let atMs = Number(al.targetAt || 0);
          if (!atMs || isNaN(atMs) || atMs <= nowMs + 5000) {
            if (!al.time) continue;
            const mins = parseNotifHHMM(al.time);
            if (mins === null) continue;
            const hh = Math.floor(mins / 60), mm = mins % 60;
            const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
            if (target.getTime() <= nowMs + 5000) target.setDate(target.getDate() + 1);
            atMs = target.getTime();
          }
          if (atMs > nowMs + 5000 && atMs <= horizonMs) {
            items.push({
              title: "Alarm (" + (al.time || "--:--") + ")",
              body: al.label || w.title || "Alarm zamanı",
              atMs: atMs,
              kind: "clock",
              dedupeKey: "clk_" + w.id + "_" + (al.id || al.time || atMs),
              sound: true,
              vibrate: true,
            });
          }
        }
      }
      // 2. Not & Yapışkan Not & Takvim Hatırlatıcıları (gerçek alan: w.noteReminders + eski: w.reminderAt)
      if (tPref.reminders !== false && Array.isArray(w.noteReminders)) {
        for (const rem of w.noteReminders) {
          if (!rem || rem.enabled === false || rem.fired) continue;
          let ts = Number(rem.targetAt || rem.targetMs || 0);
          if ((!ts || isNaN(ts)) && rem.time) {
            const mins = parseNotifHHMM(rem.time);
            if (mins !== null) {
              const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(mins / 60), mins % 60, 0, 0);
              if (target.getTime() <= nowMs + 5000) target.setDate(target.getDate() + 1);
              ts = target.getTime();
            }
          }
          if (!isNaN(ts) && ts > nowMs + 5000 && ts <= horizonMs) {
            const flags = alertFlagsFor(ts);
            items.push({
              title: w.title || "Not Hatırlatması",
              body: rem.label || "Hatırlatma zamanı geldi",
              atMs: ts,
              kind: "reminder",
              dedupeKey: rem.id ? ("rem_" + rem.id) : ("rem_" + w.id + "_" + ts),
              sound: flags.sound,
              vibrate: flags.vibrate,
            });
          }
        }
      }
      if (tPref.reminders !== false && w.reminderAt && !w.reminderFired) {
        const ts = typeof w.reminderAt === "number" ? w.reminderAt : new Date(w.reminderAt).getTime();
        if (!isNaN(ts) && ts > nowMs + 5000 && ts <= horizonMs) {
          const flags = alertFlagsFor(ts);
          items.push({
            title: w.title || "Hatırlatıcı",
            body: "Not hatırlatıcısı",
            atMs: ts,
            kind: "reminder",
            dedupeKey: "rem_at_" + w.id + "_" + ts,
            sound: flags.sound,
            vibrate: flags.vibrate,
          });
        }
      }
      // 3. 24 Saat Blok Geçişleri (gerçek alan: w.timeEntries, eski test uyumu: w.timeSlices)
      if (tPref.timeblock !== false && w.type === "timepie" && w.notifyBlockSwitch === true) {
        const blocks = resolveTimePieSlicesForNotif(w);
        for (const blk of blocks) {
          const hh = Math.floor(blk.startMin / 60), mm = blk.startMin % 60;
          const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
          if (target.getTime() <= nowMs + 5000) target.setDate(target.getDate() + 1);
          const targetMs = target.getTime();
          if (targetMs <= horizonMs) {
            const targetKey = target.getFullYear() + "-" + target.getMonth() + "-" + target.getDate();
            const flags = alertFlagsFor(targetMs);
            items.push({
              title: "Yeni Zaman Bloğu",
              body: blk.label + " başladı",
              atMs: targetMs,
              kind: "smart",
              dedupeKey: "tp_" + targetKey + "_" + w.id + "_" + blk.startMin,
              sound: flags.sound,
              vibrate: flags.vibrate,
            });
          }
        }
      }
    }

    // 4. Takvim öğesi içi doğrudan hatırlatıcılar (w.noteReminders dışında kalan varsa)
    if (tPref.reminders !== false) {
      try {
        const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
        if (calW && typeof getCalDayItems === "function") {
          const existingCalIds = new Set(
            (Array.isArray(calW.noteReminders) ? calW.noteReminders : [])
              .filter((r) => r && r.calItemId)
              .map((r) => String(r.calItemId))
          );
          for (let offset = 0; offset <= 1; offset++) {
            const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
            const dKey = d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();
            const dayItems = getCalDayItems(calW, dKey);
            for (const it of dayItems) {
              if (!it || !it.rem || it.rem.enabled === false || it.rem.fired) continue;
              if (it.id && existingCalIds.has(String(it.id))) continue;
              let ts = Number(it.rem.targetAt || it.rem.targetMs || 0);
              if ((!ts || isNaN(ts)) && it.rem.time) {
                const mins = parseNotifHHMM(it.rem.time);
                if (mins !== null) {
                  ts = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(mins / 60), mins % 60, 0, 0).getTime();
                }
              }
              if (!isNaN(ts) && ts > nowMs + 5000 && ts <= horizonMs) {
                const flags = alertFlagsFor(ts);
                items.push({
                  title: "Takvim Hatırlatması",
                  body: it.text || it.rem.label || "Etkinlik zamanı",
                  atMs: ts,
                  kind: "reminder",
                  dedupeKey: it.id ? ("cal_" + it.id) : ("cal_" + dKey + "_" + ts),
                  sound: flags.sound,
                  vibrate: flags.vibrate,
                });
              }
            }
          }
        }
      } catch (_) {}
    }

    // 5. Akşam 21:00 Alışkanlık Özeti (opsiyonel: w.notifyEvening)
    if (tPref.habits !== false) {
      const pendingHabits = state.widgets.filter(
        (w) => w && w.type === "habit" && w.notifyEvening === true && !(w.habitDone && w.habitDone[todayKey])
      );
      if (pendingHabits.length > 0) {
        const target21 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0, 0, 0);
        const t21Ms = target21.getTime();
        if (t21Ms > nowMs + 5000) {
          const flags = alertFlagsFor(t21Ms);
          items.push({
            title: "Alışkanlık Hatırlatması",
            body: "Bugün " + pendingHabits.length + " alışkanlık kaldı: " + pendingHabits.map((h) => h.title || "Alışkanlık").slice(0, 3).join(", "),
            atMs: t21Ms,
            kind: "smart",
            dedupeKey: "hab21_" + todayKey,
            sound: flags.sound,
            vibrate: flags.vibrate,
          });
        }
      }
    }

    // 6. Geri Sayım Hedefleri (en fazla 24 saat ileriye)
    if (tPref.countdown !== false) {
      for (const w of state.widgets) {
        if (!w || w.type !== "countdown" || w.hidden) continue;
        const rawDt = w.countdownTarget || w.countdownDate;
        if (!rawDt) continue;
        const targetMs = new Date(rawDt).getTime();
        if (!isNaN(targetMs) && targetMs > nowMs + 5000 && targetMs <= horizonMs) {
          const flags = alertFlagsFor(targetMs);
          items.push({
            title: "Geri Sayım Tamamlandı",
            body: w.countdownLabel || w.title || "Hedef zamanı geldi",
            atMs: targetMs,
            kind: "smart",
            dedupeKey: "cd_" + w.id + "_" + targetMs,
            sound: flags.sound,
            vibrate: flags.vibrate,
          });
        }
      }
    }

    return items.sort((a, b) => a.atMs - b.atMs).slice(0, 32);
  }

  let _legacyLnCleared = false;
  async function syncScheduledNotifications() {
    try {
      if (!isCapacitorEnv()) return 0;
      const prefs = getNotificationPrefs();
      const upcoming = buildUpcomingNotifications();
      const wb = getWidgetBridgePlugin();
      const ln = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;

      let granted = true;
      if (ln && typeof ln.checkPermissions === "function") {
        const perm = await ln.checkPermissions();
        granted = !!(perm && perm.display === "granted");
      }
      if (!granted && upcoming.length > 0) return 0;

      if (wb && typeof wb.syncReminders === "function") {
        if (!_legacyLnCleared && ln && typeof ln.cancel === "function") {
          _legacyLnCleared = true;
          const oldIds = [];
          for (let i = 0; i < 40; i++) oldIds.push({ id: SCHED_BASE_ID + i });
          try { await ln.cancel({ notifications: oldIds }); } catch (_) {}
        }
        const res = await wb.syncReminders({
          itemsJson: JSON.stringify(upcoming),
          sound: !!prefs.sound,
          vibrate: prefs.vibrate !== false,
        });
        return (res && typeof res.count === "number") ? res.count : upcoming.length;
      }

      if (!ln || typeof ln.schedule !== "function") return 0;
      if (typeof ln.cancel === "function") {
        const oldIds = [];
        for (let i = 0; i < 40; i++) oldIds.push({ id: SCHED_BASE_ID + i });
        try { await ln.cancel({ notifications: oldIds }); } catch (_) {}
      }
      if (!upcoming.length) return 0;
      const chDefault = await ensureFallbackChannel(ln, !!prefs.sound, prefs.vibrate !== false);
      const chClock = await ensureFallbackChannel(ln, true, true);
      const batch = upcoming.map((it, idx) => ({
        id: SCHED_BASE_ID + idx,
        title: it.title,
        body: it.body,
        channelId: it.kind === "clock" ? chClock : chDefault,
        schedule: { at: new Date(it.atMs), allowWhileIdle: true },
      }));
      await ln.schedule({ notifications: batch });
      return batch.length;
    } catch (_) {
      return 0;
    }
  }

  function scheduleNotificationSync() {
    if (schedSyncTimer) clearTimeout(schedSyncTimer);
    schedSyncTimer = setTimeout(() => {
      schedSyncTimer = null;
      syncScheduledNotifications();
    }, 1200);
  }

  function checkSmartNotificationsTick() {
    if (typeof state === "undefined" || !state || !Array.isArray(state.widgets)) return;
    const prefs = getNotificationPrefs();
    const tPref = prefs.types || {};
    const now = new Date();
    const nowMs = now.getTime();
    const todayKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
    const nowMin = now.getHours() * 60 + now.getMinutes();

    // 24 Saat blok başlangıç kontrolü (tam başlangıç dakikasında 1 kez)
    if (tPref.timeblock !== false) {
      for (const w of state.widgets) {
        if (!w || w.type !== "timepie" || w.notifyBlockSwitch !== true) continue;
        const blocks = resolveTimePieSlicesForNotif(w);
        for (const blk of blocks) {
          if (blk.startMin === nowMin) {
            const fk = "tp:" + todayKey + ":" + w.id + ":" + blk.startMin;
            if (!lastNotifFiredMap[fk]) {
              lastNotifFiredMap[fk] = true;
              sendNativeNotification("Yeni Zaman Bloğu", blk.label + " başladı", {
                dedupeKey: "tp_" + todayKey + "_" + w.id + "_" + blk.startMin,
              });
            }
          }
        }
      }
    }

    // 21:00 Alışkanlık hatırlatması (günde 1 kez)
    if (tPref.habits !== false && now.getHours() === 21 && now.getMinutes() === 0) {
      const pending = state.widgets.filter(
        (w) => w && w.type === "habit" && w.notifyEvening === true && !(w.habitDone && w.habitDone[todayKey])
      );
      const fk = "hab21:" + todayKey;
      if (pending.length > 0 && !lastNotifFiredMap[fk]) {
        lastNotifFiredMap[fk] = true;
        sendNativeNotification(
          "Alışkanlık Hatırlatması",
          "Bugün " + pending.length + " alışkanlık kaldı: " + pending.map((h) => h.title || "Alışkanlık").slice(0, 3).join(", "),
          { dedupeKey: "hab21_" + todayKey }
        );
      }
    }

    // Geri Sayım hedef kontrolü (bir kez)
    if (tPref.countdown !== false) {
      for (const w of state.widgets) {
        if (!w || w.type !== "countdown" || w.hidden) continue;
        const rawDt = w.countdownTarget || w.countdownDate;
        if (!rawDt) continue;
        const targetMs = new Date(rawDt).getTime();
        if (isNaN(targetMs)) continue;
        if (targetMs >= nowMs - 45000 && targetMs <= nowMs + 15000) {
          const fk = "cd:" + w.id + ":" + targetMs;
          if (!lastNotifFiredMap[fk]) {
            lastNotifFiredMap[fk] = true;
            sendNativeNotification("Geri Sayım Tamamlandı", w.countdownLabel || w.title || "Hedef zamanı geldi", {
              dedupeKey: "cd_" + w.id + "_" + targetMs,
            });
          }
        }
      }
    }
  }

  // Akıllı linkleri (not editöründe Ctrl+Tıkla veya native ortamda normal tıkla) sistem tarayıcısında aç
  document.addEventListener("click", (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="http://"], a[href^="https://"]') : null;
    if (!a) return;
    const inEditable = !!a.closest('[contenteditable="true"]');
    if (inEditable) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
      openExternalUrl(a.href);
      return;
    }
    if (!isTauriEnv()) return;
    e.preventDefault();
    openExternalUrl(a.href);
  });

  function handleTrayAction(action) {
    const act = String(action || "").trim();
    if (act === "toggle-notif-sound") {
      const cur = getNotificationPrefs();
      const next = setNotificationPrefs({ sound: !cur.sound });
      document.querySelectorAll(".global-settings-panel .notif-sound-toggle").forEach((btn) => {
        btn.classList.toggle("is-on", !!next.sound);
        btn.textContent = next.sound ? "Açık" : "Kapalı";
      });
      if (typeof showToast === "function") {
        showToast(next.sound ? "Bildirim sesi açıldı" : "Bildirim sesi kapatıldı");
      }
      return next;
    }
    if (act === "quick-note") {
      if (document.body.classList.contains("invisible-mode")) return null;
      if (typeof closeAnyPopover === "function") closeAnyPopover();
      if (typeof currentActivePage !== "undefined" && currentActivePage === "calendar" && typeof switchPage === "function") {
        switchPage((typeof state !== "undefined" && state && state.activeWorkspaceId) || "home");
      }
      if (typeof state === "undefined" || !state || !Array.isArray(state.widgets) || typeof makeWidget !== "function" || typeof buildWidgetEl !== "function") {
        return null;
      }
      const host = typeof canvasInner !== "undefined" ? canvasInner : document.getElementById("canvas-inner");
      if (!host) return null;
      const c = typeof viewportCenterWorld === "function" ? viewportCenterWorld() : { x: 80, y: 80 };
      if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      const w = makeWidget({
        x: c.x,
        y: c.y,
        type: "text",
        title: "Not",
        emoji: "note",
        w: 250,
        h: 180,
        pinned: false,
        noteReminders: [],
      });
      state.widgets.push(w);
      const newEl = buildWidgetEl(w);
      newEl.classList.add("widget-boot");
      host.appendChild(newEl);
      if (typeof bringToFront === "function") bringToFront(w);
      requestAnimationFrame(() => {
        const firstEd = newEl.querySelector(".block-editable");
        if (firstEd) firstEd.focus();
      });
      if (typeof scheduleSave === "function") scheduleSave();
      if (typeof renderAllNotesList === "function") renderAllNotesList();
      return w;
    }
    return null;
  }

  let _ttbResizeHandler = null;
  let _ttbResizeTimer = null;

  function isStandaloneOsWidgetWindow() {
    try {
      return !!(window.__PANTHEON_OS_WIDGET__ || new URLSearchParams(window.location.search || "").get("osWidget"));
    } catch (_) {
      return false;
    }
  }

  function getCurrentTauriWindow() {
    try {
      const tw = window.__TAURI__ && window.__TAURI__.window;
      if (tw && typeof tw.getCurrentWindow === "function") return tw.getCurrentWindow();
    } catch (_) {}
    return null;
  }

  function mountDesktopTitlebar(forceForTest) {
    if ((!isTauriEnv() && !forceForTest) || isStandaloneOsWidgetWindow()) return null;
    const existing = document.getElementById("tauri-titlebar");
    if (existing) return existing;

    document.documentElement.classList.add("has-tauri-titlebar");
    if (document.body) document.body.classList.add("has-tauri-titlebar");

    const hasCustomIcon = !!(typeof state !== "undefined" && state && state.appIcon);
    const iconSrc = hasCustomIcon ? state.appIcon : "assets/logo-900.png";

    const bar = document.createElement("div");
    bar.id = "tauri-titlebar";

    const dragArea = document.createElement("div");
    dragArea.className = "ttb-drag-area";

    const left = document.createElement("div");
    left.className = "ttb-left";

    const ico = document.createElement("img");
    ico.className = "ttb-brand-ico" + (hasCustomIcon ? " is-custom-icon" : "");
    ico.alt = "";
    ico.src = iconSrc;

    const titleSpan = document.createElement("span");
    titleSpan.className = "ttb-title";
    titleSpan.textContent = "Pantheon";

    left.appendChild(ico);
    left.appendChild(titleSpan);

    const spacer = document.createElement("div");
    spacer.className = "ttb-spacer";

    dragArea.appendChild(left);
    dragArea.appendChild(spacer);

    const ctrls = document.createElement("div");
    ctrls.className = "ttb-controls";
    ctrls.innerHTML =
      '<button type="button" class="ttb-btn" id="ttb-min" title="Küçült" aria-label="Küçült">' +
        '<svg viewBox="0 0 12 12" stroke-width="1.25"><line x1="2" y1="6" x2="10" y2="6"/></svg>' +
      '</button>' +
      '<button type="button" class="ttb-btn" id="ttb-max" title="Ekranı Kapla" aria-label="Ekranı Kapla">' +
        '<svg class="ttb-ico-max" viewBox="0 0 12 12" stroke-width="1.2"><rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1"/></svg>' +
        '<svg class="ttb-ico-restore" viewBox="0 0 12 12" stroke-width="1.2"><rect x="2" y="3.8" width="6.2" height="6.2" rx="0.8"/><path d="M4 3.8V2.2h5.8V8H8.2"/></svg>' +
      '</button>' +
      '<button type="button" class="ttb-btn ttb-btn-close" id="ttb-close" title="Tepsiye Küçült" aria-label="Kapat">' +
        '<svg viewBox="0 0 12 12" stroke-width="1.3" stroke-linecap="round"><line x1="2.5" y1="2.5" x2="9.5" y2="9.5"/><line x1="9.5" y1="2.5" x2="2.5" y2="9.5"/></svg>' +
      '</button>';

    bar.appendChild(dragArea);
    bar.appendChild(ctrls);

    if (document.body.firstChild) {
      document.body.insertBefore(bar, document.body.firstChild);
    } else {
      document.body.appendChild(bar);
    }

    const syncMaxState = async () => {
      const w = getCurrentTauriWindow();
      const maxBtn = document.getElementById("ttb-max");
      if (!w || !maxBtn || typeof w.isMaximized !== "function") return;
      try {
        const isMax = await w.isMaximized();
        maxBtn.classList.toggle("is-maximized", !!isMax);
        const lbl = isMax ? "Önceki Boyut" : "Ekranı Kapla";
        maxBtn.title = lbl;
        maxBtn.setAttribute("aria-label", lbl);
      } catch (_) {}
    };

    let lastMaxToggleAt = 0;
    dragArea.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || (e.buttons !== 0 && (e.buttons & 1) === 0)) return;
      if (e.target && e.target.closest && e.target.closest(".ttb-controls, button")) return;
      const w = getCurrentTauriWindow();
      if (!w) return;
      if (e.detail === 2) {
        lastMaxToggleAt = performance.now();
        if (typeof w.toggleMaximize === "function") {
          Promise.resolve(w.toggleMaximize()).then(syncMaxState).catch(() => {});
        }
      } else if (typeof w.startDragging === "function") {
        Promise.resolve(w.startDragging()).catch(() => {});
      }
    });

    dragArea.addEventListener("dblclick", (e) => {
      if ((performance.now() - lastMaxToggleAt) <= 250) return;
      if (e.target && e.target.closest && e.target.closest(".ttb-controls, button")) return;
      const w = getCurrentTauriWindow();
      if (!w || typeof w.toggleMaximize !== "function") return;
      lastMaxToggleAt = performance.now();
      Promise.resolve(w.toggleMaximize()).then(syncMaxState).catch(() => {});
    });

    const minBtn = bar.querySelector("#ttb-min");
    const maxBtn = bar.querySelector("#ttb-max");
    const closeBtn = bar.querySelector("#ttb-close");

    if (minBtn) {
      minBtn.addEventListener("click", () => {
        const w = getCurrentTauriWindow();
        if (w && typeof w.minimize === "function") Promise.resolve(w.minimize()).catch(() => {});
      });
    }
    if (maxBtn) {
      maxBtn.addEventListener("click", async () => {
        const w = getCurrentTauriWindow();
        if (w && typeof w.toggleMaximize === "function") {
          try { await w.toggleMaximize(); } catch (_) {}
        }
        await syncMaxState();
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        const w = getCurrentTauriWindow();
        if (w && typeof w.close === "function") Promise.resolve(w.close()).catch(() => {});
      });
    }

    if (_ttbResizeHandler) {
      window.removeEventListener("resize", _ttbResizeHandler);
    }
    _ttbResizeHandler = () => {
      clearTimeout(_ttbResizeTimer);
      _ttbResizeTimer = setTimeout(syncMaxState, 100);
    };
    window.addEventListener("resize", _ttbResizeHandler, { passive: true });
    syncMaxState();

    return bar;
  }

  function unmountDesktopTitlebar() {
    clearTimeout(_ttbResizeTimer);
    if (_ttbResizeHandler) {
      window.removeEventListener("resize", _ttbResizeHandler);
      _ttbResizeHandler = null;
    }
    const bar = document.getElementById("tauri-titlebar");
    if (bar) bar.remove();
    document.documentElement.classList.remove("has-tauri-titlebar");
    if (document.body) document.body.classList.remove("has-tauri-titlebar");
  }

  window.NH_APP_VERSION = APP_VERSION;
  window.NHNative = {
    version: APP_VERSION,
    getPlatform: getPlatform,
    isTauri: isTauriEnv,
    isCapacitor: isCapacitorEnv,
    isNewerVersion: isNewerVersion,
    getOtaManifestUrl: getOtaManifestUrl,
    setOtaManifestUrl: setOtaManifestUrl,
    checkForUpdates: checkForUpdates,
    checkPcUpdate: checkTauriUpdater,
    showPcUpdateBanner: showPcUpdateBanner,
    openExternalUrl: openExternalUrl,
    notify: sendNativeNotification,
    haptic: triggerHaptic,
    getNotificationPrefs: getNotificationPrefs,
    setNotificationPrefs: setNotificationPrefs,
    isInQuietHours: isInQuietHours,
    syncTrayNotificationSound: syncTrayNotificationSound,
    handleTrayAction: handleTrayAction,
    mountDesktopTitlebar: mountDesktopTitlebar,
    unmountDesktopTitlebar: unmountDesktopTitlebar,
    ensureNotificationPermission: ensureNotificationPermission,
    getNotificationPermissionStatus: getNotificationPermissionStatus,
    triggerAlert: triggerNativeAlert,
    markReminderHandled: markReminderHandled,
    playSoftNotificationChime: playSoftNotificationChime,
    getAutostartEnabled: getAutostartEnabled,
    setAutostartEnabled: setAutostartEnabled,
    getAutostartSilent: getAutostartSilent,
    setAutostartSilent: setAutostartSilent,
    buildUpcomingNotifications: buildUpcomingNotifications,
    syncScheduledNotifications: syncScheduledNotifications,
    scheduleNotificationSync: scheduleNotificationSync,
  };

  function wireAndroidBackButton() {
    try {
      const capApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (!capApp || typeof capApp.addListener !== "function") return;
      let lastBackAt = 0;
      capApp.addListener("backButton", () => {
        // Kilit ekranı aktifken geri tuşu kilidi aşamaz
        if (document.body.classList.contains("invisible-mode")) return;

        // 1. Komut paleti (Ctrl+K) açıksa kapat
        const cmdOpen = document.querySelector(".nh-cmd-palette-backdrop");
        if (cmdOpen) {
          if (typeof closeCommandPalette === "function") closeCommandPalette();
          else cmdOpen.remove();
          return;
        }

        // 2. Özel dialog / ayarlar modalı / takvim ekstra paneli / alarm / açık popover varsa kapat
        const dialogCancel = document.querySelector(".nh-modal-backdrop .nh-cancel");
        if (dialogCancel) { dialogCancel.click(); return; }
        const dialogBack = document.querySelector(".nh-modal-backdrop");
        if (dialogBack) { dialogBack.remove(); return; }
        const setClose = document.querySelector(".global-settings-panel .settings-close");
        if (setClose) { setClose.click(); return; }
        const extraPanel = document.querySelector(".cfp-extra-panel.open");
        if (extraPanel) {
          if (typeof closeExtraPanel === "function") closeExtraPanel();
          else extraPanel.classList.remove("open");
          return;
        }
        const alarmPop = document.getElementById("cal-item-alarm-pop");
        if (alarmPop) { alarmPop.remove(); return; }
        const openPop = document.querySelector(".popover, .ctx-menu, .slash-menu, .slash-cmd-menu, .block-action-menu, .nh-select-menu");
        if (openPop) {
          if (typeof closeAnyPopover === "function") closeAnyPopover();
          document.querySelectorAll(".ctx-menu, .slash-menu, .slash-cmd-menu, .block-action-menu").forEach((m) => m.remove());
          return;
        }

        // 3. Mobil Odak Modu açıksa çık
        const focusBack = document.querySelector(".widget.focus-mode .mob-focus-back-btn");
        if (focusBack) { focusBack.click(); return; }
        const focusedW = document.querySelector(".widget.focus-mode");
        if (focusedW) {
          focusedW.classList.remove("focus-mode");
          document.body.classList.remove("has-focus-widget");
          return;
        }

        // 4. Mobil Ana Ekran'da açık kart varsa kapat
        if (document.body.dataset.mobTab === "home" && window.NHMobile && typeof window.NHMobile.collapseTop === "function") {
          if (window.NHMobile.collapseTop()) return;
        } else {
          const expW = document.querySelector('#canvas-inner .widget.mob-expanded');
          if (expW && document.body.dataset.mobTab === "home") {
            const tb = expW.querySelector(".widget-titlebar");
            if (tb) tb.click();
            return;
          }
        }

        // 5. Ana Ekran veya Takvim sekmesindeyse Bugün sekmesine dön
        const curTab = document.body.dataset.mobTab;
        if (curTab && curTab !== "today") {
          const todayBtn = document.querySelector('.mob-nav-tab[data-mob-tab="today"]');
          if (todayBtn) { todayBtn.click(); return; }
        }

        // 6. Çift basınca güvenli çıkış
        const now = Date.now();
        if (now - lastBackAt < 2000) {
          if (typeof capApp.exitApp === "function") capApp.exitApp();
        } else {
          lastBackAt = now;
          if (typeof showToast === "function") showToast("Çıkmak için tekrar geri basın");
        }
      });
    } catch (_) {}
  }

  if (window.NHStateHooks && typeof window.NHStateHooks.onApply === "function") {
    window.NHStateHooks.onApply((st) => {
      if (!st || typeof st !== "object") return;
      try {
        if (st.notificationSettings && typeof st.notificationSettings === "object") {
          const ns = st.notificationSettings;
          const rTypes = ns.types && typeof ns.types === "object" ? ns.types : null;
          const normalized = {
            sound: ns.sound === true,
            vibrate: ns.vibrate !== false,
            haptics: ns.haptics !== false,
            dndEnabled: ns.dndEnabled === true,
            dndStart: normalizeNotifHHMM(ns.dndStart, "23:00"),
            dndEnd: normalizeNotifHHMM(ns.dndEnd, "08:00"),
            types: {
              reminders: rTypes ? (rTypes.reminders !== false) : true,
              timeblock: rTypes ? (rTypes.timeblock !== false) : true,
              habits: rTypes ? (rTypes.habits !== false) : true,
              countdown: rTypes ? (rTypes.countdown !== false) : true,
            },
          };
          st.notificationSettings = normalized;
          localStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify({
            sound: normalized.sound,
            vibrate: normalized.vibrate,
            haptics: normalized.haptics,
            dndEnabled: normalized.dndEnabled,
            dndStart: normalized.dndStart,
            dndEnd: normalized.dndEnd,
            types: Object.assign({}, normalized.types),
          }));
        } else {
          const curPrefs = getNotificationPrefs();
          st.notificationSettings = Object.assign({}, curPrefs, { types: Object.assign({}, curPrefs.types) });
        }
      } catch (_) {}
      const effectivePrefs = getNotificationPrefs();
      syncTrayNotificationSound(effectivePrefs.sound);
      scheduleNotificationSync();
    });
  }

  window.addEventListener("DOMContentLoaded", () => {
    if (isStandaloneOsWidgetWindow()) return;
    const plat = getPlatform();
    document.documentElement.dataset.nhPlatform = plat;
    if (plat === "android") {
      notifyOtaReady();
      wireAndroidBackButton();
      setTimeout(() => checkAndroidOta(false), 4500);
      setTimeout(() => syncScheduledNotifications(), 3000);
    } else if (plat === "windows") {
      mountDesktopTitlebar(false);
      syncTrayNotificationSound(getNotificationPrefs().sound);
      try {
        if (window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === "function") {
          window.__TAURI__.event.listen("pantheon:tray-action", (ev) => {
            handleTrayAction(ev && ev.payload);
          });
        }
      } catch (_) {}
      setTimeout(() => checkTauriUpdater(false), 5000);
    }
    if (!smartNotifTimer) {
      smartNotifTimer = setInterval(checkSmartNotificationsTick, 30000);
    }
  });
})();
