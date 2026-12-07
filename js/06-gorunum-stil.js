"use strict";
/* 06-gorunum-stil.js — Kamera, arka plan, renkler, stil paketleri
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Kamera (sadece pan) ================= */
  function applyCamera() {
    canvasInner.style.transform = "";
    canvasInner.style.left = (camera.x || 0) + "px";
    canvasInner.style.top = (camera.y || 0) + "px";
    if (typeof redrawStrokes === "function") redrawStrokes();
  }

  // Widget'ların kapladığı alanın biraz dışına çıkabilirsin ama sonsuza kadar
  // sürüklenip kaybolmayasın diye bir sınır koyuyoruz.
  const PAN_MARGIN = 320;
  function getContentBounds() {
    if (state.widgets.length === 0) return { minX: 0, minY: 0, maxX: 800, maxY: 600 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    state.widgets.forEach((w) => {
      minX = Math.min(minX, w.x);
      minY = Math.min(minY, w.y);
      maxX = Math.max(maxX, w.x + w.w);
      maxY = Math.max(maxY, w.y + w.h);
    });
    return { minX, minY, maxX, maxY };
  }
  function clampCamera() {
    const rect = canvasEl.getBoundingClientRect();
    const b = getContentBounds();
    const maxCamX = PAN_MARGIN - b.minX;
    const minCamX = rect.width - PAN_MARGIN - b.maxX;
    const maxCamY = PAN_MARGIN - b.minY;
    const minCamY = rect.height - PAN_MARGIN - b.maxY;
    if (minCamX <= maxCamX) camera.x = Math.min(maxCamX, Math.max(minCamX, camera.x));
    if (minCamY <= maxCamY) camera.y = Math.min(maxCamY, Math.max(minCamY, camera.y));
  }

  function viewportCenterWorld() {
    const rect = canvasEl ? canvasEl.getBoundingClientRect() : { width: 0, height: 0 };
    if (!rect || rect.width < 120 || rect.height < 120) {
      return { x: Math.round(120 - camera.x), y: Math.round(100 - camera.y) };
    }
    return {
      x: rect.width / 2 - camera.x - 110,
      y: rect.height / 2 - camera.y - 75,
    };
  }

  function resetCameraToCenter() {
    camera.x = 0;
    camera.y = 0;
    applyCamera();
    if (typeof redrawStrokes === "function") redrawStrokes();
    if (typeof showToast === "function") showToast("Kamera merkezlendi");
  }

  function wireCamera() {
    // Boş kanvas alanına çift tık: o noktada anında yeni Not widget'ı aç ve içine odaklan
    if (canvasEl) {
      canvasEl.addEventListener("dblclick", (e) => {
        if (document.body.classList.contains("invisible-mode") || document.body.classList.contains("disconnecting") || document.body.classList.contains("mobile-ui-active")) return;
        if (state && state.drawingMode) return;
        if (e.target.closest(".widget") || e.target.closest(".popover") || e.target.closest("#all-notes-panel")) return;
        const pt = worldPointFromClient(e.clientX, e.clientY);
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        const w = makeWidget({
          x: Math.round(pt.x - 125),
          y: Math.round(pt.y - 24),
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
        canvasInner.appendChild(newEl);
        if (typeof bringToFront === "function") bringToFront(w);
        scheduleSave();
        if (typeof renderAllNotesList === "function") renderAllNotesList();
        requestAnimationFrame(() => {
          const ed = newEl.querySelector(".block-editable");
          if (ed) ed.focus();
        });
      });
    }

    // Ctrl+0: Kamerayı merkeze sıfırla
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === "0") {
        if (typeof currentActivePage !== "undefined" && currentActivePage === "calendar") return;
        e.preventDefault();
        resetCameraToCenter();
      }
    });
  }

  // Boş kanvas alanına sağ tık: widget ekleme menüsünü tıklanan noktada açar.
  function wireCanvasContextMenu() {
    canvasEl.addEventListener("contextmenu", (e) => {
      if (document.body.classList.contains("invisible-mode") || document.body.classList.contains("disconnecting") || document.body.classList.contains("mobile-ui-active")) return;
      if (e.target.closest(".widget") || e.target.closest(".popover")) return;
      e.preventDefault();
      openAddMenu(null, { x: e.clientX, y: e.clientY });
    });
  }

  /* ================= Ana ekran arka planı ================= */
  function cssSafeUrl(u) {
    return 'url("' + String(u || "").replace(/"/g, '\\"') + '")';
  }
  function applyAppBackground() {
    const bg = state.appBackground || {};
    if (bg.image) {
      document.body.style.backgroundImage = cssSafeUrl(bg.image);
      document.body.style.backgroundRepeat = "no-repeat";
      const sc = bg.scale != null ? Number(bg.scale) : 100;
      document.body.style.backgroundSize = sc === 100 ? "cover" : (sc + "% auto");
      document.body.style.backgroundPosition = (bg.posX != null ? bg.posX : 50) + "% " + (bg.posY != null ? bg.posY : 50) + "%";
      document.body.style.backgroundColor = bg.color || "";
    } else if (bg.color) {
      document.body.style.backgroundImage = "none";
      document.body.style.backgroundRepeat = "";
      document.body.style.backgroundColor = bg.color;
    } else {
      document.body.style.backgroundImage = "";
      document.body.style.backgroundRepeat = "";
      document.body.style.backgroundColor = "";
      document.body.style.backgroundSize = "";
      document.body.style.backgroundPosition = "";
    }
    if (bg.color) {
      document.documentElement.style.setProperty("--bg-app", bg.color);
    } else if (!(state.customColors && state.customColors["bg-app"])) {
      document.documentElement.style.removeProperty("--bg-app");
    }
  }

  function contrastInkForHex(hex) {
    const rgb = hexToRgbParts(hex);
    if (!rgb) return "#ffffff";
    const toLin = (c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    const lum = 0.2126 * toLin(rgb.r) + 0.7152 * toLin(rgb.g) + 0.0722 * toLin(rgb.b);
    return lum > 0.44 ? "#07050c" : "#ffffff";
  }

  function applyAccent() {
    const val = (state.customColors && state.customColors.accent) || state.accent;
    if (val) {
      document.documentElement.style.setProperty("--accent", val);
      document.documentElement.style.setProperty("--accent-ink", contrastInkForHex(val));
    } else {
      document.documentElement.style.removeProperty("--accent");
      document.documentElement.style.removeProperty("--accent-ink");
    }
  }
  function currentAccent() {
    return (state.customColors && state.customColors.accent) || state.accent || getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#6366F1";
  }

  function applyAccentSecondary() {
    if (state.accentSecondary) {
      document.documentElement.style.setProperty("--accent-2", state.accentSecondary);
    } else {
      document.documentElement.style.removeProperty("--accent-2");
    }
  }
  function currentAccentSecondary() {
    return state.accentSecondary || getComputedStyle(document.documentElement).getPropertyValue("--accent-2").trim() || "#818CF8";
  }

  function currentAppBgColor() {
    const bg = state.appBackground || {};
    return bg.color || (state.customColors && state.customColors["bg-app"]) || getComputedStyle(document.documentElement).getPropertyValue("--bg-app").trim() || "#08050C";
  }

  function currentGlowColor() {
    const glow = state.glow || {};
    return glow.color || getComputedStyle(document.documentElement).getPropertyValue("--glow-color").trim() || "#6366F1";
  }

  function applyGlow() {
    const glow = state.glow || { color: "#B026FF", opacity: 0.35 };
    document.documentElement.style.setProperty("--glow-color", glow.color);
    document.documentElement.style.setProperty("--glow-opacity", glow.opacity);
    document.documentElement.toggleAttribute("data-glow-off", state.glowLayerEnabled === false);
  }

  function applyBorderBrightness() {
    const val = state.borderBrightness != null ? Number(state.borderBrightness) : 0.7;
    const clamped = Math.max(0.05, Math.min(1, isNaN(val) ? 0.7 : val));
    document.documentElement.style.setProperty("--border-brightness", String(clamped));
    document.documentElement.style.setProperty("--border-pct", Math.round(clamped * 100) + "%");
  }

  /* ================= Genel renk özelleştirme (başlıklara bölünmüş) ================= */
  const COLOR_GROUPS = [
    {
      title: "Arka Plan + Ana Vurgu",
      vars: [
        { key: "bg-app", label: "Uygulama Arka Planı", alpha: null },
        { key: "bg-app-2", label: "Arka Plan (2. Ton)", alpha: null },
        { key: "bg-widget", label: "Widget Arka Planı", alpha: 0.6 },
        { key: "bg-titlebar-solid", label: "Başlık Çubuğu", alpha: null },
        { key: "accent", label: "Ana Vurgu Rengi", alpha: null },
      ],
    },
    {
      title: "Metin",
      vars: [
        { key: "text-primary", label: "Ana Metin", alpha: null },
        { key: "text-secondary", label: "İkincil Metin", alpha: null },
      ],
    },
    {
      title: "Kenarlık / Çizgi",
      vars: [
        { key: "border-subtle", label: "İnce Ayırıcılar", alpha: 0.12 },
        { key: "border-widget", label: "Widget Kenarlığı", alpha: 0.22 },
        { key: "grid-dot", label: "Arka Plan Noktaları", alpha: 0.1 },
      ],
    },
    {
      title: "Durum Renkleri",
      vars: [
        { key: "danger", label: "Tehlike / Silme", alpha: null },
        { key: "success", label: "Başarı / Onay", alpha: null },
      ],
    },
  ];

  function hexToRgbParts(hex) {
    const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec((hex || "").trim());
    if (!m) return null;
    return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) };
  }
  let _colorProbeEl = null;
  function colorStrToHex(str) {
    let s = (str || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s;
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    if (s && typeof document !== "undefined" && document.body && !/^rgba?\(\s*\d+/i.test(s)) {
      try {
        if (!_colorProbeEl || !_colorProbeEl.isConnected) {
          _colorProbeEl = document.createElement("span");
          _colorProbeEl.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;";
          document.body.appendChild(_colorProbeEl);
        }
        _colorProbeEl.style.color = "";
        _colorProbeEl.style.color = s;
        const resolved = getComputedStyle(_colorProbeEl).color;
        if (resolved) s = resolved;
      } catch (_) {}
    }
    const m = /rgba?\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)/i.exec(s);
    if (!m) return "#000000";
    const toHex = (n) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, "0");
    return "#" + toHex(m[1]) + toHex(m[2]) + toHex(m[3]);
  }
  function colorVarCurrentHex(key) {
    if (state.customColors && state.customColors[key]) return state.customColors[key];
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--" + key).trim();
    return colorStrToHex(raw);
  }
  function applyCustomColors() {
    const custom = state.customColors || {};
    COLOR_GROUPS.forEach((group) => {
      group.vars.forEach((v) => {
        const val = custom[v.key];
        if (!val) { document.documentElement.style.removeProperty("--" + v.key); return; }
        if (v.alpha != null) {
          const rgb = hexToRgbParts(val);
          if (rgb) document.documentElement.style.setProperty("--" + v.key, "rgba(" + rgb.r + "," + rgb.g + "," + rgb.b + "," + v.alpha + ")");
        } else {
          document.documentElement.style.setProperty("--" + v.key, val);
        }
      });
    });
  }
  function applyDisconnectedText() {
    const el = document.getElementById("disconnected-text");
    if (!el) return;
    const text = state.disconnectedText || "DISCONNECTED";
    el.innerHTML = "";
    text.split("").forEach((ch) => {
      const span = document.createElement("span");
      span.className = "dtxt-ch";
      span.textContent = ch;
      span.dataset.orig = ch;
      el.appendChild(span);
    });
  }
  function resetColorGroup(groupTitle) {
    const group = COLOR_GROUPS.find((g) => g.title === groupTitle);
    if (!group) return;
    group.vars.forEach((v) => { delete state.customColors[v.key]; });
    scheduleSave();
    applyCustomColors();
  }
  function resetAllCustomColors() {
    state.customColors = {};
    scheduleSave();
    applyCustomColors();
  }

  const FONT_PRESETS = {
    mono: '"JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "Courier New", monospace',
    sans: "-apple-system, BlinkMacSystemFont, \"SF Pro Display\", \"Segoe UI\", Roboto, sans-serif",
    serif: "\"Iowan Old Style\", \"Palatino Linotype\", Georgia, \"Times New Roman\", serif",
    inter: "\"Inter\", -apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Segoe UI\", Roboto, sans-serif",
  };
  let customFontLoaded = null;
  let customFontFaceObj = null;
  async function applyFont() {
    if (state.customFont && state.customFont.dataUrl) {
      try {
        if (customFontLoaded !== state.customFont.dataUrl) {
          if (customFontFaceObj) {
            try { document.fonts.delete(customFontFaceObj); } catch (_) {}
            customFontFaceObj = null;
          }
          const face = new FontFace("NotHubCustomFont", cssSafeUrl(state.customFont.dataUrl));
          await face.load();
          document.fonts.add(face);
          customFontFaceObj = face;
          customFontLoaded = state.customFont.dataUrl;
        }
        document.documentElement.style.setProperty("--app-font", '"NotHubCustomFont", ' + FONT_PRESETS.mono);
        return true;
      } catch (err) {
        console.warn("Özel font yüklenemedi", err);
        document.documentElement.style.setProperty("--app-font", FONT_PRESETS[state.fontPreset] || FONT_PRESETS.mono);
        return false;
      }
    }
    document.documentElement.style.setProperty("--app-font", FONT_PRESETS[state.fontPreset] || FONT_PRESETS.mono);
    return true;
  }

  /* ================= Stil Paketleri (altyapı — henüz hiç hazır paket tanımlı değil) =================
     Bir "stil paketi", tasarımın tamamını (renkler, parıltı, font + ileride köşe dili/gölge/doku gibi
     yapısal farkları) tek seferde değiştiren bir demettir. STYLE_PACKS hazır/sabit paketleri tutar
     (şu an boş — henüz içerik eklenmedi). Kullanıcının kaydettiği özel paketler state.customStylePacks
     içinde durur. Bir hazır paket aktifken kullanıcı elle bir tasarım ayarını değiştirirse
     noteManualDesignChange() devreye girip o paketten türetilmiş bir "-özel" paket oluşturur ve aktif
     paketi ona çevirir. Hazır paketler silinemez/değiştirilemez; özel paketler silinebilir. */
  /* ================= Temalar + Stil Paketleri (Her temanın kendi varsayılanı + seçili stilleri) ================= */
  const LINEAR_COLOR_PRESETS = [
    { id: "indigo", label: "İndigo (Varsayılan)", accent: "#6366F1", accent2: "#818CF8", glow: "#6366F1", builtin: true },
    { id: "arctic", label: "Buzul ☀", accent: "#0284C7", accent2: "#0369A1", glow: "#38BDF8", light: true, builtin: true },
  ];

  const CYBER_COLOR_PRESETS = [
    { id: "arasaka", label: "Arasaka (Varsayılan)", accent: "#FF2A54", accent2: "#E2E8F0", glow: "#FF2A54", builtin: true },
    { id: "phantom-velvet", label: "Phantom Velvet", accent: "#A855F7", accent2: "#2DD4BF", glow: "#A855F7", builtin: true },
    { id: "cyan-yellow", label: "Edgerunner", accent: "#00F0FF", accent2: "#FCE803", glow: "#00F0FF", builtin: true },
    { id: "purple-pink", label: "Mox", accent: "#B026FF", accent2: "#FF2E63", glow: "#B026FF", builtin: true },
  ];

  const APPLE_COLOR_PRESETS = [
    { id: "blue", label: "Mavi (Varsayılan)", accent: "#0A84FF", accent2: "#0A84FF", glow: "#0A84FF", builtin: true },
  ];

  const PALETTE_SWATCHES = [
    { accent: "#6366F1", accent2: "#818CF8", label: "İndigo" },
    { accent: "#8B5CF6", accent2: "#A78BFA", label: "Mor" },
    { accent: "#D946EF", accent2: "#F0ABFC", label: "Fuşya" },
    { accent: "#EC4899", accent2: "#F472B6", label: "Pembe" },
    { accent: "#F43F5E", accent2: "#FB7185", label: "Gül" },
    { accent: "#EF4444", accent2: "#F87171", label: "Kırmızı" },
    { accent: "#F97316", accent2: "#FB923C", label: "Turuncu" },
    { accent: "#F59E0B", accent2: "#FBBF24", label: "Kehribar" },
    { accent: "#EAB308", accent2: "#FDE047", label: "Sarı" },
    { accent: "#84CC16", accent2: "#A3E635", label: "Limon" },
    { accent: "#10B981", accent2: "#34D399", label: "Zümrüt" },
    { accent: "#14B8A6", accent2: "#2DD4BF", label: "Turkuaz" },
    { accent: "#06B6D4", accent2: "#22D3EE", label: "Camgöbeği" },
    { accent: "#00F0FF", accent2: "#FCE803", label: "Siber Neon" },
    { accent: "#0EA5E9", accent2: "#38BDF8", label: "Okyanus" },
    { accent: "#3B82F6", accent2: "#60A5FA", label: "Mavi" },
  ];

  function getPresetsForPack(packId) {
    let base = LINEAR_COLOR_PRESETS;
    if (packId === "cyberpunk") base = CYBER_COLOR_PRESETS;
    else if (packId === "apple") base = APPLE_COLOR_PRESETS;
    const custom = (state.customColorPresets || []).filter((p) => p.pack === packId);
    return base.concat(custom);
  }

  function getActiveColorForPack(packId) {
    const presets = getPresetsForPack(packId);
    let activeId = state.linearColorPreset;
    if (packId === "cyberpunk") activeId = state.cyberColorPreset;
    else if (packId === "apple") activeId = state.appleColorPreset || "blue";
    if (activeId === "custom") {
      const customObj = packId === "cyberpunk" ? state.cyberCustomColor : (packId === "apple" ? state.appleCustomColor : state.linearCustomColor);
      if (customObj && customObj.accent) return customObj;
    }
    return presets.find((x) => x.id === activeId) || presets[0];
  }

  const STYLE_PACKS = [
    {
      id: "linear", label: "Linear", builtin: true, deletable: false,
      swatch: "linear-gradient(135deg,#6366F1,#818CF8 55%,#10B981)",
      design: {
        customColors: {}, glow: { color: "#6366F1", opacity: 0.22 }, accentSecondary: "#818CF8",
        fontPreset: "inter", structural: "linear-minimal",
      },
    },
    {
      id: "cyberpunk", label: "Cyberpunk", builtin: true, deletable: false,
      swatch: "linear-gradient(135deg,#FF2A54,#E2E8F0)",
      design: {
        customColors: {}, glow: { color: "#FF2A54", opacity: 0.25 }, accentSecondary: "#E2E8F0",
        fontPreset: "inter", structural: "cyber-hud",
      },
    },
    {
      id: "apple", label: "Apple", builtin: true, deletable: false,
      swatch: "linear-gradient(135deg,#3a3a3c,#0A84FF)",
      design: {
        customColors: {}, glow: { color: "#0A84FF", opacity: 0 }, accentSecondary: null,
        fontPreset: "inter", structural: "apple-classic",
      },
    },
  ];

  function normalizeStylePackState() {
    if (state.activeStylePack === "linear-minimal" || state.activeStylePack === "warm-creative" || !state.activeStylePack) {
      state.activeStylePack = "linear";
    } else if (state.activeStylePack === "cyber-hud") {
      state.activeStylePack = "cyberpunk";
      state.cyberVariant = "hud-pro";
    } else if (state.activeStylePack === "apple-glass") {
      state.activeStylePack = "apple";
      state.appleVariant = "glass";
    } else if (state.activeStylePack === "apple-classic") {
      state.activeStylePack = "apple";
      state.appleVariant = "classic";
    } else if (state.activeStylePack === "arctic-light") {
      state.activeStylePack = "linear";
      state.linearColorPreset = "arctic";
    } else if (state.activeStylePack === "velvet-purple") {
      state.activeStylePack = "linear";
    }
    if (!state.linearColorPreset) state.linearColorPreset = "indigo";
    state.cyberVariant = "hud-pro";
    if (!state.cyberColorPreset) state.cyberColorPreset = "arasaka";
    if (!state.appleVariant) state.appleVariant = "classic";
    if (!state.appleColorPreset) state.appleColorPreset = "blue";
    if (!state.customColorPresets) state.customColorPresets = [];
    if (!state.linearCustomColor) state.linearCustomColor = { accent: "#6366F1", accent2: "#818CF8", glow: "#6366F1" };
    if (!state.cyberCustomColor) state.cyberCustomColor = { accent: "#FF2A54", accent2: "#E2E8F0", glow: "#FF2A54" };
    if (!state.appleCustomColor) state.appleCustomColor = { accent: "#0A84FF", accent2: "#0A84FF", glow: "#0A84FF" };
  }

  function syncActiveStylePackConfig(opts) {
    normalizeStylePackState();
    const o = opts || {};
    const packId = state.activeStylePack;
    const prevOpacity = state.glow && state.glow.opacity != null ? state.glow.opacity : null;
    const stripSurfaceColors = (baseCustom) => {
      const clean = Object.assign({}, baseCustom);
      if (!o.preserveUserPrefs) {
        delete clean["bg-app"];
        delete clean["bg-app-2"];
        delete clean["bg-widget"];
        delete clean["bg-titlebar-solid"];
        delete clean["text-primary"];
        delete clean["text-secondary"];
      }
      return clean;
    };
    if (packId === "linear") {
      const cp = getActiveColorForPack("linear");
      const isArctic = !!(cp && (cp.id === "arctic" || cp.light));
      const cleanCustom = stripSurfaceColors(state.customColors);
      cleanCustom.accent = cp.accent;
      state.customColors = cleanCustom;
      state.accent = cp.accent;
      state.accentSecondary = cp.accent2 || cp.accent;
      state.glow = { color: cp.glow || cp.accent, opacity: isArctic ? 0 : ((o.resetGlow || prevOpacity == null) ? 0.22 : prevOpacity) };
      if (o.resetTypography || !state.fontPreset) state.fontPreset = "inter";
      document.documentElement.dataset.stylePack = "linear-minimal";
      if (isArctic) document.documentElement.dataset.linearTone = "arctic";
      else document.documentElement.removeAttribute("data-linear-tone");
    } else if (packId === "cyberpunk") {
      document.documentElement.removeAttribute("data-linear-tone");
      const cp = getActiveColorForPack("cyberpunk");
      const cleanCustom = stripSurfaceColors(state.customColors);
      cleanCustom.accent = cp.accent;
      state.customColors = cleanCustom;
      state.accent = cp.accent;
      state.accentSecondary = cp.accent2 || cp.accent;
      state.glow = { color: cp.glow || cp.accent, opacity: (o.resetGlow || prevOpacity == null) ? 0.25 : prevOpacity };
      if (o.resetTypography || !state.fontPreset) state.fontPreset = "inter";
      document.documentElement.dataset.stylePack = "cyber-hud";
    } else if (packId === "apple") {
      document.documentElement.removeAttribute("data-linear-tone");
      const cp = getActiveColorForPack("apple");
      const cleanCustom = stripSurfaceColors(state.customColors);
      cleanCustom.accent = cp.accent;
      state.customColors = cleanCustom;
      state.accent = cp.accent;
      state.accentSecondary = cp.accent2 || cp.accent;
      state.glow = { color: cp.glow || cp.accent, opacity: 0 };
      if (o.resetTypography || !state.fontPreset) state.fontPreset = "inter";
      document.documentElement.dataset.stylePack = state.appleVariant === "glass" ? "apple-glass" : "apple-classic";
    }
    applyCustomColors();
    applyAccent();
    applyAccentSecondary();
    applyAppBackground();
    applyGlow();
    applyBorderBrightness();
    applyFont();
    applyCustomDesignTokens();
    if (window.NHLiquidGlass && window.NHLiquidGlass.setBlur) {
      window.NHLiquidGlass.setBlur(state.liquidGlassBlur);
    }
    if (document.documentElement.dataset.stylePack === "apple-glass" && window.NHLiquidGlass && window.NHLiquidGlass.syncAll) {
      window.NHLiquidGlass.syncAll();
    }
    if (typeof applyLockAppearance === "function") applyLockAppearance();
    mirrorLookToLocal();
  }

  const RESERVED_STYLE_PACK_IDS = new Set([
    "linear", "cyberpunk", "apple", "linear-minimal", "warm-creative",
    "cyber-hud", "apple-glass", "apple-classic", "neon-terminal",
  ]);
  function slugifyStylePackName(name) {
    const base = (name || "")
      .toLowerCase()
      .replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ç/g, "c")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    let id = base || "ozel";
    if (RESERVED_STYLE_PACK_IDS.has(id)) id = "custom-" + id;
    let n = 2;
    while (RESERVED_STYLE_PACK_IDS.has(id) || getStylePackById(id)) { id = (base || "ozel") + "-" + n; n++; }
    return id;
  }

  function getStylePackById(id) {
    if (!id) return null;
    return STYLE_PACKS.find((p) => p.id === id) || (state.customStylePacks || []).find((p) => p.id === id) || null;
  }

  function captureCurrentDesignSnapshot() {
    return {
      customColors: JSON.parse(JSON.stringify(state.customColors || {})),
      customDesignTokens: JSON.parse(JSON.stringify(state.customDesignTokens || {})),
      glow: JSON.parse(JSON.stringify(state.glow || { color: "#B026FF", opacity: 0.35 })),
      glowLayerEnabled: state.glowLayerEnabled !== false,
      borderBrightness: state.borderBrightness != null ? state.borderBrightness : 0.7,
      accent: state.accent || (state.customColors && state.customColors.accent) || null,
      accentSecondary: state.accentSecondary || null,
      appBgColor: (state.appBackground && state.appBackground.color) || null,
      liquidGlassBlur: state.liquidGlassBlur != null ? state.liquidGlassBlur : 1,
      fontPreset: state.fontPreset || "mono",
      structural: document.documentElement.dataset.stylePack || null,
      linearTone: document.documentElement.dataset.linearTone || null,
    };
  }

  // Açılış ekranı state yüklenmeden önce çizilir; doğru tema/paketle başlasın diye küçük bir kopya tutulur.
  function mirrorLookToLocal() {
    try {
      localStorage.setItem("nothub-look", JSON.stringify({
        pack: document.documentElement.dataset.stylePack || "",
        layout: document.documentElement.dataset.layoutMode || "freeform",
        lgBlur: state.liquidGlassBlur != null ? state.liquidGlassBlur : 1,
      }));
    } catch (e) { /* yoksay */ }
  }
  const DEFAULT_APP_ICON = "assets/logo-900.png";
  const APP_ICON_CACHE_KEY = "pantheon_app_icon_v1";

  function applyAppIcon(overrideSrc) {
    const src = overrideSrc || (state && state.appIcon) || DEFAULT_APP_ICON;
    const fav = document.getElementById("app-favicon");
    if (fav) {
      fav.href = src;
      fav.type = src.startsWith("data:image/svg") ? "image/svg+xml" : (src.startsWith("data:image/webp") ? "image/webp" : "image/png");
    }
    const appleIco = document.getElementById("app-apple-icon");
    if (appleIco) appleIco.href = src;
    const brandMark = document.getElementById("ll-brand-mark");
    if (brandMark) brandMark.src = src;
    document.querySelectorAll(".app-icon-preview-img, .al-sb-logo, .al-sonoma-avatar img").forEach((img) => { img.src = src; });
    try {
      if (state && state.appIcon) localStorage.setItem(APP_ICON_CACHE_KEY, state.appIcon);
      else if (!overrideSrc) localStorage.removeItem(APP_ICON_CACHE_KEY);
    } catch (_) {}
  }

  function prepareSquareAppIcon(file) {
    return new Promise((resolve, reject) => {
      if (!file) { reject(new Error("Dosya yok")); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Dosya okunamadı"));
      reader.onload = () => {
        const rawUrl = String(reader.result || "");
        if (file.type === "image/svg+xml" && rawUrl.length < 180000) {
          resolve(rawUrl);
          return;
        }
        const img = new Image();
        img.onerror = () => reject(new Error("Görsel yüklenemedi"));
        img.onload = () => {
          const size = 256;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0, 0, size, size);
          const iw = img.naturalWidth || img.width || size;
          const ih = img.naturalHeight || img.height || size;
          const scale = Math.min(size / iw, size / ih);
          const dw = Math.round(iw * scale);
          const dh = Math.round(ih * scale);
          const dx = Math.round((size - dw) / 2);
          const dy = Math.round((size - dh) / 2);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, dx, dy, dw, dh);
          resolve(canvas.toDataURL("image/png"));
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function restoreLookFromLocal() {
    try {
      const cachedIco = localStorage.getItem(APP_ICON_CACHE_KEY);
      if (cachedIco) applyAppIcon(cachedIco);
    } catch (_) {}
    try {
      const raw = localStorage.getItem("nothub-look");
      if (!raw) return;
      const look = JSON.parse(raw);
      if (look.pack) document.documentElement.dataset.stylePack = look.pack;
      if (look.layout) document.documentElement.dataset.layoutMode = look.layout;
      if (look.lgBlur != null && window.NHLiquidGlass && window.NHLiquidGlass.setBlur) {
        window.NHLiquidGlass.setBlur(look.lgBlur);
      }
    } catch (e) { /* yoksay */ }
  }
  function applyStylePackDesign(design) {
    if (!design) return;
    state.customColors = JSON.parse(JSON.stringify(design.customColors || {}));
    state.customDesignTokens = JSON.parse(JSON.stringify(design.customDesignTokens || {}));
    state.glow = JSON.parse(JSON.stringify(design.glow || { color: "#B026FF", opacity: 0.35 }));
    if (design.glowLayerEnabled !== undefined) state.glowLayerEnabled = !!design.glowLayerEnabled;
    if (design.borderBrightness != null) state.borderBrightness = design.borderBrightness;
    state.accent = design.accent || (state.customColors && state.customColors.accent) || null;
    state.accentSecondary = design.accentSecondary || null;
    if (!state.appBackground) state.appBackground = { color: null, image: null, scale: 100, posX: 50, posY: 50 };
    state.appBackground.color = design.appBgColor || null;
    if (design.liquidGlassBlur != null) state.liquidGlassBlur = design.liquidGlassBlur;
    state.fontPreset = design.fontPreset || "mono";
    document.documentElement.dataset.stylePack = design.structural || "";
    if (design.linearTone) document.documentElement.dataset.linearTone = design.linearTone;
    else document.documentElement.removeAttribute("data-linear-tone");
    applyCustomColors();
    applyAccent();
    applyAccentSecondary();
    applyAppBackground();
    applyGlow();
    applyBorderBrightness();
    applyFont();
    applyCustomDesignTokens();
    if (window.NHLiquidGlass && window.NHLiquidGlass.setBlur) {
      window.NHLiquidGlass.setBlur(state.liquidGlassBlur != null ? state.liquidGlassBlur : 1);
    }
    mirrorLookToLocal();
  }

  function applyStylePack(id) {
    const pack = getStylePackById(id);
    if (!pack) return false;
    state.activeStylePack = pack.id;
    if (pack.builtin) {
      state.customDesignTokens = {};
      syncActiveStylePackConfig({ resetTypography: true, resetGlow: true });
    } else {
      applyStylePackDesign(pack.design);
    }
    scheduleSave();
    return true;
  }

  function saveCurrentAsStylePack(name) {
    const label = (name || "").trim() || "Özel Stil";
    const id = slugifyStylePackName(label);
    const entry = { id, label, builtin: false, deletable: true, design: captureCurrentDesignSnapshot() };
    state.customStylePacks.push(entry);
    state.activeStylePack = id;
    scheduleSave();
    return entry;
  }

  function deleteCustomStylePack(id) {
    const idx = (state.customStylePacks || []).findIndex((p) => p.id === id);
    if (idx === -1) return false;
    state.customStylePacks.splice(idx, 1);
    if (state.activeStylePack === id) {
      state.activeStylePack = "linear";
      syncActiveStylePackConfig();
    }
    scheduleSave();
    return true;
  }

  function noteManualDesignChange() {
    // Tasarım ayarlarında yapılan anlık değişiklikler aktif paketi bozmaz;
    // kullanıcı isterse "Mevcut Görünümü Stil Olarak Kaydet" ile özel paket oluşturabilir.
  }

  /* ================= Widget arka plan katmanı ================= */
  function applyWidgetBgLayer(w, bgLayerEl) {
    bgLayerEl.style.opacity = w.opacity != null ? w.opacity : 1;
    bgLayerEl.style.background = w.bgColor || "";
    if (w.bgImage) {
      bgLayerEl.style.backgroundImage = cssSafeUrl(w.bgImage);
      bgLayerEl.style.backgroundSize = (w.bgImageScale || 100) + "% " + (w.bgImageScale || 100) + "%";
      bgLayerEl.style.backgroundPosition = (w.bgImagePosX != null ? w.bgImagePosX : 50) + "% " + (w.bgImagePosY != null ? w.bgImagePosY : 50) + "%";
    } else {
      bgLayerEl.style.backgroundImage = "";
    }
    bgLayerEl.style.backdropFilter = w.blur ? "blur(" + w.blur + "px)" : "";
    bgLayerEl.style.webkitBackdropFilter = w.blur ? "blur(" + w.blur + "px)" : "";
  }

  function applyTitlebarStyle(w, titlebarEl) {
    titlebarEl.style.background = w.titlebarColor || "";
    titlebarEl.style.opacity = w.titlebarOpacity != null ? w.titlebarOpacity : 1;
    titlebarEl.style.backdropFilter = w.titlebarBlur ? "blur(" + w.titlebarBlur + "px)" : "";
    titlebarEl.style.webkitBackdropFilter = w.titlebarBlur ? "blur(" + w.titlebarBlur + "px)" : "";
  }

  /* ================= Gelişmiş Stil Stüdyosu (Dinamik Token Override Motoru) ================= */
  const STUDIO_CONTROLS = [
    { key: "widgetRadius", label: "Kart Köşe Yuvarlaklığı", min: 0, max: 32, step: 1, def: 14, unit: "px", search: "köşe yuvarlaklık radius kart widget" },
    { key: "popoverRadius", label: "Menü & Ayar Köşeleri", min: 0, max: 30, step: 1, def: 14, unit: "px", search: "menü popover ayar pencere köşe radius" },
    { key: "controlRadius", label: "Buton & Giriş Köşeleri", min: 0, max: 24, step: 1, def: 8, unit: "px", search: "buton input giriş kutusu köşe radius" },
    { key: "surfaceBlur", label: "Cam Bulanıklığı (Blur)", min: 0, max: 32, step: 1, def: 12, unit: "px", search: "cam bulanıklık blur glass backdrop" },
    { key: "widgetOpacity", label: "Kart Yüzey Opaklığı", min: 35, max: 100, step: 1, def: 94, unit: "%", search: "opaklık saydamlık şeffaflık kart yüzey" },
    { key: "borderWidth", label: "Kenarlık Kalınlığı", min: 0, max: 3, step: 0.5, def: 1, unit: "px", search: "kenarlık kalınlık border çizgi" },
    { key: "shadowStrength", label: "Gölge Yoğunluğu", min: 0, max: 150, step: 5, def: 100, unit: "%", search: "gölge shadow derinlik düz flat" },
    { key: "gridOpacity", label: "Zemin Noktaları", min: 0, max: 100, step: 5, def: 100, unit: "%", search: "zemin nokta ızgara grid kağıt arka plan" },
    { key: "fontScale", label: "Yazı Boyutu Ölçeği", min: 85, max: 115, step: 1, def: 100, unit: "%", search: "yazı boyutu font ölçek büyüt küçült" },
  ];

  function applyCustomDesignTokens() {
    let styleEl = document.getElementById("nh-custom-style-studio");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "nh-custom-style-studio";
      document.head.appendChild(styleEl);
    }
    const t = (state && state.customDesignTokens) || {};
    const rules = [];
    if (t.widgetRadius != null) {
      const r = Number(t.widgetRadius) + "px";
      rules.push(":root:root:root .widget, :root:root:root .widget-bg-layer, :root:root:root #all-notes-panel { border-radius: " + r + " !important; clip-path: none !important; }");
    }
    if (t.popoverRadius != null) {
      const r = Number(t.popoverRadius) + "px";
      rules.push(":root:root:root .popover, :root:root:root .global-settings-panel, :root:root:root .nh-cmd-palette { border-radius: " + r + " !important; }");
    }
    if (t.controlRadius != null) {
      const r = Number(t.controlRadius) + "px";
      rules.push(":root:root:root .global-settings-panel button:not(.gp-sw):not(.gp-sw-del):not(.settings-close):not(.spc-delete), :root:root:root .global-settings-panel input[type=\"text\"], :root:root:root .global-settings-panel input[type=\"password\"], :root:root:root .global-settings-panel input[type=\"number\"], :root:root:root .global-settings-panel select, :root:root:root .widget button.tp-add-btn, :root:root:root .widget button.money-add-btn, :root:root:root .widget button.habit-mark-btn { border-radius: " + r + " !important; }");
    }
    if (t.surfaceBlur != null) {
      const b = Number(t.surfaceBlur);
      const blurVal = b <= 0 ? "none" : ("blur(" + b + "px) saturate(145%)");
      rules.push(":root:root:root .widget-bg-layer, :root:root:root #all-notes-panel, :root:root:root .popover, :root:root:root #control-panel { backdrop-filter: " + blurVal + " !important; -webkit-backdrop-filter: " + blurVal + " !important; }");
    }
    if (t.widgetOpacity != null) {
      const op = Math.max(0.2, Math.min(1, Number(t.widgetOpacity) / 100));
      rules.push(":root:root:root .widget-bg-layer { opacity: " + op.toFixed(2) + " !important; }");
    }
    if (t.borderWidth != null) {
      const bw = Number(t.borderWidth) + "px";
      rules.push(":root:root:root .widget, :root:root:root #all-notes-panel, :root:root:root .popover { border-width: " + bw + " !important; }");
    }
    if (t.shadowStrength != null) {
      const s = Number(t.shadowStrength);
      if (s <= 0) {
        rules.push(":root:root:root .widget, :root:root:root #all-notes-panel, :root:root:root .popover { box-shadow: none !important; }");
      } else {
        const a1 = Math.min(0.65, 0.28 * (s / 100)).toFixed(3);
        const blur = Math.round(28 * (s / 100));
        const yOff = Math.round(10 * (s / 100));
        rules.push(":root:root:root .widget, :root:root:root #all-notes-panel, :root:root:root .popover { box-shadow: 0 " + yOff + "px " + blur + "px rgba(0,0,0," + a1 + ") !important; }");
      }
    }
    if (t.gridOpacity != null) {
      const go = Math.max(0, Math.min(1, Number(t.gridOpacity) / 100));
      rules.push(":root:root:root .grid-floor { opacity: " + go.toFixed(2) + " !important; }");
    }
    if (t.fontScale != null) {
      const fs = Number(t.fontScale);
      rules.push(":root:root:root .widget-body, :root:root:root #all-notes-panel, :root:root:root .cfp-page { font-size: " + fs + "% !important; }");
    }
    styleEl.textContent = rules.join("\n");
  }

  function countActiveStudioOverrides() {
    const t = (state && state.customDesignTokens) || {};
    const c = (state && state.customColors) || {};
    let n = Object.keys(t).filter((k) => t[k] != null).length;
    const detailedColorKeys = ["bg-app", "bg-app-2", "bg-widget", "bg-titlebar-solid", "text-primary", "text-secondary", "border-subtle", "border-widget", "grid-dot", "danger", "success"];
    detailedColorKeys.forEach((k) => { if (c[k]) n++; });
    return n;
  }

  /* ================= Merkezi Tema & Token API (NHTheme — Faz 2 Stil Oluşturucu Temeli) ================= */
  window.NHTheme = {
    STUDIO_CONTROLS: STUDIO_CONTROLS,
    TOKEN_SCHEMA: [
      { key: "--bg-app", label: "Uygulama Zemini", kind: "color" },
      { key: "--bg-widget", label: "Kart / Widget Zemini", kind: "color" },
      { key: "--bg-titlebar-solid", label: "Başlık Çubuğu", kind: "color" },
      { key: "--border-widget", label: "Kenarlık Rengi", kind: "color" },
      { key: "--text-primary", label: "Ana Metin", kind: "color" },
      { key: "--text-secondary", label: "İkincil Metin", kind: "color" },
      { key: "--accent", label: "Ana Vurgu Rengi", kind: "color" },
      { key: "--accent-2", label: "İkincil Vurgu", kind: "color" },
      { key: "--nh-radius-widget", label: "Kart Köşe Yuvarlaklığı", kind: "range", min: 0, max: 32, unit: "px" },
      { key: "--nh-radius-btn", label: "Buton Köşe Yuvarlaklığı", kind: "range", min: 0, max: 24, unit: "px" },
      { key: "--nh-radius-input", label: "Giriş Alanı Yuvarlaklığı", kind: "range", min: 0, max: 24, unit: "px" },
      { key: "--nh-blur-surface", label: "Cam Bulanıklığı", kind: "range", min: 0, max: 32, unit: "px" },
      { key: "--nh-border-width", label: "Kenarlık Kalınlığı", kind: "range", min: 0, max: 3, unit: "px" },
    ],
    setToken(cssVar, value) {
      if (!cssVar || !cssVar.startsWith("--")) return;
      if (value == null || value === "") {
        document.documentElement.style.removeProperty(cssVar);
      } else {
        document.documentElement.style.setProperty(cssVar, String(value));
      }
    },
    setStudioToken(key, value) {
      if (!state.customDesignTokens || typeof state.customDesignTokens !== "object") state.customDesignTokens = {};
      if (value == null || value === "") delete state.customDesignTokens[key];
      else state.customDesignTokens[key] = Number(value);
      applyCustomDesignTokens();
    },
    resetStudio() {
      state.customDesignTokens = {};
      if (state.customColors) {
        ["bg-app", "bg-app-2", "bg-widget", "bg-titlebar-solid", "text-primary", "text-secondary", "border-subtle", "border-widget", "grid-dot", "danger", "success"].forEach((k) => delete state.customColors[k]);
      }
      if (state.appBackground) state.appBackground.color = null;
      applyCustomColors();
      applyAppBackground();
      applyCustomDesignTokens();
    },
    resetTokens() {
      this.TOKEN_SCHEMA.forEach((t) => document.documentElement.style.removeProperty(t.key));
    },
  };
