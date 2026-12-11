"use strict";
/* 05-state.js — Uygulama state'i ve varsayılanları
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= State Hooks ================= */
  const _nhStateApplyCallbacks = [];
  window.NHStateHooks = {
    onApply(cb) {
      if (typeof cb === "function" && _nhStateApplyCallbacks.indexOf(cb) === -1) {
        _nhStateApplyCallbacks.push(cb);
      }
    },
    runApply(targetState, meta) {
      const st = targetState || state;
      const m = meta || {};
      for (let i = 0; i < _nhStateApplyCallbacks.length; i++) {
        try {
          _nhStateApplyCallbacks[i](st, m);
        } catch (err) {
          console.warn("[NHStateHooks] callback failed:", err);
        }
      }
    },
  };

  /* ================= State ================= */
  function createDefaultState() {
    return {
      schemaVersion: typeof STATE_SCHEMA_VERSION !== "undefined" ? STATE_SCHEMA_VERSION : 2,
      updatedAt: Date.now(),
      widgets: [],
      nextZ: 10,
      camera: { x: 0, y: 0 },
      appBackground: { color: null, image: null, scale: 100, posX: 50, posY: 50 },
      appIcon: null,
      lockBackground: { image: null, dim: 45, blur: 0, posX: 50, posY: 50 },
      weatherConfig: { city: "", lat: null, lon: null, resolvedName: "" },
      soundSettings: typeof defaultSoundSettings === "function"
        ? defaultSoundSettings()
        : { enabled: false, events: {} },
      favoriteColors: [],
      recentColors: [],
      strokes: [],
      penSettings: { color: "#ffffff", width: 3, opacity: 1, mode: "pen", stampIcon: "✕", layerOrder: "above" },
      drawingMode: false,
      trash: [],
      glow: { color: "#6366F1", opacity: 0.22 },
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
      customDesignTokens: {},
      activeStylePack: "linear",
      linearColorPreset: "indigo",
      cyberVariant: "hud-pro",
      cyberColorPreset: "arasaka",
      appleVariant: "classic",
      liquidGlassBlur: 1,
      customStylePacks: [],
      customColorPresets: [],
      disconnectedText: "DISCONNECTED",
      afkEnabled: true,
      idleHideMinutes: 2,
      lockLayouts: { apple: "classic", linear: "horizon", cyberpunk: "classic" },
      lockClockStyle: "default",
      widgetFolders: [],
      connections: [],
      workspaces: [{ id: "home", name: "ana_ekran" }],
      activeWorkspaceId: "home",
      spotifyAuth: {
        clientId: "",
        accessToken: "",
        refreshToken: "",
        expiresAt: 0,
      },
    };
  }

  function normalizeWidgetState(w, opts) {
    if (!w || typeof w !== "object") return w;
    if (!w.workspaceId) w.workspaceId = "home";
    if (w.emoji && typeof LEGACY_EMOJI_TO_ICON !== "undefined" && LEGACY_EMOJI_TO_ICON[w.emoji]) {
      w.emoji = LEGACY_EMOJI_TO_ICON[w.emoji];
    }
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
    w.pwLocked = !!w.password;
    if (w.hidden == null) w.hidden = false;
    if (w.folderId === undefined) w.folderId = null;
    if (!Array.isArray(w.imageOverlays)) w.imageOverlays = [];
    if (w.pinned == null) w.pinned = false;
    if (w.imageSrc === undefined) w.imageSrc = null;
    if (w.clockOffset == null) w.clockOffset = 0;
    if (w.clockLabel == null) w.clockLabel = "";

    if (w.type === "calendar") {
      const nowCal = new Date();
      if ((opts && opts.resetCalendarToToday) || w.calYear == null) w.calYear = nowCal.getFullYear();
      if ((opts && opts.resetCalendarToToday) || w.calMonth == null) w.calMonth = nowCal.getMonth();
      if (!w.calNotes || typeof w.calNotes !== "object") w.calNotes = {};
      if (!w.calExtras || typeof w.calExtras !== "object") w.calExtras = {};
      if (!w.calNoteCats || typeof w.calNoteCats !== "object") w.calNoteCats = {};
      if (!Array.isArray(w.calCategories) || !w.calCategories.length) {
        w.calCategories = typeof DEFAULT_CAL_CATEGORIES !== "undefined" ? DEFAULT_CAL_CATEGORIES.slice() : [];
      }
      if (!Array.isArray(w.calCatHidden)) w.calCatHidden = [];
      if (!w.calViewMode) w.calViewMode = "month";
    }
    if (w.type === "timepie" && !Array.isArray(w.timeEntries)) w.timeEntries = [];
    if (w.type === "clock" && !Array.isArray(w.clockAlarms)) w.clockAlarms = [];
    if ((w.type === "text" || w.type === "sticky" || w.type === "today") && !Array.isArray(w.noteReminders)) {
      w.noteReminders = [];
    }
    if (w.type === "today" && !w.todayPeriod) w.todayPeriod = "day";
    if (w.type === "money") {
      if (w.moneyBudget == null) w.moneyBudget = 0;
      if (!Array.isArray(w.moneyEntries)) w.moneyEntries = [];
      if (!w.moneyColorPlus) w.moneyColorPlus = "#4ADE80";
      if (!w.moneyColorMinus) w.moneyColorMinus = "#F87171";
      if (!w.moneyArchive || typeof w.moneyArchive !== "object") w.moneyArchive = {};
    }
    if (w.type === "habit") {
      if (!w.habitColor) w.habitColor = "#4ADE80";
      if (!w.habitDone || typeof w.habitDone !== "object") w.habitDone = {};
    }
    if (w.type === "countdown") {
      if (w.countdownLabel == null) w.countdownLabel = "";
      if (!w.countdownPrecision) w.countdownPrecision = "day";
      if (w.countdownStart === undefined) w.countdownStart = null;
    }

    const wReg = window.NHWidgets && typeof window.NHWidgets.get === "function" ? window.NHWidgets.get(w.type) : null;
    if (wReg && typeof wReg.normalize === "function") {
      try { wReg.normalize(w); } catch (_) {}
    }
    return w;
  }

  function normalizeState(raw, opts) {
    const def = createDefaultState();
    const s = raw && typeof raw === "object" ? raw : def;
    delete s.theme;
    if (!Array.isArray(s.widgets)) s.widgets = [];
    if (!s.camera || typeof s.camera !== "object") s.camera = Object.assign({}, def.camera);
    delete s.camera.zoom;

    if (!s.appBackground || typeof s.appBackground !== "object") s.appBackground = Object.assign({}, def.appBackground);
    if (s.appBackground.scale == null) s.appBackground.scale = 100;
    if (s.appBackground.posX == null) s.appBackground.posX = 50;
    if (s.appBackground.posY == null) s.appBackground.posY = 50;
    if (s.appIcon === undefined) s.appIcon = null;

    if (!s.lockBackground || typeof s.lockBackground !== "object") s.lockBackground = Object.assign({}, def.lockBackground);
    if (s.lockBackground.dim == null) s.lockBackground.dim = 45;
    if (s.lockBackground.blur == null) s.lockBackground.blur = 0;
    if (s.lockBackground.posX == null) s.lockBackground.posX = 50;
    if (s.lockBackground.posY == null) s.lockBackground.posY = 50;

    if (!s.weatherConfig || typeof s.weatherConfig !== "object") s.weatherConfig = Object.assign({}, def.weatherConfig);
    if (!s.soundSettings || typeof s.soundSettings !== "object") {
      s.soundSettings = typeof defaultSoundSettings === "function"
        ? defaultSoundSettings()
        : { enabled: false, events: {} };
    }
    if (!s.soundSettings.events || typeof s.soundSettings.events !== "object") s.soundSettings.events = {};

    if (!Array.isArray(s.favoriteColors)) s.favoriteColors = [];
    if (!Array.isArray(s.recentColors)) s.recentColors = [];
    if (!Array.isArray(s.strokes)) s.strokes = [];
    if (!s.penSettings || typeof s.penSettings !== "object") s.penSettings = Object.assign({}, def.penSettings);
    if (!s.penSettings.stampIcon) s.penSettings.stampIcon = "✕";
    if (!s.penSettings.layerOrder) s.penSettings.layerOrder = "above";

    s.drawingMode = false;
    if (!Array.isArray(s.trash)) s.trash = [];
    if (!s.glow || typeof s.glow !== "object") s.glow = Object.assign({}, def.glow);
    if (s.borderBrightness == null) s.borderBrightness = def.borderBrightness;
    if (!s.fontPreset) s.fontPreset = def.fontPreset;
    if (s.customFont === undefined) s.customFont = null;
    if (s.accentSecondary === undefined) s.accentSecondary = null;
    if (s.lastBackupReminderDismissed === undefined) s.lastBackupReminderDismissed = null;
    if (s.backupReminderSnoozeUntil === undefined) s.backupReminderSnoozeUntil = null;
    if (!s.backupReminderFreq) s.backupReminderFreq = "off";
    if (s.backupReminderWeekday == null) s.backupReminderWeekday = 6;
    if (s.backupReminderMonthday == null) s.backupReminderMonthday = 1;
    if (!s.customColors || typeof s.customColors !== "object") s.customColors = {};
    if (!s.customDesignTokens || typeof s.customDesignTokens !== "object") s.customDesignTokens = {};
    if (s.activeStylePack === undefined) s.activeStylePack = "linear";
    if (!s.linearColorPreset) s.linearColorPreset = "indigo";
    if (!s.cyberVariant) s.cyberVariant = "hud-pro";
    if (!s.cyberColorPreset) s.cyberColorPreset = "arasaka";
    if (!s.appleVariant) s.appleVariant = "classic";
    if (s.liquidGlassBlur == null) s.liquidGlassBlur = 1;
    if (!Array.isArray(s.customStylePacks)) s.customStylePacks = [];
    if (!Array.isArray(s.customColorPresets)) s.customColorPresets = [];
    if (!s.disconnectedText) s.disconnectedText = "DISCONNECTED";
    if (s.afkEnabled === undefined) s.afkEnabled = true;
    if (s.idleHideMinutes == null) s.idleHideMinutes = 2;

    if (!s.lockLayouts || typeof s.lockLayouts !== "object") {
      s.lockLayouts = { apple: "classic", linear: "horizon", cyberpunk: "classic" };
    } else if (!s.lockLayouts.linear || s.lockLayouts.linear === "ambient") {
      s.lockLayouts.linear = "horizon";
    }
    if (!s.lockClockStyle) s.lockClockStyle = "default";

    if (!Array.isArray(s.widgetFolders)) s.widgetFolders = [];
    if (!Array.isArray(s.connections)) s.connections = [];
    if (!Array.isArray(s.workspaces) || !s.workspaces.length) {
      s.workspaces = [{ id: "home", name: "ana_ekran" }];
    }
    if (!s.activeWorkspaceId || !s.workspaces.find((ws) => ws && ws.id === s.activeWorkspaceId)) {
      s.activeWorkspaceId = (s.workspaces[0] && s.workspaces[0].id) || "home";
    }
    if (!s.spotifyAuth || typeof s.spotifyAuth !== "object") s.spotifyAuth = Object.assign({}, def.spotifyAuth);
    if (s.schemaVersion == null) s.schemaVersion = def.schemaVersion;
    if (s.updatedAt == null) s.updatedAt = Date.now();

    for (let i = 0; i < s.widgets.length; i++) {
      normalizeWidgetState(s.widgets[i], opts);
    }
    if (!s.nextZ || isNaN(s.nextZ)) {
      s.nextZ = 10 + s.widgets.reduce((m, w) => Math.max(m, (w && w.z) || 0), 0);
    }
    return s;
  }

  let state = createDefaultState();
  let camera = state.camera;

  const canvasEl = document.getElementById("canvas");
  const canvasInner = document.getElementById("canvas-inner");

  function makeWidget(overrides) {
    const _ov = overrides && typeof overrides === "object" ? overrides : {};
    const _reg = (window.NHWidgets && typeof window.NHWidgets.get === "function" && _ov.type)
      ? window.NHWidgets.get(_ov.type)
      : null;
    let _regDef = null;
    if (_reg && _reg.defaults) {
      try {
        const rawDef = typeof _reg.defaults === "function" ? _reg.defaults(_ov) : _reg.defaults;
        if (rawDef && typeof rawDef === "object") _regDef = JSON.parse(JSON.stringify(rawDef));
      } catch (_e) {
        _regDef = typeof _reg.defaults === "object" ? Object.assign({}, _reg.defaults) : null;
      }
    }
    const _regSize = (_reg && _reg.defaultSize && typeof _reg.defaultSize === "object")
      ? { w: _reg.defaultSize.w, h: _reg.defaultSize.h }
      : null;
    if (_regDef || _regSize) {
      overrides = Object.assign({}, _regSize || {}, _regDef || {}, _ov);
    }
    return Object.assign(
      {
        id: uid("w"),
        workspaceId: (state && state.activeWorkspaceId) || "home",
        type: "generic",
        content: "",
        x: 80 + Math.random() * 60,
        y: 90 + Math.random() * 60,
        w: 220,
        h: 150,
        title: "Yeni Widget",
        emoji: "note",
        borderColor: null,
        bgColor: null,
        bgImage: null,
        bgImageScale: 100,
        bgImagePosX: 50,
        bgImagePosY: 50,
        opacity: 1,
        blur: 0,
        titlebarColor: null,
        titlebarOpacity: 1,
        titlebarBlur: 0,
        password: null,
        pwLocked: false,
        hidden: false,
        folderId: null,
        imageOverlays: [],
        calYear: null,
        calMonth: null,
        calNotes: null,
        calExtras: null,
        calNoteCats: null,
        calCategories: null,
        calCatHidden: null,
        calViewMode: null,
        timeEntries: null,
        clockOffset: 0,
        clockLabel: "",
        clockAlarms: null,
        moneyBudget: 0,
        moneyEntries: null,
        moneyColorPlus: "#4ADE80",
        moneyColorMinus: "#F87171",
        moneyCurrentMonthKey: null,
        moneyArchive: null,
        habitColor: "#4ADE80",
        habitDone: null,
        countdownLabel: "",
        countdownStart: null,
        countdownTarget: null,
        countdownPrecision: "day",
        todayPeriod: "day",
        imageSrc: null,
        noteReminders: null,
        pinned: false,
        locked: false,
        collapsed: false,
        magnet: false,
        groupId: null,
        updatedAt: Date.now(),
        z: state.nextZ++,
      },
      overrides || {}
    );
  }
