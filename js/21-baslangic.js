"use strict";
/* 21-baslangic.js — Açılış ekranı, init ve dışa verilenler
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Başlangıç ================= */
  /* ================= Açılış (boot) ekranı ================= */
  function runBootSequence() {
    const screen = document.getElementById("boot-screen");
    if (!screen) return;
    const linesEl = screen.querySelector(".boot-lines");
    if (!linesEl) return;
    const lines = [
      "pantheon-kernel v6.2.0 booting...",
      "mounting indexeddb volume /dev/local0...    [ OK ]",
      "init widget subsystem (pid 1847)...         [ OK ]",
      "loading theme/glow config...                [ OK ]",
      "allocating canvas framebuffer...             [ OK ]",
      "syncing widget registry...                  [ OK ]",
      "system ready.",
    ];
    let i = 0;
    let done = false;
    function addLine() {
      if (done) return;
      if (i >= lines.length) {
        setTimeout(finish, 280);
        return;
      }
      const div = document.createElement("div");
      div.className = "boot-line" + (i === lines.length - 1 ? " boot-final" : "");
      div.textContent = lines[i];
      linesEl.appendChild(div);
      requestAnimationFrame(() => div.classList.add("show"));
      i++;
      setTimeout(addLine, 85);
    }
    function finish() {
      if (done) return;
      done = true;
      screen.classList.add("boot-hide");
      setTimeout(() => screen.remove(), 300);
    }
    screen.addEventListener("click", finish, { once: true });
    const pack = document.documentElement.getAttribute("data-style-pack") || "";
    const isCyberBoot = pack === "cyber-hud" || pack === "neon-terminal";
    if (!isCyberBoot) {
      setTimeout(finish, 460);
      return;
    }
    // Cyberpunk / Terminal: "pantheon" yazısı harf harf yazılırken altta kernel satırları akar
    const wmText = screen.querySelector(".boot-wm-text");
    if (wmText) {
      const fullWord = "pantheon";
      let ci = 0;
      wmText.textContent = "";
      function typeWord() {
        if (done) return;
        ci++;
        wmText.textContent = fullWord.slice(0, ci);
        if (ci < fullWord.length) setTimeout(typeWord, 48);
      }
      typeWord();
    }
    addLine();
  }

  async function init() {
    restoreLookFromLocal();
    runBootSequence();
    let saved = await loadState();
    if (!saved || !Array.isArray(saved.widgets)) {
      try {
        const snapshots = await getAllSnapshots();
        if (snapshots && snapshots.length > 0) {
          snapshots.sort((a, b) => b.at - a.at);
          const latestSnap = snapshots[0];
          const dateStr = formatDateTime(latestSnap.at);
          const bs = document.getElementById("boot-screen");
          if (bs) bs.classList.add("boot-hide");
          const recover = await nhConfirm({
            title: "Yedekten Kurtar",
            message: "Ana kayıt bulunamadı. En son sürümden (" + dateStr + ") geri yüklensin mi?",
            confirmText: "Geri Yükle",
            cancelText: "Yeni Başla"
          });
          if (recover) {
            try {
              const parsed = JSON.parse(latestSnap.data);
              if (parsed && Array.isArray(parsed.widgets)) {
                saved = parsed;
                showToast("Sürümden geri yüklendi!");
                scheduleSave();
              }
            } catch (err) {
              console.warn("Kurtarma verisi parse edilemedi:", err);
            }
          }
        }
      } catch (err) {
        console.warn("Kurtarma kontrolü hatası:", err);
      }
    }
    if (saved && Array.isArray(saved.widgets)) {
      state = saved;
      if (!state.camera) state.camera = { x: 0, y: 0 };
      delete state.camera.zoom;
      if (!state.appBackground) state.appBackground = { color: null, image: null, scale: 100, posX: 50, posY: 50 };
      if (!state.lockBackground) state.lockBackground = { image: null, dim: 45, blur: 0, posX: 50, posY: 50 };
      if (!state.weatherConfig) state.weatherConfig = { city: "", lat: null, lon: null, resolvedName: "" };
      if (!state.favoriteColors) state.favoriteColors = [];
      if (!state.recentColors) state.recentColors = [];
      if (!state.strokes) state.strokes = [];
      if (!state.penSettings) state.penSettings = { color: "#ffffff", width: 3, opacity: 1, mode: "pen", stampIcon: "✕", layerOrder: "above" };
      if (!state.penSettings.stampIcon) state.penSettings.stampIcon = "✕";
      if (!state.penSettings.layerOrder) state.penSettings.layerOrder = "above";
      if (!state.glow) state.glow = { color: "#6366F1", opacity: 0.24 };
      if (state.borderBrightness == null) state.borderBrightness = 0.7;
      if (!state.fontPreset) state.fontPreset = "inter";
      if (state.customFont === undefined) state.customFont = null;
      if (state.accentSecondary === undefined) state.accentSecondary = null;
      if (state.lastBackupReminderDismissed === undefined) state.lastBackupReminderDismissed = null;
      if (state.backupReminderSnoozeUntil === undefined) state.backupReminderSnoozeUntil = null;
      if (!state.backupReminderFreq) state.backupReminderFreq = "off";
      if (state.backupReminderWeekday == null) state.backupReminderWeekday = 6;
      if (state.backupReminderMonthday == null) state.backupReminderMonthday = 1;
      if (!state.customColors) state.customColors = {};
      if (!state.customDesignTokens) state.customDesignTokens = {};
      if (state.activeStylePack === undefined) state.activeStylePack = "linear";
      normalizeStylePackState();
      if (!state.customStylePacks) state.customStylePacks = [];
      if (!state.widgetFolders) state.widgetFolders = [];
      if (!Array.isArray(state.connections)) state.connections = [];
      if (!Array.isArray(state.workspaces) || !state.workspaces.length) {
        state.workspaces = [{ id: "home", name: "ana_ekran" }];
      }
      if (!state.activeWorkspaceId || !state.workspaces.find((ws) => ws.id === state.activeWorkspaceId)) {
        state.activeWorkspaceId = "home";
      }
      if (!state.spotifyAuth) {
        state.spotifyAuth = { clientId: "", accessToken: "", refreshToken: "", expiresAt: 0 };
      }
      if (!state.disconnectedText) state.disconnectedText = "DISCONNECTED";
      if (state.idleHideMinutes == null) state.idleHideMinutes = 2;
      if (!state.lockLayouts || typeof state.lockLayouts !== "object") {
        state.lockLayouts = { apple: "classic", linear: "horizon", cyberpunk: "classic" };
      } else if (!state.lockLayouts.linear || state.lockLayouts.linear === "ambient") {
        state.lockLayouts.linear = "horizon";
      }
      if (!state.lockClockStyle) state.lockClockStyle = "default";
      delete state.theme;
      state.drawingMode = false;
      if (!state.trash) state.trash = [];
      if (state.appBackground.scale == null) state.appBackground.scale = 100;
      if (state.appBackground.posX == null) state.appBackground.posX = 50;
      if (state.appBackground.posY == null) state.appBackground.posY = 50;
      state.widgets.forEach((w) => {
        if (!w.workspaceId) w.workspaceId = "home";
        if (w.emoji && LEGACY_EMOJI_TO_ICON[w.emoji]) w.emoji = LEGACY_EMOJI_TO_ICON[w.emoji];
        if (w.opacity == null) w.opacity = 1;
        if (w.blur == null) w.blur = 0;
        if (w.titlebarOpacity == null) w.titlebarOpacity = 1;
        if (w.titlebarBlur == null) w.titlebarBlur = 0;
        if (w.titlebarColor === undefined) w.titlebarColor = null;
        if (w.bgImageScale == null) w.bgImageScale = 100;
        if (w.bgImagePosX == null) w.bgImagePosX = 50;
        if (w.bgImagePosY == null) w.bgImagePosY = 50;
        if (w.content == null) w.content = "";
        if (!w.type) w.type = "generic";
        if (w.password === undefined) w.password = null;
        if (w.password) w.pwLocked = true;
        else w.pwLocked = false;
        if (w.hidden == null) w.hidden = false;
        if (w.folderId === undefined) w.folderId = null;
        if (!w.imageOverlays) w.imageOverlays = [];
        if (w.type === "calendar") {
          const _nowCal = new Date();
          w.calYear = _nowCal.getFullYear();
          w.calMonth = _nowCal.getMonth();
          if (!w.calNotes) w.calNotes = {};
          if (!w.calExtras) w.calExtras = {};
          if (!w.calNoteCats) w.calNoteCats = {};
          if (!w.calCategories || !w.calCategories.length) w.calCategories = DEFAULT_CAL_CATEGORIES.slice();
          if (!w.calCatHidden) w.calCatHidden = [];
          if (!w.calViewMode) w.calViewMode = "month";
        }
        if (w.type === "timepie" && !w.timeEntries) w.timeEntries = [];
        if (w.clockOffset == null) w.clockOffset = 0;
        if (w.clockLabel == null) w.clockLabel = "";
        if (w.type === "clock" && !Array.isArray(w.clockAlarms)) w.clockAlarms = [];
        if ((w.type === "text" || w.type === "sticky" || w.type === "today") && !Array.isArray(w.noteReminders)) w.noteReminders = [];
        if (w.pinned == null) w.pinned = false;
        if (w.imageSrc === undefined) w.imageSrc = null;
        if (w.type === "money") {
          if (w.moneyBudget == null) w.moneyBudget = 0;
          if (!w.moneyEntries) w.moneyEntries = [];
          if (!w.moneyColorPlus) w.moneyColorPlus = "#4ADE80";
          if (!w.moneyColorMinus) w.moneyColorMinus = "#F87171";
          if (!w.moneyArchive) w.moneyArchive = {};
        }
        if (w.type === "habit") {
          if (!w.habitColor) w.habitColor = "#4ADE80";
          if (!w.habitDone) w.habitDone = {};
        }
        if (w.type === "countdown") {
          if (w.countdownLabel == null) w.countdownLabel = "";
          if (!w.countdownPrecision) w.countdownPrecision = "day";
          if (w.countdownStart === undefined) w.countdownStart = null;
        }
        if (w.type === "today" && !w.todayPeriod) w.todayPeriod = "day";
      });
      if (!state.nextZ) {
        state.nextZ = 10 + state.widgets.reduce((m, w) => Math.max(m, w.z || 0), 0);
      }
    } else {
      const now = new Date();
      state = {
        widgets: [
          makeWidget({
            type: "text", title: "Hoş Geldin", emoji: "star", x: 274, y: 74, w: 320, h: 220,
            blocks: [
              makeBlock("paragraph", { html: "<b>Pantheon — Yeni Nesil Çalışma Alanı</b>" }),
              makeBlock("checkbox", { html: "<b>Ayarlar → Tasarım</b> menüsünden Linear, Cyberpunk ve Apple stil paketlerini ve renklerini dene", checked: false }),
              makeBlock("checkbox", { html: "Widget başlığındaki ikona tıklayarak özel SVG ikon paketinden seçim yap", checked: false }),
              makeBlock("bulleted", { html: "Boş alana sağ tıklayarak hızlıca yeni widget ekle" }),
            ],
          }),
          makeWidget({
            type: "today", title: "Bugün", emoji: "today", x: 614, y: 74, w: 260, h: 220,
            todayPeriod: "day", content: "",
          }),
          makeWidget({
            type: "habit", title: "Günlük Rutin", emoji: "check", x: 274, y: 314, w: 230, h: 220,
            habitColor: "#10B981", habitDone: {},
          }),
          makeWidget({
            type: "clock", title: "Yerel Saat", emoji: "clock", x: 524, y: 314, w: 200, h: 140,
            clockOffset: 0,
          }),
          makeWidget({
            type: "calendar", title: "Takvim", emoji: "calendar", x: 744, y: 314, w: 200, h: 160,
            calYear: now.getFullYear(), calMonth: now.getMonth(), calNotes: {}, calExtras: {},
            calNoteCats: {}, calCategories: DEFAULT_CAL_CATEGORIES.slice(), calCatHidden: [], calViewMode: "month",
          }),
        ],
        nextZ: 20,
        camera: { x: 0, y: 0 },
        appBackground: { color: null, image: null, scale: 100, posX: 50, posY: 50 },
        favoriteColors: [],
        recentColors: [],
        strokes: [],
        penSettings: { color: "#ffffff", width: 3, opacity: 1, mode: "pen", stampIcon: "✕", layerOrder: "above" },
        drawingMode: false,
        trash: [],
        glow: { color: "#6366F1", opacity: 0.24 },
        borderBrightness: 0.7,
        fontPreset: "inter",
        customFont: null,
        accentSecondary: null,
        lastBackupReminderDismissed: null,
        backupReminderSnoozeUntil: null,
        backupReminderFreq: "off",
        backupReminderWeekday: 6,
        backupReminderMonthday: 1,
        customColors: {},
        activeStylePack: "linear",
        linearColorPreset: "indigo",
        cyberVariant: "hud-pro",
        cyberColorPreset: "arasaka",
        appleVariant: "classic",
        customStylePacks: [],
        disconnectedText: "DISCONNECTED",
        idleHideMinutes: 2,
        lockLayouts: { apple: "classic", linear: "horizon", cyberpunk: "classic" },
        lockClockStyle: "default",
        widgetFolders: [],
        connections: [],
        schemaVersion: typeof STATE_SCHEMA_VERSION !== "undefined" ? STATE_SCHEMA_VERSION : 2,
        updatedAt: Date.now(),
        appIcon: null,
        lockBackground: { image: null, dim: 45, blur: 0, posX: 50, posY: 50 },
        weatherConfig: { city: "", lat: null, lon: null, resolvedName: "" },
        soundSettings: { enabled: false, events: {} },
        customDesignTokens: {},
        liquidGlassBlur: 1,
        spotifyAuth: { clientId: "", accessToken: "", refreshToken: "", expiresAt: 0 },
        workspaces: [{ id: "home", name: "ana_ekran" }],
        activeWorkspaceId: "home",
      };
    }
    securityNormalize();
    camera = state.camera;
    delete document.documentElement.dataset.theme;
    clampCamera();
    applyCamera();
    applyAppBackground();
    if (typeof applyAppIcon === "function") applyAppIcon();
    if (typeof applyLockBackground === "function") applyLockBackground();
    if (["linear", "cyberpunk", "apple"].includes(state.activeStylePack)) {
      syncActiveStylePackConfig({ preserveUserPrefs: true });
    } else {
      applyGlow();
      applyBorderBrightness();
      applyFont();
      applyCustomColors();
      applyAccent();
      applyAccentSecondary();
      const _activeStylePack = getStylePackById(state.activeStylePack);
      document.documentElement.dataset.stylePack = (_activeStylePack && _activeStylePack.design && _activeStylePack.design.structural) || "";
      if (_activeStylePack && _activeStylePack.design && _activeStylePack.design.linearTone) {
        document.documentElement.dataset.linearTone = _activeStylePack.design.linearTone;
      } else {
        delete document.documentElement.dataset.linearTone;
      }
      if (typeof applyCustomDesignTokens === "function") applyCustomDesignTokens();
      if (typeof applyActiveSkinCss === "function") applyActiveSkinCss(_activeStylePack);
      if (window.NHLiquidGlass && typeof window.NHLiquidGlass.setBlur === "function") {
        window.NHLiquidGlass.setBlur(state.liquidGlassBlur != null ? state.liquidGlassBlur : 1);
      }
      mirrorLookToLocal();
    }
    applyDisconnectedText();
    if (typeof applyLockAppearance === "function") applyLockAppearance();
    renderAll();
    wireControlPanel();
    wireCamera();
    wireCanvasContextMenu();
    wireCanvasFileDrop();
    wireAllNotesPanel();
    wirePageSwitcher();
    initDrawCanvas();
    wireDrawing();
    if (typeof applyDrawLayerOrder === "function") applyDrawLayerOrder();
    setDrawingMode(state.drawingMode);
    document.getElementById("cp-draw").classList.toggle("active", state.drawingMode);
    redrawStrokes();
    // Açılışta sol üstte en başta (üstte) duran sekmeyi varsayılan ekran olarak aç
    if (typeof getOrderedPageTabs === "function" && typeof switchPage === "function") {
      const defaultStartPage = getOrderedPageTabs()[0] || "home";
      if (defaultStartPage !== "home" || (state.activeWorkspaceId && state.activeWorkspaceId !== "home")) {
        switchPage(defaultStartPage);
      }
    }
    checkBackupReminder();
    setInterval(checkBackupReminder, 60 * 1000);
    cfpLastKnownDayKey = todayCalKey();
    setInterval(checkCalendarDayRollover, 60 * 1000);
    wireIdleDetection();
    wireDisconnectExit();
    initHafizaConnection();
    if (typeof checkSpotifyOAuthRedirectCallback === "function") {
      checkSpotifyOAuthRedirectCallback();
    }
    takeSnapshotIfDue().catch((e) => console.warn(e));
  }

  window.checkNotePassword = checkNotePassword;
  window.widgetToMarkdown = widgetToMarkdown;
  window.generateExportFileName = generateExportFileName;
  window.downloadMarkdownFile = downloadMarkdownFile;
  window.importMarkdownIntoWidget = importMarkdownIntoWidget;
  window.createWidgetFromMarkdown = createWidgetFromMarkdown;
  window.parseMarkdownDocument = parseMarkdownDocument;
  window.showToast = showToast;
  window.openSettingsPanel = openSettingsPanel;
  window.openAddMenu = openAddMenu;
  window.takeSnapshot = takeSnapshot;
  window.getAllSnapshots = getAllSnapshots;
  window.getSnapshotById = getSnapshotById;
  window.deleteSnapshotById = deleteSnapshotById;
  window.pruneSnapshots = pruneSnapshots;
  window.takeSnapshotIfDue = takeSnapshotIfDue;
  window.getState = () => state;
  window.setState = (s) => { state = s; };

  window.addEventListener("DOMContentLoaded", () => {
    try {
      if (window.__PANTHEON_OS_WIDGET__ || new URLSearchParams(window.location.search || "").get("osWidget")) return;
    } catch (_) {}
    init();
  });
