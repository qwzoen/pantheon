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

  let _resolveNhStateReady = null;
  window.__nhStateReady = new Promise((resolve) => { _resolveNhStateReady = resolve; });

  async function init() {
    try {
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
      state = normalizeState(saved, { resetCalendarToToday: true });
    } else {
      const now = new Date();
      const starterWidgets = [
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
      ];
      state = Object.assign(createDefaultState(), {
        widgets: starterWidgets,
        nextZ: 20,
      });
      state = normalizeState(state, { resetCalendarToToday: true });
    }
    if (typeof normalizeStylePackState === "function") normalizeStylePackState();
    securityNormalize();
    camera = state.camera;
    delete document.documentElement.dataset.theme;
    clampCamera();
    applyCamera();
    applyAppBackground();
    if (typeof applyAppIcon === "function") applyAppIcon();
    if (typeof applyLockBackground === "function") applyLockBackground();
    if (typeof applyCurrentStyleState === "function") applyCurrentStyleState();
    if (window.NHStateHooks && typeof window.NHStateHooks.runApply === "function") {
      window.NHStateHooks.runApply(state, { source: "boot" });
    }
    if (window.NHStorage && typeof window.NHStorage.seedWidgetChecksums === "function") {
      window.NHStorage.seedWidgetChecksums(state);
    }
    if (window.NHOSWidgets && typeof window.NHOSWidgets.schedulePush === "function") {
      window.NHOSWidgets.schedulePush();
    }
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
    } finally {
      if (_resolveNhStateReady) {
        _resolveNhStateReady(true);
        _resolveNhStateReady = null;
      }
    }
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
      if (window.__PANTHEON_OS_WIDGET__ || new URLSearchParams(window.location.search || "").get("osWidget")) {
        if (_resolveNhStateReady) { _resolveNhStateReady(true); _resolveNhStateReady = null; }
        return;
      }
    } catch (_) {}
    init();
  });
