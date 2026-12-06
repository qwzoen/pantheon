"use strict";
/* 17-yedek-aktarim.js — Yedek hatırlatıcısı, dışa/içe aktarma
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Yedekleme hatırlatıcısı ================= */
  const BACKUP_SNOOZE_MS = 60 * 60 * 1000; // 1 saat
  function todayKeyStr() {
    const d = new Date();
    return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();
  }
  function backupReminderMarkDone() {
    state.lastBackupReminderDismissed = todayKeyStr();
    state.backupReminderSnoozeUntil = null;
    scheduleSave();
    const el = document.getElementById("backup-reminder");
    if (el) el.remove();
  }
  function backupReminderSnooze() {
    state.backupReminderSnoozeUntil = Date.now() + BACKUP_SNOOZE_MS;
    scheduleSave();
    const el = document.getElementById("backup-reminder");
    if (el) el.remove();
  }
  function showBackupReminder() {
    if (document.getElementById("backup-reminder")) return;
    const el = document.createElement("div");
    el.className = "backup-reminder";
    el.id = "backup-reminder";
    el.innerHTML =
      '<span class="br-icon">' + ICON.save + '</span>' +
      '<span class="br-text"><span class="br-prompt">&gt;</span> yedek almayı unutma</span>' +
      '<button class="backup-reminder-btn" id="backup-reminder-btn">[ yedek al ]</button>' +
      '<button class="backup-reminder-close" id="backup-reminder-close">' + ICON.close + '</button>';
    document.body.appendChild(el);
    document.getElementById("backup-reminder-btn").addEventListener("click", async () => {
      const ok = await exportData();
      if (ok) backupReminderMarkDone();
    });
    document.getElementById("backup-reminder-close").addEventListener("click", () => {
      backupReminderSnooze();
    });
  }
  function checkBackupReminder() {
    const freq = state.backupReminderFreq || "off";
    if (freq === "off") return;
    const now = new Date();
    let dueToday = false;
    if (freq === "daily") {
      dueToday = true;
    } else if (freq === "weekly") {
      const weekday = state.backupReminderWeekday != null ? state.backupReminderWeekday : 6;
      dueToday = now.getDay() === weekday;
    } else if (freq === "monthly") {
      const monthday = state.backupReminderMonthday || 1;
      dueToday = now.getDate() === monthday;
    }
    if (!dueToday) return;
    if (state.lastBackupReminderDismissed === todayKeyStr()) return; // bugün zaten yedeklendi
    if (state.backupReminderSnoozeUntil && Date.now() < state.backupReminderSnoozeUntil) return; // 1 saatlik erteleme sürüyor
    showBackupReminder();
  }

  /* ================= Dışa / İçe Aktarma ================= */
  function xorCipher(str, key) {
    let out = "";
    for (let i = 0; i < str.length; i++) {
      out += String.fromCharCode(str.charCodeAt(i) ^ key.charCodeAt(i % key.length));
    }
    return out;
  }
  function sanitizeForUtf8(str) {
    // Tek başına kalmış UTF-16 surrogate karakterlerini temizle (encodeURIComponent URIError önler)
    return String(str || "").replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD");
  }
  function encryptBackupString(json, password) {
    const utf8Data = unescape(encodeURIComponent(sanitizeForUtf8(json)));
    const utf8Key = unescape(encodeURIComponent(sanitizeForUtf8(password)));
    return "NH2:" + btoa(xorCipher(utf8Data, utf8Key));
  }
  function decryptBackupString(raw, password) {
    if (raw.startsWith("NH2:")) {
      const bin = atob(raw.slice(4));
      const utf8Key = unescape(encodeURIComponent(sanitizeForUtf8(password)));
      return decodeURIComponent(escape(xorCipher(bin, utf8Key)));
    }
    // Eski yedek formatıyla geriye dönük uyumluluk
    return decodeURIComponent(escape(xorCipher(atob(raw), password)));
  }

  async function ensureStateBlobsHydratedForExport() {
    if (typeof collectBlobRefs === "function" && typeof hydrateBlobsInState === "function") {
      const refs = collectBlobRefs(state);
      if (refs.size > 0) await hydrateBlobsInState(state);
    }
    return state;
  }

  async function exportData() {
    const password = await nhPrompt({
      title: "Yedek Şifresi",
      message: "Yedek dosyasını korumak için bir şifre belirle:",
      password: true,
      confirmText: "Devam"
    });
    if (!password) return false;
    const confirmPassword = await nhPrompt({
      title: "Şifreyi Onayla",
      message: "Şifreyi tekrar gir:",
      password: true,
      confirmText: "Yedekle"
    });
    if (!confirmPassword) return false;
    if (password !== confirmPassword) {
      showToast("Şifreler eşleşmiyor");
      return false;
    }
    try {
      await ensureStateBlobsHydratedForExport();
      const json = typeof serializeCleanState === "function" ? serializeCleanState(state) : JSON.stringify(state);
      const encoded = encryptBackupString(json, password);
      const blob = new Blob([encoded], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "pantheon-yedek.txt";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast("Şifreli yedek indirildi: pantheon-yedek.txt");
      return true;
    } catch (err) {
      console.error("exportData hatası:", err);
      showToast("Yedek oluşturulurken hata oluştu.");
      return false;
    }
  }
  async function applyImportedStateObject(parsed) {
    if (!parsed || !parsed.widgets) throw new Error("geçersiz");
    if (typeof hydrateBlobsInState === "function" && typeof collectBlobRefs === "function" && collectBlobRefs(parsed).size > 0) {
      await hydrateBlobsInState(parsed);
    }
    state = parsed;
    delete state.theme;
    delete document.documentElement.dataset.theme;
    if (!state.camera || typeof state.camera !== "object") state.camera = { x: 0, y: 0 };
    delete state.camera.zoom;
    camera = state.camera;
    if (!state.appBackground) state.appBackground = { color: null, image: null, scale: 100, posX: 50, posY: 50 };
    if (!state.lockBackground) state.lockBackground = { image: null, dim: 0.45, blur: 6, posX: 50, posY: 50 };
    if (!state.weatherConfig) state.weatherConfig = { enabled: false, city: "", lat: null, lon: null };
    if (!state.soundSettings) state.soundSettings = { enabled: true, events: {} };
    if (!state.customDesignTokens) state.customDesignTokens = {};
    if (state.liquidGlassBlur == null) state.liquidGlassBlur = 1;
    if (state.appIcon === undefined) state.appIcon = null;
    if (!state.penSettings) state.penSettings = { color: "#ffffff", width: 3, opacity: 1, mode: "pen", stampIcon: "✕", layerOrder: "above" };
    if (!state.glow) state.glow = { color: "#6366F1", opacity: 0.24 };
    if (state.borderBrightness == null) state.borderBrightness = 0.7;
    if (!state.fontPreset) state.fontPreset = "inter";
    if (!state.disconnectedText) state.disconnectedText = "DISCONNECTED";
    if (!state.customColors) state.customColors = {};
    if (!state.favoriteColors) state.favoriteColors = [];
    if (!state.recentColors) state.recentColors = [];
    if (!state.trash) state.trash = [];
    if (!state.strokes) state.strokes = [];
    if (!Array.isArray(state.connections)) state.connections = [];
    if (!state.customStylePacks) state.customStylePacks = [];
    if (state.activeStylePack === undefined) state.activeStylePack = "linear";
    normalizeStylePackState();
    if (!state.widgetFolders) state.widgetFolders = [];
    if (!Array.isArray(state.workspaces) || !state.workspaces.length) {
      state.workspaces = [{ id: "home", name: "ana_ekran" }];
    }
    if (!state.activeWorkspaceId || !state.workspaces.find((ws) => ws.id === state.activeWorkspaceId)) {
      state.activeWorkspaceId = "home";
    }
    if (!state.backupReminderFreq) state.backupReminderFreq = "off";
    if (state.backupReminderWeekday == null) state.backupReminderWeekday = 6;
    if (state.backupReminderMonthday == null) state.backupReminderMonthday = 1;
    if (state.idleHideMinutes == null) state.idleHideMinutes = 2;
    state.drawingMode = false;
    securityNormalize();
    (state.widgets || []).forEach((w) => {
      if (!w.workspaceId) w.workspaceId = "home";
      if (w.folderId === undefined) w.folderId = null;
      if (!w.imageOverlays) w.imageOverlays = [];
      if (w.password) w.pwLocked = true;
      else w.pwLocked = false;
      if (w.emoji && LEGACY_EMOJI_TO_ICON[w.emoji]) w.emoji = LEGACY_EMOJI_TO_ICON[w.emoji];
    });
    if (!state.nextZ || isNaN(state.nextZ)) {
      state.nextZ = 10 + (state.widgets || []).reduce((m, w) => Math.max(m, w.z || 0), 0);
    }
    if (typeof undoStack !== "undefined") undoStack = [];
    if (typeof redoStack !== "undefined") redoStack = [];
    if (typeof activeWidgetId !== "undefined") activeWidgetId = null;
    if (typeof activeCalendarWidgetId !== "undefined") activeCalendarWidgetId = null;
    if (typeof closeAnyPopover === "function") closeAnyPopover();
    if (typeof closeNoteFindBar === "function") closeNoteFindBar(false);
    if (typeof hideFloatingFormatBar === "function") hideFloatingFormatBar();
    if (typeof stopActiveAlarmNotification === "function") stopActiveAlarmNotification();
    if (typeof setDrawingMode === "function") setDrawingMode(false);
    if (typeof setDetectiveMode === "function") setDetectiveMode(false);
    document.body.classList.remove("has-focus-widget");
    if (["linear", "cyberpunk", "apple"].includes(state.activeStylePack)) {
      syncActiveStylePackConfig({ preserveUserPrefs: true });
    } else {
      applyGlow();
      applyBorderBrightness();
      applyFont();
      applyCustomColors();
      applyAccent();
      applyAccentSecondary();
      const _sp = typeof getStylePackById === "function" ? getStylePackById(state.activeStylePack) : null;
      document.documentElement.dataset.stylePack = (_sp && _sp.design && _sp.design.structural) || "";
      if (_sp && _sp.design && _sp.design.linearTone) document.documentElement.dataset.linearTone = _sp.design.linearTone;
      else delete document.documentElement.dataset.linearTone;
      if (typeof applyCustomDesignTokens === "function") applyCustomDesignTokens();
      if (window.NHLiquidGlass && typeof window.NHLiquidGlass.setBlur === "function") {
        window.NHLiquidGlass.setBlur(state.liquidGlassBlur != null ? state.liquidGlassBlur : 1);
      }
      mirrorLookToLocal();
    }
    if (typeof applyAppIcon === "function") applyAppIcon();
    if (typeof applyDisconnectedText === "function") applyDisconnectedText();
    if (typeof clampCamera === "function") clampCamera();
    applyCamera();
    applyAppBackground();
    if (typeof applyLockBackground === "function") applyLockBackground();
    if (typeof applyDrawLayerOrder === "function") applyDrawLayerOrder();
    try { localStorage.removeItem("nh_weather_cache_v1"); } catch (e) {}
    if (window.NHWeather && typeof window.NHWeather.updateLockUI === "function") window.NHWeather.updateLockUI(true);
    if (typeof renderPageSwitcher === "function") renderPageSwitcher();
    renderAll();
    redrawStrokes();
    renderAllNotesList();
    if (typeof refreshCalendarIfOpen === "function") refreshCalendarIfOpen();
    if (typeof renderCfpTodayNotes === "function") renderCfpTodayNotes();
    if (typeof renderDiscChatHistory === "function") renderDiscChatHistory();
    if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
    if (typeof resetIdleTimer === "function") resetIdleTimer();
    if (typeof persistState === "function") await persistState({ gcBlobs: true });
    else scheduleSave();
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      const raw = (reader.result || "").trim();
      if (raw.indexOf("[NOT_HUB_STATE_JSON_START]") !== -1 || raw[0] === "{") {
        try {
          const parsed = parseHafizaTxtContent(raw);
          const ok = await nhConfirm({
            title: "Yedekten Geri Yükle",
            message: "Mevcut tüm çalışma alanı bu yedekle değiştirilecek. Mevcut hâlin önce otomatik sürüm olarak saklanacak. Devam edilsin mi?",
            confirmText: "Yükle",
            danger: true,
          });
          if (!ok) return;
          await takeSnapshot("içe aktarma öncesi");
          await applyImportedStateObject(parsed);
          showToast("hafiza.txt başarıyla yüklendi!");
          return;
        } catch (err) {
          showToast("Dosya okunamadı veya bozuk.");
          return;
        }
      }
      const password = await nhPrompt({
        title: "Şifreli Yedek",
        message: "Şifreli yedek dosyasının şifresini gir:",
        password: true,
        confirmText: "Aç"
      });
      if (!password) return;
      try {
        const decoded = decryptBackupString(raw, password);
        const parsed = JSON.parse(decoded);
        const ok = await nhConfirm({
          title: "Şifreli Yedeği Yükle",
          message: "Şifre doğrulandı. Mevcut çalışma alanı bu yedekle değiştirilsin mi? Mevcut hâlin sürüm olarak saklanacak.",
          confirmText: "Yükle",
          danger: true,
        });
        if (!ok) return;
        await takeSnapshot("içe aktarma öncesi");
        await applyImportedStateObject(parsed);
        showToast("İçe aktarma başarılı!");
      } catch (err) {
        showToast("Şifre yanlış ya da dosya bozuk.");
      }
    };
    reader.readAsText(file);
  }

  async function downloadHafizaTxt() {
    await ensureStateBlobsHydratedForExport();
    const content = buildHafizaTxtContent(state);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "hafiza.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast("hafiza.txt indirildi.");
  }

  async function connectHafizaFile() {
    if (!window.showSaveFilePicker) {
      downloadHafizaTxt();
      return;
    }
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: "hafiza.txt",
        types: [{ description: "Not Hub Hafıza Belgesi (.txt)", accept: { "text/plain": [".txt"] } }],
      });
      hafizaFileHandle = handle;
      hafizaPermissionState = "connected";
      await saveHafizaHandleToDB(handle);
      await writeStateToHafizaFile();
      updateHafizaReconnectPill();
      showToast("hafiza.txt canlı kayda bağlandı.");
    } catch (err) {
      if (err && err.name !== "AbortError") {
        console.warn("hafiza.txt bağlama hatası:", err);
        showToast("hafiza.txt bağlanamadı.");
      }
    }
  }

  async function loadFromHafizaFile() {
    try {
      let file = null;
      let pickedHandle = null;
      if (hafizaFileHandle && hafizaPermissionState === "connected") {
        file = await hafizaFileHandle.getFile();
      } else if (window.showOpenFilePicker) {
        const [handle] = await window.showOpenFilePicker({
          types: [{ description: "Not Hub Hafıza Belgesi (.txt)", accept: { "text/plain": [".txt"] } }],
          multiple: false,
        });
        if (!handle) return;
        pickedHandle = handle;
        file = await handle.getFile();
      } else {
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = ".txt";
        inp.onchange = (e) => {
          if (e.target.files && e.target.files[0]) importData(e.target.files[0]);
        };
        inp.click();
        return;
      }
      const txt = await file.text();
      if (!txt || !txt.trim()) {
        const okEmpty = await nhConfirm({
          title: "Boş Dosya",
          message: "Seçilen dosya boş. Mevcut çalışma alanın bu dosyaya yazılarak canlı kayda bağlansın mı?",
          confirmText: "Bağla ve Yaz",
        });
        if (!okEmpty) return;
        if (pickedHandle) {
          const perm = await pickedHandle.requestPermission({ mode: "readwrite" });
          hafizaFileHandle = pickedHandle;
          hafizaPermissionState = perm === "granted" ? "connected" : "prompt";
          await saveHafizaHandleToDB(pickedHandle);
          updateHafizaReconnectPill();
        }
        await writeStateToHafizaFile();
        showToast("Boş hafiza.txt dosyası mevcut durumla güncellendi.");
        return;
      }
      const parsed = parseHafizaTxtContent(txt);
      if (!parsed || !Array.isArray(parsed.widgets)) {
        throw new Error("Geçerli bir Not Hub hafiza.txt dosyası değil");
      }
      const ok = await nhConfirm({
        title: "hafiza.txt'den Yükle",
        message: "Mevcut çalışma alanı hafiza.txt içeriğiyle değiştirilsin mi? Mevcut hâlin önce sürüm olarak saklanacak.",
        confirmText: "Yükle",
        danger: true,
      });
      if (!ok) return;
      if (pickedHandle) {
        const perm = await pickedHandle.requestPermission({ mode: "readwrite" });
        hafizaFileHandle = pickedHandle;
        hafizaPermissionState = perm === "granted" ? "connected" : "prompt";
        await saveHafizaHandleToDB(pickedHandle);
        updateHafizaReconnectPill();
      }
      await takeSnapshot("içe aktarma öncesi");
      applyImportedStateObject(parsed);
      showToast("hafiza.txt başarıyla yüklendi!");
    } catch (err) {
      if (err && err.name !== "AbortError") {
        showToast("hafiza.txt okunamadı: " + (err.message || err));
      }
    }
  }

  async function disconnectHafizaFile() {
    hafizaFileHandle = null;
    hafizaPermissionState = "disconnected";
    await saveHafizaHandleToDB(null);
    updateHafizaReconnectPill();
    showToast("hafiza.txt bağlantısı kesildi.");
  }

  function updateHafizaReconnectPill() {
    let pill = document.getElementById("hafiza-reconnect-pill");
    if (hafizaFileHandle && hafizaPermissionState === "prompt") {
      if (!pill) {
        pill = document.createElement("button");
        pill.id = "hafiza-reconnect-pill";
        pill.className = "hafiza-reconnect-pill";
        pill.innerHTML =
          '<span class="hafiza-status-dot prompt"></span>' +
          '<span><b>' + escapeHtml(hafizaFileHandle.name || "hafiza.txt") + '</b> canlı kaydını sürdürmek için tıkla</span>';
        pill.addEventListener("click", async () => {
          try {
            const perm = await hafizaFileHandle.requestPermission({ mode: "readwrite" });
            if (perm === "granted") {
              hafizaPermissionState = "connected";
              updateHafizaReconnectPill();
              await writeStateToHafizaFile();
            }
          } catch (e) { /* yoksay */ }
        });
        document.body.appendChild(pill);
      }
    } else if (pill) {
      pill.remove();
    }
  }

  async function initHafizaConnection() {
    const savedHandle = await loadHafizaHandleFromDB();
    if (!savedHandle || typeof savedHandle.queryPermission !== "function") return;
    hafizaFileHandle = savedHandle;
    try {
      const perm = await savedHandle.queryPermission({ mode: "readwrite" });
      if (perm === "granted") {
        hafizaPermissionState = "connected";
        await writeStateToHafizaFile();
      } else {
        hafizaPermissionState = "prompt";
      }
      updateHafizaReconnectPill();
    } catch (e) {
      hafizaPermissionState = "disconnected";
    }
  }
