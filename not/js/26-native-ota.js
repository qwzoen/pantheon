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
      const res = await fetch(manifestUrl + sep + "t=" + Date.now(), { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const remoteVer = String(data && data.version || "").trim();
      const zipUrl = String(data && data.url || "").trim();
      if (!remoteVer || !zipUrl) throw new Error("Geçersiz manifest");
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

  async function sendNativeNotification(title, body) {
    const t = String(title || "Pantheon");
    const b = String(body || "");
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
    // 3. Web Tarayıcı bildirimi
    try {
      if ("Notification" in window) {
        if (Notification.permission === "default") {
          await Notification.requestPermission();
        }
        if (Notification.permission === "granted") {
          new Notification(t, { body: b, icon: (typeof state !== "undefined" && state && state.appIcon) || "assets/logo-900.png" });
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
        const cmdOpen = document.querySelector("#cmd-palette-modal.open, #cmd-palette.open");
        if (cmdOpen && typeof closeCommandPalette === "function") {
          closeCommandPalette();
          return;
        }

        // 2. Özel dialog / ayarlar modalı / açık popover varsa kapat
        const dialogCancel = document.querySelector(".nh-modal-overlay .nh-btn:not(.primary), .nh-modal-overlay .nh-modal-close");
        if (dialogCancel) { dialogCancel.click(); return; }
        const setClose = document.querySelector(".global-settings-panel .gsp-close, .global-settings-panel .close-btn");
        if (setClose) { setClose.click(); return; }
        const openPop = document.querySelector(".popover.open, .day-detail-popover");
        if (openPop) {
          if (typeof closeAnyPopover === "function") closeAnyPopover();
          else openPop.remove();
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
        const expW = document.querySelector('#canvas-inner .widget.mob-expanded');
        if (expW && document.body.dataset.mobTab === "home") {
          const tb = expW.querySelector(".widget-titlebar");
          if (tb) tb.click();
          return;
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
    } else if (plat === "windows") {
      setTimeout(() => checkTauriUpdater(false), 5000);
    }
  });
})();
