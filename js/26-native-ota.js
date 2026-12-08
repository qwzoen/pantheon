"use strict";
/* js/26-native-ota.js — Windows (Tauri 2) & Android (Capacitor + Capgo Self-Hosted OTA) Köprüsü
   Normal web tarayıcısında sıfır hata ile pasif kalır; native pakette otomatik devreye girer. */

(function () {
  const APP_VERSION = "1.0.1";
  const OTA_URL_KEY = "pantheon_ota_manifest_url_v1";
  const DEFAULT_OTA_MANIFEST_URL = ""; // GitHub Actions veya kullanıcı ayarından doldurulur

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
      } else if (typeof showToast === "function") {
        showToast("v" + remoteVer + " hazır — sonraki açılışta uygulanacak.");
      }
      return { ok: true, updated: true, version: remoteVer };
    } catch (err) {
      if (manual && typeof showToast === "function") {
        showToast("Güncelleme kontrolü başarısız: " + (err && err.message ? err.message : "Ağ hatası"));
      }
      return { ok: false, error: String(err) };
    }
  }

  async function checkTauriUpdater(manual) {
    try {
      const tauri = window.__TAURI__;
      if (!tauri || !tauri.updater || typeof tauri.updater.check !== "function") {
        if (manual && typeof showToast === "function") {
          showToast("Pantheon v" + APP_VERSION + " (Windows).");
        }
        return { ok: false, reason: "no_plugin" };
      }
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

  async function sendNativeNotification(title, body, opts) {
    const t = String(title || "Pantheon");
    const b = String(body || "");
    const cfg = opts && typeof opts === "object" ? opts : {};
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
          notif.sendNotification({ title: t, body: b });
          return true;
        }
      }
    } catch (_) {}
    // 2. Android (Capacitor LocalNotifications) sistem bildirimi
    try {
      const ln = isCapacitorEnv() && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
      if (ln && typeof ln.schedule === "function") {
        let perm = typeof ln.checkPermissions === "function" ? await ln.checkPermissions() : { display: "granted" };
        if (perm && perm.display !== "granted" && typeof ln.requestPermissions === "function") {
          perm = await ln.requestPermissions();
        }
        if (!perm || perm.display === "granted") {
          await ln.schedule({
            notifications: [{
              id: Math.floor(Date.now() % 2147480000),
              title: t,
              body: b,
              schedule: { at: new Date(Date.now() + 150) }
            }]
          });
          return true;
        }
      }
    } catch (_) {}
    // 3. Web Tarayıcı bildirimi (özel simge seçilmediyse sistemin yerel simgesini kullan)
    try {
      if ("Notification" in window) {
        if (Notification.permission === "default") {
          await Notification.requestPermission();
        }
        if (Notification.permission === "granted") {
          const customIcon = cfg.icon || (typeof state !== "undefined" && state && state.appIcon ? state.appIcon : "");
          const payload = customIcon ? { body: b, icon: customIcon } : { body: b };
          new Notification(t, payload);
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  function triggerHaptic(style) {
    try {
      const hap = isCapacitorEnv() && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
      if (hap) {
        if (style === "success" && typeof hap.notification === "function") {
          hap.notification({ type: "SUCCESS" });
          return;
        }
        if (typeof hap.impact === "function") {
          hap.impact({ style: style === "medium" ? "MEDIUM" : "LIGHT" });
          return;
        }
      }
      if (document.body.classList.contains("mobile-ui-active") && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(style === "medium" ? 16 : 8);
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
    const now = new Date();
    const nowMs = now.getTime();
    const horizonMs = nowMs + 24 * 60 * 60 * 1000;
    const todayKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();

    for (const w of state.widgets) {
      if (!w) continue;
      // 1. Saat Alarmları (gerçek alan: w.clockAlarms, eski yedek: w.alarms)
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
            });
          }
        }
      }
      // 2. Not & Yapışkan Not & Takvim Hatırlatıcıları (gerçek alan: w.noteReminders + eski: w.reminderAt)
      if (Array.isArray(w.noteReminders)) {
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
            items.push({
              title: w.title || "Not Hatırlatması",
              body: rem.label || "Hatırlatma zamanı geldi",
              atMs: ts,
            });
          }
        }
      }
      if (w.reminderAt && !w.reminderFired) {
        const ts = typeof w.reminderAt === "number" ? w.reminderAt : new Date(w.reminderAt).getTime();
        if (!isNaN(ts) && ts > nowMs + 5000 && ts <= horizonMs) {
          items.push({
            title: w.title || "Hatırlatıcı",
            body: "Not hatırlatıcısı",
            atMs: ts,
          });
        }
      }
      // 3. 24 Saat Blok Geçişleri (gerçek alan: w.timeEntries, eski test uyumu: w.timeSlices)
      if (w.type === "timepie" && w.notifyBlockSwitch === true) {
        const blocks = resolveTimePieSlicesForNotif(w);
        for (const blk of blocks) {
          const hh = Math.floor(blk.startMin / 60), mm = blk.startMin % 60;
          const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
          if (target.getTime() <= nowMs + 5000) target.setDate(target.getDate() + 1);
          if (target.getTime() <= horizonMs) {
            items.push({
              title: "Yeni Zaman Bloğu",
              body: blk.label + " başladı",
              atMs: target.getTime(),
            });
          }
        }
      }
    }

    // 4. Takvim öğesi içi doğrudan hatırlatıcılar (w.noteReminders dışında kalan varsa)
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
              items.push({
                title: "Takvim Hatırlatması",
                body: it.text || it.rem.label || "Etkinlik zamanı",
                atMs: ts,
              });
            }
          }
        }
      }
    } catch (_) {}

    // 5. Akşam 21:00 Alışkanlık Özeti (opsiyonel: w.notifyEvening)
    const pendingHabits = state.widgets.filter(
      (w) => w && w.type === "habit" && w.notifyEvening === true && !(w.habitDone && w.habitDone[todayKey])
    );
    if (pendingHabits.length > 0) {
      const target21 = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0, 0, 0);
      if (target21.getTime() > nowMs + 5000) {
        items.push({
          title: "Alışkanlık Hatırlatması",
          body: "Bugün " + pendingHabits.length + " alışkanlık kaldı: " + pendingHabits.map((h) => h.title || "Alışkanlık").slice(0, 3).join(", "),
          atMs: target21.getTime(),
        });
      }
    }

    return items.sort((a, b) => a.atMs - b.atMs).slice(0, 32);
  }

  async function syncScheduledNotifications() {
    try {
      const ln = isCapacitorEnv() && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
      if (!ln || typeof ln.schedule !== "function") return 0;
      let perm = typeof ln.checkPermissions === "function" ? await ln.checkPermissions() : { display: "granted" };
      if (perm && perm.display !== "granted") return 0;

      // Eski Pantheon zamanlı bildirimlerini temizle (41000..41040)
      if (typeof ln.cancel === "function") {
        const oldIds = [];
        for (let i = 0; i < 40; i++) oldIds.push({ id: SCHED_BASE_ID + i });
        try { await ln.cancel({ notifications: oldIds }); } catch (_) {}
      }

      const upcoming = buildUpcomingNotifications();
      if (!upcoming.length) return 0;
      const batch = upcoming.map((it, idx) => ({
        id: SCHED_BASE_ID + idx,
        title: it.title,
        body: it.body,
        schedule: { at: new Date(it.atMs) },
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
    const now = new Date();
    const todayKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
    const nowMin = now.getHours() * 60 + now.getMinutes();

    // 24 Saat blok başlangıç kontrolü (tam başlangıç dakikasında 1 kez)
    for (const w of state.widgets) {
      if (!w || w.type !== "timepie" || w.notifyBlockSwitch !== true) continue;
      const blocks = resolveTimePieSlicesForNotif(w);
      for (const blk of blocks) {
        if (blk.startMin === nowMin) {
          const fk = "tp:" + todayKey + ":" + w.id + ":" + blk.startMin;
          if (!lastNotifFiredMap[fk]) {
            lastNotifFiredMap[fk] = true;
            sendNativeNotification("Yeni Zaman Bloğu", blk.label + " başladı");
          }
        }
      }
    }

    // 21:00 Alışkanlık hatırlatması (günde 1 kez)
    if (now.getHours() === 21 && now.getMinutes() === 0) {
      const pending = state.widgets.filter(
        (w) => w && w.type === "habit" && w.notifyEvening === true && !(w.habitDone && w.habitDone[todayKey])
      );
      const fk = "hab21:" + todayKey;
      if (pending.length > 0 && !lastNotifFiredMap[fk]) {
        lastNotifFiredMap[fk] = true;
        sendNativeNotification(
          "Alışkanlık Hatırlatması",
          "Bugün " + pending.length + " alışkanlık kaldı: " + pending.map((h) => h.title || "Alışkanlık").slice(0, 3).join(", ")
        );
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
    openExternalUrl: openExternalUrl,
    notify: sendNativeNotification,
    haptic: triggerHaptic,
    getAutostartEnabled: getAutostartEnabled,
    setAutostartEnabled: setAutostartEnabled,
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

  window.addEventListener("DOMContentLoaded", () => {
    const plat = getPlatform();
    document.documentElement.dataset.nhPlatform = plat;
    if (plat === "android") {
      notifyOtaReady();
      wireAndroidBackButton();
      setTimeout(() => checkAndroidOta(false), 4500);
      setTimeout(() => syncScheduledNotifications(), 3000);
    } else if (plat === "windows") {
      setTimeout(() => checkTauriUpdater(false), 5000);
    }
    if (!smartNotifTimer) {
      smartNotifTimer = setInterval(checkSmartNotificationsTick, 30000);
    }
  });
})();
