"use strict";
/* js/24-mobil-ui.js — Pantheon Mobil Arayüz Motoru (<= 768px)
   - PC'deki widget konumlarını (x, y, w, h, collapsed) HİÇ değiştirmez; mobil aç/kapa durumu
     yalnızca cihaza özel localStorage'da tutulur.
   - 3 sekme: Bugün (Sabit Mobil Ekran) · Ana Ekran (Aç/Kapa Widget Kutucukları) · Takvim
   - Bugün ekranı: Üstte Minimal Spotify şeridi + Zaman Bloğu özeti, ortada günün not/görev
     ve alışkanlık kutucuğu, altta hatırlatıcı (🔔) destekli hızlı not giriş çubuğu, en altta 3 sekmeli bar.
   - Ana Ekran: Başlığa tek tık aç/kapa, çift tık tam ekran Odak Modu. */

(function initPantheonMobileUI() {
  const MOBILE_BP = 768;
  const EXPANDED_STORAGE_KEY = "pantheon-mob-expanded-v1";
  const ORDER_STORAGE_KEY = "pantheon-mob-order-v1";
  const TABS = ["today", "home", "calendar"];
  const TAB_TITLES = { today: "Bugün", home: "Ana Ekran", calendar: "Takvim" };

  let forcedMode = null; // null = auto (innerWidth <= 768), true/false = manual override
  let activeTab = "today";
  let expandedIds = new Set();
  let mobOrderIds = [];
  let homeSearchQuery = "";
  let homeFolderFilter = "all"; // "all" | folderId
  let pendingReminderTime = ""; // "HH:MM" veya ""
  let reminderTrayOpen = false;
  let lastTapTitlebarEl = null;
  let lastTapAt = 0;
  let pendingCollapseTimer = null;
  let kbBlurTimer = null;
  let mounted = false;
  let liveRefreshTimer = null;

  function loadExpandedIds() {
    try {
      const raw = localStorage.getItem(EXPANDED_STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) expandedIds = new Set(arr.map(String));
      }
    } catch (_) {}
  }

  function saveExpandedIds() {
    try {
      localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(Array.from(expandedIds)));
    } catch (_) {}
  }

  function loadMobileOrder() {
    try {
      const raw = localStorage.getItem(ORDER_STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) mobOrderIds = arr.map(String);
      }
    } catch (_) {}
  }

  function saveMobileOrder() {
    try {
      localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(mobOrderIds));
    } catch (_) {}
  }

  function mobHaptic(style) {
    if (window.NHNative && typeof window.NHNative.haptic === "function") {
      window.NHNative.haptic(style);
    }
  }

  function toggleTodayNoteDone(itemId, forcedDone) {
    const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
    const tKey = typeof todayCalKey === "function" ? todayCalKey() : "";
    if (!calW || !itemId) return false;
    const items = getCalDayItems(calW, tKey).slice();
    const target = items.find((it) => it && it.id === itemId);
    if (!target) return false;
    target.done = forcedDone !== undefined ? !!forcedDone : !target.done;
    if (Array.isArray(calW.noteReminders) && target.reminderId) {
      const linked = calW.noteReminders.find((r) => r && r.id === target.reminderId);
      if (linked && !linked.fired) {
        linked.enabled = !target.done;
        if (typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
      }
    }
    saveCalDayItems(calW, tKey, items);
    if (window.NHSounds && typeof window.NHSounds.play === "function") window.NHSounds.play("check");
    mobHaptic("success");
    renderMobileTodayNotes();
    if (target.done && typeof window.NHPulseCheckbox === "function") {
      const rows = document.querySelectorAll("#mob-today-notes-card .mob-note-item");
      for (let i = 0; i < rows.length; i++) {
        if (rows[i].dataset.itemId === itemId) {
          const cb = rows[i].querySelector(".mob-note-chk");
          if (cb) window.NHPulseCheckbox(cb);
          break;
        }
      }
    }
    return true;
  }

  function deleteTodayNoteItem(itemId) {
    const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
    const tKey = typeof todayCalKey === "function" ? todayCalKey() : "";
    if (!calW || !itemId) return false;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    const curItems = getCalDayItems(calW, tKey);
    const removed = curItems.find((it) => it && it.id === itemId);
    if (!removed) return false;
    if (Array.isArray(calW.noteReminders)) {
      calW.noteReminders = calW.noteReminders.filter((r) => {
        if (!r) return false;
        if (removed.reminderId && r.id === removed.reminderId) return false;
        if (!removed.reminderId && removed.reminderTime && r.label === removed.text && r.time === removed.reminderTime) return false;
        return true;
      });
      if (typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
    }
    const items = curItems.filter((it) => it && it.id !== itemId);
    saveCalDayItems(calW, tKey, items);
    mobHaptic("medium");
    renderMobileTodayNotes();
    return true;
  }

  function isMobileActive() {
    if (forcedMode === true) return true;
    if (forcedMode === false) return false;
    // Masaüstü Tauri (.exe) uygulamasında pencere yarı ekrana daraltılınca telefon arayüzüne zorlama
    const isDesktopApp = !!(window.__TAURI__ || window.__TAURI_INTERNALS__ || (window.PantheonNative && window.PantheonNative.platform === "tauri"));
    if (isDesktopApp) return false;
    return window.innerWidth <= MOBILE_BP;
  }

  function esc(s) {
    return typeof escapeHtml === "function"
      ? escapeHtml(String(s || ""))
      : String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function computeReminderTargetMs(hhmm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
    if (!m) return null;
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
    if (target.getTime() <= now.getTime() + 15000) {
      target.setDate(target.getDate() + 1);
    }
    return target.getTime();
  }

  function getActiveTimepieSummary() {
    if (typeof state === "undefined" || !state || !Array.isArray(state.widgets)) return null;
    const tpWidgets = state.widgets.filter((w) => w && w.type === "timepie" && !w.hidden && Array.isArray(w.timeEntries) && w.timeEntries.length > 0);
    if (!tpWidgets.length) return null;
    const w = tpWidgets[0];
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();

    const toMins = (str) => {
      if (typeof parseTimeStrToMins === "function") return parseTimeStrToMins(str);
      const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || "").trim());
      return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
    };
    const fmtMins = (m) => {
      if (typeof formatMinsClock === "function") return formatMinsClock(m);
      const norm = ((Math.round(m) % 1440) + 1440) % 1440;
      return pad2(Math.floor(norm / 60)) + ":" + pad2(norm % 60);
    };

    const blocks = [];
    let cursor = 0;
    w.timeEntries.forEach((e) => {
      const sCustom = e.startTime ? toMins(e.startTime) : null;
      const eCustom = e.endTime ? toMins(e.endTime) : null;
      const hasCustom = sCustom !== null && eCustom !== null && sCustom !== eCustom;
      const startM = hasCustom ? sCustom : cursor;
      const durM = Math.max(5, Math.round((Number(e.hours) || 0.5) * 60));
      const endM = hasCustom ? eCustom : Math.min(1440, startM + durM);
      if (!hasCustom) cursor = endM;
      else cursor = endM;
      blocks.push({
        label: e.label || "Blok",
        color: e.color || "var(--accent)",
        startM,
        endM,
        wraps: endM < startM,
        rangeStr: fmtMins(startM) + "–" + fmtMins(endM),
      });
    });

    if (!blocks.length) return null;
    let current = null;
    let next = null;
    let progressPct = 0;

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const inBlock = b.wraps ? (nowMins >= b.startM || nowMins < b.endM) : (nowMins >= b.startM && nowMins < b.endM);
      if (inBlock && !current) {
        current = b;
        const total = b.wraps ? (1440 - b.startM + b.endM) : Math.max(1, b.endM - b.startM);
        const elapsed = b.wraps ? (nowMins >= b.startM ? nowMins - b.startM : 1440 - b.startM + nowMins) : (nowMins - b.startM);
        progressPct = Math.max(0, Math.min(100, Math.round((elapsed / total) * 100)));
        break;
      }
    }
    const others = current ? blocks.filter((b) => b !== current) : blocks.slice();
    if (others.length) {
      const refM = current ? current.endM : nowMins;
      others.sort((a, b) => ((a.startM - refM + 1440) % 1440) - ((b.startM - refM + 1440) % 1440));
      next = others[0];
    }
    return { current, next, progressPct };
  }

  function buildMobileShell() {
    if (mounted) return;
    mounted = true;

    // 1. Üst mobil bar
    const topbar = document.createElement("header");
    topbar.id = "mob-topbar";
    topbar.innerHTML =
      '<div class="mob-top-left">' +
        '<span class="mob-top-title" id="mob-top-title">Bugün</span>' +
      '</div>' +
      '<div class="mob-top-acts">' +
        '<button type="button" class="mob-ico-btn" id="mob-add-btn" title="Yeni Ekle" aria-label="Yeni Ekle">' +
          '<svg class="ico" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>' +
        '</button>' +
        '<button type="button" class="mob-ico-btn" id="mob-settings-btn" title="Ayarlar" aria-label="Ayarlar">' +
          '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>' +
        '</button>' +
      '</div>';
    document.body.appendChild(topbar);

    // 2. Sabit Mobil Bugün Ekranı
    const todayPage = document.createElement("section");
    todayPage.id = "mob-today-page";
    todayPage.setAttribute("aria-label", "Bugün");
    todayPage.innerHTML =
      '<div class="mob-today-top-stack">' +
        '<div id="mob-spotify-bar" class="mob-spotify-bar" hidden></div>' +
        '<div id="mob-timepie-bar" class="mob-timepie-bar" hidden></div>' +
      '</div>' +
      '<div id="mob-today-feed" class="mob-today-feed">' +
        '<div class="mob-ptr-indicator" id="mob-today-ptr" aria-live="polite"><span class="mob-ptr-spinner"></span><span class="mob-ptr-txt">Yenilemek için çek</span></div>' +
        '<div id="mob-today-habits" class="mob-today-habits" hidden></div>' +
        '<div id="mob-today-notes-card" class="mob-today-notes-card"></div>' +
      '</div>' +
      '<div id="mob-quick-composer" class="mob-quick-composer">' +
        '<div id="mob-rem-tray" class="mob-rem-tray" hidden>' +
          '<button type="button" class="mob-rem-chip" data-add-mins="15">+15 dk</button>' +
          '<button type="button" class="mob-rem-chip" data-add-mins="30">+30 dk</button>' +
          '<button type="button" class="mob-rem-chip" data-add-mins="60">+1 sa</button>' +
          '<button type="button" class="mob-rem-chip" data-set-hm="21:00">21:00</button>' +
          '<input type="time" id="mob-rem-time-inp" class="mob-rem-time-inp" aria-label="Hatırlatma saati">' +
          '<button type="button" class="mob-rem-clear" id="mob-rem-clear" title="Hatırlatıcıyı kaldır">×</button>' +
        '</div>' +
        '<div class="mob-composer-row">' +
          '<input type="text" id="mob-quick-input" class="mob-quick-input" placeholder="Bugüne not veya görev yaz..." autocomplete="off">' +
          '<button type="button" id="mob-rem-btn" class="mob-rem-btn" title="Bildirim / Hatırlatıcı Ekle" aria-label="Hatırlatıcı">' +
            '<svg class="ico" viewBox="0 0 24 24"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>' +
            '<span class="mob-rem-badge" id="mob-rem-badge" hidden></span>' +
          '</button>' +
          '<button type="button" id="mob-send-btn" class="mob-send-btn" title="Bugüne Kaydet" aria-label="Kaydet">' +
            '<svg class="ico" viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>' +
          '</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(todayPage);

    // 3. Ana Ekran üst arama & klasör filtre şeridi (#page-home içine en üste)
    const pageHome = document.getElementById("page-home");
    if (pageHome) {
      const homeBar = document.createElement("div");
      homeBar.id = "mob-home-bar";
      homeBar.innerHTML =
        '<div class="mob-home-search-row">' +
          '<input type="search" id="mob-home-search" class="mob-home-search" placeholder="Not veya widget ara..." autocomplete="off">' +
          '<button type="button" id="mob-collapse-all" class="mob-collapse-all" title="Açık tüm kartları kapat">Kapat</button>' +
        '</div>' +
        '<div id="mob-home-folders" class="mob-home-folders"></div>';
      pageHome.insertBefore(homeBar, pageHome.firstChild);
      const homePtr = document.createElement("div");
      homePtr.id = "mob-home-ptr";
      homePtr.className = "mob-ptr-indicator";
      homePtr.setAttribute("aria-live", "polite");
      homePtr.innerHTML = '<span class="mob-ptr-spinner"></span><span class="mob-ptr-txt">Yenilemek için çek</span>';
      pageHome.insertBefore(homePtr, pageHome.querySelector("#canvas") || null);
    }

    // 4. En altta 3 sekmeli kaydırma/dokunma gezinme çubuğu
    const nav = document.createElement("nav");
    nav.id = "mob-bottom-nav";
    nav.setAttribute("aria-label", "Mobil Gezinme");
    nav.innerHTML =
      '<div class="mob-nav-track">' +
        '<button type="button" class="mob-nav-tab active" data-mob-tab="today">' +
          '<svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>' +
          '<span>Bugün</span>' +
        '</button>' +
        '<button type="button" class="mob-nav-tab" data-mob-tab="home">' +
          '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>' +
          '<span>Ana Ekran</span>' +
        '</button>' +
        '<button type="button" class="mob-nav-tab" data-mob-tab="calendar">' +
          '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>' +
          '<span>Takvim</span>' +
        '</button>' +
      '</div>';
    document.body.appendChild(nav);

    wireMobileEvents();
  }

  function syncBrandIcon() {
    const img = document.getElementById("mob-brand-ico");
    if (!img) return;
    const src = (typeof state !== "undefined" && state && state.appIcon) ? state.appIcon : "assets/logo-900.png";
    if (img.getAttribute("src") !== src) img.setAttribute("src", src);
  }

  function renderMobileSpotifyBar() {
    const bar = document.getElementById("mob-spotify-bar");
    if (!bar) return;
    const ls = (window.NHSpotify && typeof window.NHSpotify.getLiveState === "function") ? window.NHSpotify.getLiveState() : null;
    if (!ls || (!ls.connected && !ls.trackName)) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const art = ls.albumArt || "assets/logo-900.png";
    const track = ls.trackName || "Spotify Bağlı";
    const artist = ls.artistName || "";

    const barHtml =
      '<img class="mob-sp-art" src="' + esc(art) + '" alt="" onerror="this.onerror=null;this.src=\'assets/logo-900.png\'">' +
      '<div class="mob-sp-meta">' +
        '<div class="mob-sp-track">' + esc(track) + '</div>' +
        (artist ? '<div class="mob-sp-artist">' + esc(artist) + '</div>' : '') +
      '</div>';
    if (bar._lastHtml !== barHtml) {
      bar._lastHtml = barHtml;
      bar.innerHTML = barHtml;
    }
  }

  function renderMobileTimepieBar() {
    const bar = document.getElementById("mob-timepie-bar");
    if (!bar) return;
    const info = getActiveTimepieSummary();
    if (!info) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const curHtml = info.current
      ? '<span class="mob-tp-dot" style="background:' + esc(info.current.color) + '"></span>' +
        '<span class="mob-tp-cur"><strong>' + esc(info.current.label) + '</strong> · ' + esc(info.current.rangeStr) + '</span>'
      : '<span class="mob-tp-dot" style="background:var(--text-secondary)"></span>' +
        '<span class="mob-tp-cur">Boş zaman</span>';
    const nextHtml = info.next
      ? '<span class="mob-tp-next">Sıradaki: ' + esc(info.next.label) + ' (' + esc(info.next.rangeStr.split("–")[0]) + ')</span>'
      : '';
    const barHtml =
      '<div class="mob-tp-row">' + curHtml + nextHtml + '</div>' +
      (info.current ? '<div class="mob-tp-prog"><div class="mob-tp-prog-fill" style="width:' + info.progressPct + '%;background:' + esc(info.current.color) + '"></div></div>' : '');
    if (bar._lastHtml !== barHtml) {
      bar._lastHtml = barHtml;
      bar.innerHTML = barHtml;
    }
  }

  function renderMobileTodayHabits() {
    const wrap = document.getElementById("mob-today-habits");
    if (!wrap) return;
    if (typeof state === "undefined" || !state || !Array.isArray(state.widgets)) {
      wrap.hidden = true;
      return;
    }
    const habits = state.widgets.filter((w) => w && w.type === "habit" && !w.hidden);
    if (!habits.length) {
      wrap.hidden = true;
      return;
    }
    const now = new Date();
    const todayKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
    wrap.hidden = false;
    wrap.innerHTML = habits.map((h) => {
      const done = !!(h.habitDone && h.habitDone[todayKey]);
      const col = h.habitColor || "#4ADE80";
      return (
        '<button type="button" class="mob-habit-pill' + (done ? " is-done" : "") + '" data-habit-id="' + esc(h.id) + '" style="--hb-col:' + esc(col) + '">' +
          '<span class="mob-habit-chk">' + (done ? "✓" : "") + '</span>' +
          '<span class="mob-habit-lbl">' + esc(h.title || "Alışkanlık") + '</span>' +
        '</button>'
      );
    }).join("");
  }

  let _suppressTodayNoteClickUntil = 0;
  function renderMobileTodayNotes() {
    _suppressTodayNoteClickUntil = 0;
    const card = document.getElementById("mob-today-notes-card");
    if (!card) return;
    const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
    const tKey = typeof todayCalKey === "function" ? todayCalKey() : "";
    const items = (calW && typeof getCalDayItems === "function") ? getCalDayItems(calW, tKey) : [];

    const now = new Date();
    const months = typeof MONTH_NAMES !== "undefined" ? MONTH_NAMES : ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
    const wdNames = typeof WEEKDAY_FULL_TR !== "undefined" ? WEEKDAY_FULL_TR : ["Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi","Pazar"];
    const dateStr = now.getDate() + " " + months[now.getMonth()] + " · " + wdNames[(now.getDay() + 6) % 7];
    const doneCount = items.filter((it) => it && it.done).length;

    // Aktif hatırlatıcıları eşleştir (varsa rozet göster)
    const activeRems = (calW && Array.isArray(calW.noteReminders))
      ? calW.noteReminders.filter((r) => r && r.enabled && !r.fired)
      : [];

    const listHtml = items.length
      ? items.map((it) => {
          const matchedRem = it.reminderId
            ? activeRems.find((r) => r.id === it.reminderId)
            : activeRems.find((r) => r.label === it.text);
          const remTime = matchedRem ? (matchedRem.time || "") : (it.reminderId ? "" : (it.reminderTime || ""));
          return (
            '<div class="mob-note-item' + (it.done ? " is-done" : "") + '" data-item-id="' + esc(it.id) + '">' +
              '<div class="mob-swipe-bg is-done-bg" aria-hidden="true"><span>✓ Tamamla</span></div>' +
              '<div class="mob-swipe-bg is-del-bg" aria-hidden="true"><span>Sil</span></div>' +
              '<div class="mob-note-swipe-inner">' +
                '<div class="mob-note-main">' +
                  '<label class="mob-note-chk-wrap"><input type="checkbox" class="mob-note-chk"' + (it.done ? " checked" : "") + '></label>' +
                  '<span class="mob-note-txt" role="button" tabindex="0">' + esc(it.text || "") + '</span>' +
                '</div>' +
                '<button type="button" class="mob-note-rem-btn' + (remTime ? " has-time" : "") + '" title="' + (remTime ? "Alarmı düzenle (" + esc(remTime) + ")" : "Alarm ekle") + '" aria-label="Alarm">' +
                  '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>' +
                  (remTime ? '<span>' + esc(remTime) + '</span>' : '') +
                '</button>' +
                '<button type="button" class="mob-note-del" title="Sil" aria-label="Sil">×</button>' +
              '</div>' +
            '</div>'
          );
        }).join("")
      : '<div class="mob-today-empty">Bugün için henüz not veya görev yok.<br><span>Aşağıdan yazıp hemen ekleyebilirsin.</span></div>';

    card.innerHTML =
      '<div class="mob-today-card-head">' +
        '<div class="mob-today-date">' + esc(dateStr) + '</div>' +
        (items.length ? '<span class="mob-today-count">' + doneCount + "/" + items.length + '</span>' : '') +
      '</div>' +
      '<div class="mob-today-list">' + listHtml + '</div>';
  }

  function renderMobileTodayAll() {
    if (!mounted) return;
    syncBrandIcon();
    renderMobileSpotifyBar();
    renderMobileTimepieBar();
    renderMobileTodayHabits();
    renderMobileTodayNotes();
  }

  function stripHtmlCompact(raw) {
    return String(raw || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
  }

  function trimPreview(str, maxLen) {
    const s = String(str || "").trim();
    if (!s) return "";
    return s.length > maxLen ? s.slice(0, maxLen - 1).trimEnd() + "…" : s;
  }

  function getMobileCardPreviewText(w, el) {
    if (!w) return "";
    if (w.password && typeof isNoteLocked === "function" && isNoteLocked(w)) return "Kilitli";

    if (w.type === "text" || w.type === "sticky") {
      let line = "";
      if (Array.isArray(w.blocks)) {
        for (let i = 0; i < w.blocks.length; i++) {
          const b = w.blocks[i];
          const txt = b ? stripHtmlCompact(b.html || b.text || "") : "";
          if (txt) {
            line = txt;
            break;
          }
        }
      }
      if (!line && w.content) line = stripHtmlCompact(w.content);
      return trimPreview(line, 24);
    }

    if (w.type === "clock") {
      const domClk = el && el.querySelector(".clock-time");
      if (domClk && domClk.textContent.trim()) return domClk.textContent.trim();
      const d = new Date(Date.now() + (Number(w.clockOffset) || 0) * 3600000);
      return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    }

    if (w.type === "calendar") {
      if (typeof getCalDayItems === "function" && typeof todayCalKey === "function") {
        const items = getCalDayItems(w, todayCalKey());
        const open = items.filter((it) => it && !it.done).length;
        return open > 0 ? ("Bugün " + open + " görev") : (items.length ? "Bugün tamam" : "Bugün boş");
      }
      return "";
    }

    if (w.type === "habit") {
      const now = new Date();
      const key = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
      return (w.habitDone && w.habitDone[key]) ? "Bugün ✓" : "Bekliyor";
    }

    if (w.type === "timepie") {
      const tp = getActiveTimepieSummary();
      if (tp && tp.current && tp.current.label) return trimPreview(tp.current.label, 22);
      const nowDom = el && el.querySelector(".tp-now-name");
      if (nowDom && nowDom.textContent.trim()) return trimPreview(nowDom.textContent, 22);
      const len = (Array.isArray(w.timeSlices) && w.timeSlices.length) || (Array.isArray(w.timeEntries) && w.timeEntries.length) || 0;
      return len ? (len + " blok") : "";
    }

    if (w.type === "spotify") {
      if (window.NHSpotify && typeof window.NHSpotify.getLiveState === "function") {
        const st = window.NHSpotify.getLiveState();
        const tName = st && (st.trackName || (st.track && st.track.title));
        if (tName) return trimPreview(tName, 22);
        return (st && st.connected) ? "Duraklatıldı" : "Bağlı değil";
      }
      return "";
    }

    if (w.type === "countdown") {
      const rawTarget = w.countdownTarget || w.countdownDate;
      if (rawTarget) {
        const ms = new Date(rawTarget.includes("T") ? rawTarget : (rawTarget + "T00:00:00")).getTime();
        if (!isNaN(ms)) {
          const days = Math.ceil((ms - Date.now()) / 86400000);
          if (days > 0) return days + " gün";
          if (days === 0) return "Bugün";
          return Math.abs(days) + "g geçti";
        }
      }
      const cdDom = el && el.querySelector(".cd-main");
      return cdDom ? trimPreview(cdDom.textContent, 20) : "";
    }

    if (w.type === "money") {
      const mDom = el && el.querySelector(".money-summary-val, .money-balance");
      return mDom ? trimPreview(mDom.textContent, 20) : "";
    }

    if (w.type === "weather") {
      const wDom = el && el.querySelector(".wx-temp");
      return wDom ? trimPreview(wDom.textContent, 16) : "";
    }

    if (w.type === "today") {
      let open = 0;
      const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
      if (calW && typeof getCalDayItems === "function" && typeof todayCalKey === "function") {
        open += getCalDayItems(calW, todayCalKey()).filter((it) => it && !it.done).length;
      }
      if (typeof state !== "undefined" && state && Array.isArray(state.widgets)) {
        const now = new Date();
        const tKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
        open += state.widgets.filter((h) => h && h.type === "habit" && !h.hidden && !(h.habitDone && h.habitDone[tKey])).length;
      }
      return open > 0 ? (open + " bekliyor") : "Tamamlandı";
    }

    if (w.type === "bookmarks") {
      const cnt = Array.isArray(w.bookmarks) ? w.bookmarks.length : 0;
      return cnt ? (cnt + " yer imi") : "Boş";
    }

    if (w.type === "series") {
      const cnt = Array.isArray(w.seriesItems) ? w.seriesItems.length : 0;
      return cnt ? (cnt + " seri") : "Boş";
    }

    if (w.type === "image") {
      return w.imageCaption ? trimPreview(w.imageCaption, 22) : (w.imageSrc ? "Görsel" : "Görsel seç");
    }

    if (window.NHWidgets && typeof window.NHWidgets.get === "function") {
      const reg = window.NHWidgets.get(w.type);
      if (reg && typeof reg.mobilePreview === "function") {
        try { return trimPreview(reg.mobilePreview(w, el) || "", 24); } catch (_) {}
      }
    }

    return "";
  }

  function updateMobileCardPreview(el, w) {
    const tb = el && el.querySelector(":scope > .widget-titlebar");
    if (!tb) return;
    let pv = tb.querySelector(":scope > .mob-card-preview");
    if (!pv) {
      pv = document.createElement("span");
      pv.className = "mob-card-preview";
      pv.setAttribute("aria-hidden", "true");
      pv.innerHTML = '<span class="mob-card-preview-txt"></span><span class="mob-card-chevron">›</span>';
      const rightEl = tb.querySelector(":scope > .tb-right");
      if (rightEl) tb.insertBefore(pv, rightEl);
      else tb.appendChild(pv);
    }
    const txtEl = pv.querySelector(".mob-card-preview-txt");
    if (txtEl) txtEl.textContent = getMobileCardPreviewText(w, el);
  }

  function syncMobileHomeWidgets() {
    const canvasInnerEl = document.getElementById("canvas-inner");
    if (!canvasInnerEl) return;
    const isMob = isMobileActive();
    const folders = (typeof state !== "undefined" && state && Array.isArray(state.widgetFolders)) ? state.widgetFolders : [];
    if (homeFolderFilter !== "all" && !folders.some((f) => f && f.id === homeFolderFilter)) {
      homeFolderFilter = "all";
    }
    const widgets = Array.from(canvasInnerEl.querySelectorAll(":scope > .widget"));
    let openCount = 0;
    let visibleCount = 0;
    const q = homeSearchQuery.trim().toLocaleLowerCase("tr-TR");

    // Mobil sıralama listesini mevcut widget ID'leriyle eşitle (PC koordinatlarına HİÇ dokunmaz!)
    if (isMob) {
      const domIds = widgets.map((el) => el.dataset.id).filter(Boolean);
      const domSet = new Set(domIds);
      let orderDirty = false;
      mobOrderIds = mobOrderIds.filter((id) => {
        const keep = domSet.has(id);
        if (!keep) orderDirty = true;
        return keep;
      });
      domIds.forEach((id) => {
        if (!mobOrderIds.includes(id)) {
          mobOrderIds.push(id);
          orderDirty = true;
        }
      });
      if (orderDirty) saveMobileOrder();
    }

    const orderIndexMap = new Map();
    mobOrderIds.forEach((id, idx) => orderIndexMap.set(id, idx));

    widgets.forEach((el) => {
      const id = el.dataset.id;
      if (!isMob) {
        el.classList.remove("mob-expanded", "mob-filtered-out", "mob-reordering");
        el.style.order = "";
        const stalePv = el.querySelector(":scope > .widget-titlebar > .mob-card-preview");
        if (stalePv) stalePv.remove();
        return;
      }
      const oIdx = orderIndexMap.has(id) ? orderIndexMap.get(id) : 9999;
      el.style.order = String(oIdx * 2);

      // Mobil Ana Ekran sürükle-sırala tutamacı (yalnızca mobilde görünür)
      const tb = el.querySelector(":scope > .widget-titlebar");
      if (tb && !tb.querySelector(".mob-drag-handle")) {
        const handle = document.createElement("button");
        handle.type = "button";
        handle.className = "mob-drag-handle";
        handle.title = "Sıralamak için sürükle";
        handle.setAttribute("aria-label", "Sıralamak için sürükle");
        handle.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.2"/><circle cx="10.5" cy="3.5" r="1.2"/><circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/><circle cx="5.5" cy="12.5" r="1.2"/><circle cx="10.5" cy="12.5" r="1.2"/></svg>';
        tb.prepend(handle);
      }

      const w = (typeof getWidgetById === "function") ? getWidgetById(id) : null;
      updateMobileCardPreview(el, w);
      const isExp = expandedIds.has(id);
      el.classList.toggle("mob-expanded", isExp);
      if (isExp) openCount++;

      // Arama & klasör filtresi (yalnızca mobilde; şifreli not içeriği asla taranmaz)
      let match = true;
      if (w && homeFolderFilter !== "all") {
        match = (w.folderId || "") === homeFolderFilter;
      }
      if (match && q && w) {
        const titleHay = (w.title || "").toLocaleLowerCase("tr-TR");
        const isLocked = !!(w.password && typeof isNoteLocked === "function" && isNoteLocked(w));
        const bodyHay = isLocked ? "" : (el.textContent || "").toLocaleLowerCase("tr-TR");
        match = titleHay.includes(q) || bodyHay.includes(q);
      }
      el.classList.toggle("mob-filtered-out", !match);
      if (match) visibleCount++;
    });

    // Boş durum bilgisi
    let emptyEl = canvasInnerEl.querySelector(":scope > .mob-home-empty");
    if (isMob && visibleCount === 0) {
      if (!emptyEl) {
        emptyEl = document.createElement("div");
        emptyEl.className = "mob-home-empty";
        canvasInnerEl.appendChild(emptyEl);
      }
      emptyEl.textContent = q ? "Aramayla eşleşen not veya widget bulunamadı." : "Bu görünümde kart yok. Sağ üstteki + ile ekleyebilirsin.";
    } else if (emptyEl) {
      emptyEl.remove();
    }

    const colAllBtn = document.getElementById("mob-collapse-all");
    if (colAllBtn) {
      colAllBtn.style.display = openCount > 0 ? "" : "none";
    }
    renderMobileHomeFolders();
  }

  function renderMobileHomeFolders() {
    const bar = document.getElementById("mob-home-folders");
    if (!bar) return;
    const folders = (typeof state !== "undefined" && state && Array.isArray(state.widgetFolders)) ? state.widgetFolders : [];
    if (!folders.length) {
      homeFolderFilter = "all";
      bar.style.display = "none";
      return;
    }
    if (homeFolderFilter !== "all" && !folders.some((f) => f && f.id === homeFolderFilter)) {
      homeFolderFilter = "all";
    }
    bar.style.display = "";
    const chips = ['<button type="button" class="mob-folder-chip' + (homeFolderFilter === "all" ? " active" : "") + '" data-fid="all">Tümü</button>']
      .concat(folders.map((f) =>
        '<button type="button" class="mob-folder-chip' + (homeFolderFilter === f.id ? " active" : "") + '" data-fid="' + esc(f.id) + '">' + esc(f.name || "Klasör") + '</button>'
      ));
    bar.innerHTML = chips.join("");
  }

  function getMobilePanelEl(tabId) {
    if (tabId === "today") return document.getElementById("mob-today-page");
    if (tabId === "home") return document.getElementById("page-home");
    if (tabId === "calendar") return document.getElementById("page-calendar");
    return null;
  }

  function animateMobilePanelEnter(panelEl, dir) {
    if (!panelEl || !dir) return;
    panelEl.classList.remove("mob-panel-enter-from-right", "mob-panel-enter-from-left", "mob-panel-swiping");
    panelEl.style.transform = "";
    panelEl.style.transition = "";
    void panelEl.offsetWidth;
    const cls = dir > 0 ? "mob-panel-enter-from-right" : "mob-panel-enter-from-left";
    panelEl.classList.add(cls);
    clearTimeout(panelEl._mobEnterTimer);
    panelEl._mobEnterTimer = setTimeout(() => {
      panelEl.classList.remove("mob-panel-enter-from-right", "mob-panel-enter-from-left");
    }, 240);
  }

  function setMobileTab(tabId, opts) {
    if (TABS.indexOf(tabId) === -1) tabId = "today";
    const prevTab = activeTab;
    const prevIdx = TABS.indexOf(prevTab);
    const nextIdx = TABS.indexOf(tabId);
    const animate = !(opts && opts.silent) && prevTab !== tabId && isMobileActive();
    const slideDir = (opts && opts.slideDir) || (nextIdx > prevIdx ? 1 : nextIdx < prevIdx ? -1 : 0);

    activeTab = tabId;
    document.body.dataset.mobTab = tabId;

    const titleEl = document.getElementById("mob-top-title");
    if (titleEl) titleEl.textContent = TAB_TITLES[tabId] || "Pantheon";

    document.querySelectorAll("#mob-bottom-nav .mob-nav-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mobTab === tabId);
    });

    if (typeof closeAnyPopover === "function") closeAnyPopover();

    const curPage = typeof currentActivePage !== "undefined" ? currentActivePage : "home";
    if (tabId === "calendar") {
      if (typeof switchPage === "function" && curPage !== "calendar") switchPage("calendar");
      else if (typeof renderFullCalendar === "function") renderFullCalendar();
    } else {
      if (typeof switchPage === "function" && curPage === "calendar") {
        switchPage((typeof state !== "undefined" && state && state.activeWorkspaceId) || "home");
      }
    }

    if (tabId === "today") {
      renderMobileTodayAll();
    } else if (tabId === "home") {
      syncMobileHomeWidgets();
    }

    if (animate && slideDir) {
      animateMobilePanelEnter(getMobilePanelEl(tabId), slideDir);
      mobHaptic("light");
      if (window.NHSounds && typeof window.NHSounds.play === "function") window.NHSounds.play("tab");
    }
  }

  function updateReminderUI() {
    const tray = document.getElementById("mob-rem-tray");
    const btn = document.getElementById("mob-rem-btn");
    const badge = document.getElementById("mob-rem-badge");
    const inp = document.getElementById("mob-rem-time-inp");
    if (tray) tray.hidden = !reminderTrayOpen;
    if (btn) btn.classList.toggle("has-time", !!pendingReminderTime);
    if (badge) {
      badge.hidden = !pendingReminderTime;
      badge.textContent = pendingReminderTime;
    }
    if (inp && pendingReminderTime && inp.value !== pendingReminderTime) {
      inp.value = pendingReminderTime;
    }
  }

  function commitQuickTodayNote() {
    const inp = document.getElementById("mob-quick-input");
    if (!inp) return;
    const text = String(inp.value || "").trim();
    if (!text) return;

    const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
    if (!calW) return;
    const tKey = typeof todayCalKey === "function" ? todayCalKey() : "";
    const items = (typeof getCalDayItems === "function" ? getCalDayItems(calW, tKey) : []).slice();

    const newItem = {
      id: "cn_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      text,
      done: false,
    };
    if (pendingReminderTime) {
      newItem.reminderTime = pendingReminderTime;
      const targetAt = computeReminderTargetMs(pendingReminderTime);
      if (targetAt) {
        if (!Array.isArray(calW.noteReminders)) calW.noteReminders = [];
        const remId = typeof uid === "function" ? uid("nrem") : ("nrem_" + Date.now());
        newItem.reminderId = remId;
        calW.noteReminders.unshift({
          id: remId,
          targetAt,
          time: pendingReminderTime,
          label: text,
          enabled: true,
          fired: false,
        });
        if (typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
        if (window.NHNative && typeof window.NHNative.ensureNotificationPermission === "function") {
          window.NHNative.ensureNotificationPermission();
        }
      }
    }

    items.push(newItem);
    if (typeof saveCalDayItems === "function") saveCalDayItems(calW, tKey, items);
    if (window.NHSounds && typeof window.NHSounds.play === "function") window.NHSounds.play("check");
    mobHaptic("light");

    inp.value = "";
    pendingReminderTime = "";
    reminderTrayOpen = false;
    updateReminderUI();
    renderMobileTodayNotes();

    const feed = document.getElementById("mob-today-feed");
    if (feed) feed.scrollTop = feed.scrollHeight;
  }

  function wireMobileEvents() {
    // Üst bar butonları (+ ve Ayarlar)
    const addBtn = document.getElementById("mob-add-btn");
    if (addBtn) {
      addBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (typeof openAddMenu === "function") openAddMenu(addBtn);
      });
    }
    const setBtn = document.getElementById("mob-settings-btn");
    if (setBtn) {
      setBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (typeof openGlobalSettings === "function") openGlobalSettings(setBtn);
      });
    }

    // Alt 3 sekme tıklama
    const nav = document.getElementById("mob-bottom-nav");
    if (nav) {
      nav.addEventListener("click", (e) => {
        const tabBtn = e.target.closest(".mob-nav-tab");
        if (!tabBtn) return;
        if (window.NHNative && typeof window.NHNative.haptic === "function") window.NHNative.haptic("light");
        setMobileTab(tabBtn.dataset.mobTab);
      });
    }

    // Tam ekran yatay kaydırma (sağa/sola swipe -> Bugün ↔ Ana Ekran ↔ Takvim)
    (function wireFullScreenPanelSwipe() {
      let sx = 0, sy = 0, sTime = 0, lastDx = 0;
      let tracking = false, locked = null; // null | "x" | "y"
      let activePanel = null;

      function isBlockedSwipeTarget(target) {
        if (!target || !target.closest) return false;
        if (target.closest('input, textarea, select, [contenteditable="true"], .mob-note-item, .mob-drag-handle, .mob-home-folders, .bm-bar, .ww-week-list, .settings-sidebar, .sp-progress-track-wrap, .sp-vol-track-wrap, .nh-select-menu, .popover, .ctx-menu, .slash-menu, .slash-cmd-menu, .block-action-menu, #cal-item-alarm-pop, .nh-modal-backdrop, .nh-cmd-palette-backdrop, .cfp-extra-panel.open')) {
          return true;
        }
        return false;
      }

      function hasHorizontalScrollableAncestor(target, dx) {
        let cur = target;
        while (cur && cur !== document.body && cur !== document.documentElement) {
          if (cur.scrollWidth > cur.clientWidth + 6) {
            const ov = getComputedStyle(cur).overflowX;
            if (ov === "auto" || ov === "scroll") {
              if (dx < 0 && cur.scrollLeft + cur.clientWidth < cur.scrollWidth - 2) return true;
              if (dx > 0 && cur.scrollLeft > 2) return true;
            }
          }
          cur = cur.parentElement;
        }
        return false;
      }

      function canStartSwipe(target) {
        if (!isMobileActive()) return false;
        if (document.body.classList.contains("has-focus-widget")) return false;
        if (document.body.classList.contains("invisible-mode") || document.body.classList.contains("disconnecting")) return false;
        if (document.body.classList.contains("drawing-mode")) return false;
        if (document.querySelector(".popover, .ctx-menu, .slash-menu, .slash-cmd-menu, .block-action-menu, #cal-item-alarm-pop, .nh-modal-backdrop, .nh-cmd-palette-backdrop, .cfp-extra-panel.open")) return false;
        if (isBlockedSwipeTarget(target)) return false;
        return true;
      }

      function resetPanelTransform(panel, animateBack) {
        if (!panel) return;
        panel.classList.remove("mob-panel-swiping");
        if (animateBack) {
          panel.style.transition = "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)";
          panel.style.transform = "translate3d(0, 0, 0)";
          clearTimeout(panel._mobSwipeResetTimer);
          panel._mobSwipeResetTimer = setTimeout(() => {
            panel.style.transition = "";
            panel.style.transform = "";
          }, 210);
        } else {
          panel.style.transition = "";
          panel.style.transform = "";
        }
      }

      document.addEventListener("touchstart", (e) => {
        if (!e.touches || e.touches.length !== 1) { tracking = false; return; }
        if (!canStartSwipe(e.target)) { tracking = false; return; }
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        sTime = Date.now();
        lastDx = 0;
        locked = null;
        tracking = true;
        activePanel = getMobilePanelEl(activeTab);
      }, { passive: true });

      document.addEventListener("touchmove", (e) => {
        if (!tracking || !e.touches || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - sx;
        const dy = e.touches[0].clientY - sy;

        if (locked === null) {
          if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
          if (Math.abs(dy) >= Math.abs(dx) * 0.85) {
            locked = "y";
            tracking = false;
            return;
          }
          if (hasHorizontalScrollableAncestor(e.target, dx)) {
            locked = "y";
            tracking = false;
            return;
          }
          locked = "x";
          if (activePanel) {
            clearTimeout(activePanel._mobSwipeResetTimer);
            activePanel.style.transition = "none";
            activePanel.classList.add("mob-panel-swiping");
          }
        }

        if (locked === "x") {
          lastDx = dx;
          if (activePanel) {
            const idx = TABS.indexOf(activeTab);
            const atEdge = (idx === 0 && dx > 0) || (idx === TABS.length - 1 && dx < 0);
            const visualDx = atEdge ? dx * 0.24 : dx * 0.65;
            activePanel.style.transform = "translate3d(" + visualDx.toFixed(1) + "px, 0, 0)";
          }
        }
      }, { passive: true });

      function finishSwipe(cancelled, ev) {
        if (!tracking && locked !== "x") return;
        let wasHorizontal = locked === "x";
        let dx = lastDx;
        if (!wasHorizontal && !cancelled && ev && ev.changedTouches && ev.changedTouches[0]) {
          const endDx = ev.changedTouches[0].clientX - sx;
          const endDy = ev.changedTouches[0].clientY - sy;
          if (Math.abs(endDx) >= 40 && Math.abs(endDx) > Math.abs(endDy) * 1.35 && !hasHorizontalScrollableAncestor(ev.target, endDx)) {
            wasHorizontal = true;
            dx = endDx;
          }
        }
        const dt = Math.max(1, Date.now() - sTime);
        const panel = activePanel;
        tracking = false;
        locked = null;
        activePanel = null;
        lastDx = 0;

        if (!wasHorizontal) return;
        if (cancelled) {
          resetPanelTransform(panel, true);
          return;
        }

        const vw = window.innerWidth || 360;
        const distThreshold = Math.min(72, vw * 0.2);
        const isFlick = Math.abs(dx) >= 34 && dt < 280;
        const idx = TABS.indexOf(activeTab);
        const dir = dx < 0 ? 1 : -1;
        const nextIdx = idx + dir;

        if ((Math.abs(dx) >= distThreshold || isFlick) && nextIdx >= 0 && nextIdx < TABS.length) {
          resetPanelTransform(panel, false);
          setMobileTab(TABS[nextIdx], { slideDir: dir });
        } else {
          resetPanelTransform(panel, true);
        }
      }

      document.addEventListener("touchend", (e) => finishSwipe(false, e), { passive: true });
      document.addEventListener("touchcancel", (e) => finishSwipe(true, e), { passive: true });
    })();

    // Bugün ekranı alışkanlık hapları
    const habWrap = document.getElementById("mob-today-habits");
    if (habWrap) {
      habWrap.addEventListener("click", (e) => {
        const pill = e.target.closest(".mob-habit-pill");
        if (!pill) return;
        const h = typeof getWidgetById === "function" ? getWidgetById(pill.dataset.habitId) : null;
        if (!h) return;
        const now = new Date();
        const key = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
        if (!h.habitDone) h.habitDone = {};
        if (h.habitDone[key]) delete h.habitDone[key];
        else h.habitDone[key] = true;
        if (typeof scheduleSave === "function") scheduleSave();
        const hEl = typeof getWidgetEl === "function" ? getWidgetEl(h.id) : null;
        if (hEl && hEl._habitRerender) hEl._habitRerender();
        if (typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
        if (window.NHSounds && typeof window.NHSounds.play === "function") window.NHSounds.play("check");
        if (window.NHNative && typeof window.NHNative.haptic === "function") window.NHNative.haptic("success");
        renderMobileTodayHabits();
      });
    }

    // Bugün notları tik, düzenleme, sil & satır kaydırma (Sağ: Tamamla, Sol: Sil)
    const notesCard = document.getElementById("mob-today-notes-card");
    if (notesCard) {
      notesCard.addEventListener("change", (e) => {
        const chk = e.target.closest(".mob-note-chk");
        if (!chk) return;
        const row = chk.closest(".mob-note-item");
        const itemId = row && row.dataset.itemId;
        if (itemId) toggleTodayNoteDone(itemId, !!chk.checked);
      });
      notesCard.addEventListener("click", (e) => {
        const remBtn = e.target.closest(".mob-note-rem-btn");
        if (remBtn) {
          e.stopPropagation();
          mobHaptic("selection");
          const row = remBtn.closest(".mob-note-item");
          const itemId = row && row.dataset.itemId;
          const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
          const tKey = typeof todayCalKey === "function" ? todayCalKey() : "";
          if (calW && itemId && typeof openCalItemAlarmMenu === "function") {
            const rr = remBtn.getBoundingClientRect();
            openCalItemAlarmMenu(calW, tKey, itemId, rr.left, rr.bottom + 6, renderMobileTodayNotes);
          }
          return;
        }
        const del = e.target.closest(".mob-note-del");
        if (del) {
          const row = del.closest(".mob-note-item");
          const itemId = row && row.dataset.itemId;
          if (itemId) deleteTodayNoteItem(itemId);
          return;
        }
        if (Date.now() < _suppressTodayNoteClickUntil) return;
        if (e.target.closest(".mob-note-chk-wrap, .mob-note-chk, .mob-note-edit-input, .mob-note-edit-save")) return;
        if (e.target.closest(".mob-note-txt, .mob-note-main")) {
          const row = e.target.closest(".mob-note-item");
          const itemId = row && row.dataset.itemId;
          const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
          const tKey = typeof todayCalKey === "function" ? todayCalKey() : "";
          if (row && calW && itemId && typeof startInlineMobileTaskEdit === "function") {
            mobHaptic("selection");
            startInlineMobileTaskEdit(row, calW, tKey, itemId, () => {
              renderMobileTodayNotes();
            });
          }
        }
      });
      notesCard.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const txt = e.target.closest(".mob-note-txt");
        if (!txt || e.target.closest(".mob-note-edit-input")) return;
        e.preventDefault();
        const row = txt.closest(".mob-note-item");
        const itemId = row && row.dataset.itemId;
        const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
        const tKey = typeof todayCalKey === "function" ? todayCalKey() : "";
        if (row && calW && itemId && typeof startInlineMobileTaskEdit === "function") {
          startInlineMobileTaskEdit(row, calW, tKey, itemId, () => {
            renderMobileTodayNotes();
          });
        }
      });

      // Satır üzerinde yatay kaydırma hareketleri
      (function wireTodayNoteSwipe() {
        let sRow = null;
        let sInner = null;
        let sx = 0, sy = 0, curDx = 0;
        let active = false, locked = null, crossedAction = null;

        function clearRowSwipe(row, inner, snapBack) {
          if (row) row.classList.remove("is-dragging-swipe", "is-swiping-right", "is-swiping-left");
          if (inner) inner.style.transform = snapBack ? "" : "";
        }

        notesCard.addEventListener("touchstart", (e) => {
          if (!isMobileActive() || !e.touches || e.touches.length !== 1) return;
          if (e.target.closest("button, input, textarea, label.mob-note-chk-wrap, .mob-note-edit-input")) return;
          const row = e.target.closest(".mob-note-item");
          if (!row || row.classList.contains("is-editing")) return;
          const inner = row.querySelector(".mob-note-swipe-inner");
          if (!inner) return;
          sRow = row;
          sInner = inner;
          sx = e.touches[0].clientX;
          sy = e.touches[0].clientY;
          curDx = 0;
          locked = null;
          crossedAction = null;
          active = true;
        }, { passive: true });

        notesCard.addEventListener("touchmove", (e) => {
          if (!active || !sRow || !sInner || !e.touches || e.touches.length !== 1) return;
          const dx = e.touches[0].clientX - sx;
          const dy = e.touches[0].clientY - sy;
          if (locked === null) {
            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
            if (Math.abs(dx) > Math.abs(dy) * 1.25) {
              locked = "x";
              sRow.classList.add("is-dragging-swipe");
            } else {
              locked = "y";
              active = false;
              return;
            }
          }
          if (locked === "x") {
            curDx = Math.max(-110, Math.min(110, dx));
            sInner.style.transform = "translate3d(" + curDx.toFixed(1) + "px, 0, 0)";
            sRow.classList.toggle("is-swiping-right", curDx > 12);
            sRow.classList.toggle("is-swiping-left", curDx < -12);
            const nextCross = curDx >= 64 ? "done" : (curDx <= -76 ? "del" : null);
            if (nextCross && nextCross !== crossedAction) {
              crossedAction = nextCross;
              mobHaptic("selection");
            } else if (!nextCross) {
              crossedAction = null;
            }
          }
        }, { passive: true });

        function endRowSwipe(cancelled, ev) {
          if (!active) return;
          const row = sRow;
          const inner = sInner;
          let dx = curDx;
          if (!cancelled && ev && ev.changedTouches && ev.changedTouches[0]) {
            const endDx = ev.changedTouches[0].clientX - sx;
            const endDy = ev.changedTouches[0].clientY - sy;
            if (locked === "x") {
              dx = Math.max(-110, Math.min(110, endDx));
            } else if (Math.abs(endDx) >= 40 && Math.abs(endDx) > Math.abs(endDy) * 1.35) {
              locked = "x";
              dx = Math.max(-110, Math.min(110, endDx));
            }
          }
          const wasX = locked === "x";
          active = false;
          sRow = null;
          sInner = null;
          locked = null;
          curDx = 0;
          crossedAction = null;

          if (!wasX || !row) return;
          const itemId = row.dataset.itemId;
          if (!cancelled && dx >= 64 && itemId) {
            clearRowSwipe(row, inner, false);
            toggleTodayNoteDone(itemId);
            return;
          }
          if (!cancelled && dx <= -76 && itemId) {
            clearRowSwipe(row, inner, false);
            deleteTodayNoteItem(itemId);
            return;
          }
          _suppressTodayNoteClickUntil = Date.now() + 140;
          row.classList.remove("is-dragging-swipe");
          if (inner) inner.style.transform = "";
          setTimeout(() => {
            if (row) row.classList.remove("is-swiping-right", "is-swiping-left");
          }, 200);
        }

        notesCard.addEventListener("touchend", (e) => endRowSwipe(false, e), { passive: true });
        notesCard.addEventListener("touchcancel", (e) => endRowSwipe(true, e), { passive: true });
      })();
    }

    // Hızlı giriş kutusu & Hatırlatıcı (🔔)
    const quickInp = document.getElementById("mob-quick-input");
    const sendBtn = document.getElementById("mob-send-btn");
    const remBtn = document.getElementById("mob-rem-btn");
    const remTray = document.getElementById("mob-rem-tray");
    const remTimeInp = document.getElementById("mob-rem-time-inp");
    const remClear = document.getElementById("mob-rem-clear");

    if (sendBtn) sendBtn.addEventListener("click", commitQuickTodayNote);
    if (quickInp) {
      quickInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitQuickTodayNote();
        }
      });
    }
    if (remBtn) {
      remBtn.addEventListener("click", () => {
        reminderTrayOpen = !reminderTrayOpen;
        mobHaptic("selection");
        updateReminderUI();
      });
    }
    if (remTray) {
      remTray.addEventListener("click", (e) => {
        const chip = e.target.closest(".mob-rem-chip");
        if (!chip) return;
        if (chip.dataset.addMins) {
          const d = new Date(Date.now() + parseInt(chip.dataset.addMins, 10) * 60000);
          pendingReminderTime = pad2(d.getHours()) + ":" + pad2(d.getMinutes());
        } else if (chip.dataset.setHm) {
          pendingReminderTime = chip.dataset.setHm;
        }
        reminderTrayOpen = false;
        mobHaptic("selection");
        updateReminderUI();
      });
    }
    if (remTimeInp) {
      remTimeInp.addEventListener("change", () => {
        if (remTimeInp.value) {
          pendingReminderTime = remTimeInp.value;
          reminderTrayOpen = false;
          mobHaptic("selection");
          updateReminderUI();
        }
      });
    }
    if (remClear) {
      remClear.addEventListener("click", () => {
        pendingReminderTime = "";
        reminderTrayOpen = false;
        mobHaptic("light");
        updateReminderUI();
      });
    }

    // Ana Ekran arama, klasör ve Hepsini Kapat
    const homeSearch = document.getElementById("mob-home-search");
    if (homeSearch) {
      homeSearch.addEventListener("input", () => {
        homeSearchQuery = homeSearch.value || "";
        syncMobileHomeWidgets();
      });
    }
    const homeFolders = document.getElementById("mob-home-folders");
    if (homeFolders) {
      homeFolders.addEventListener("click", (e) => {
        const chip = e.target.closest(".mob-folder-chip");
        if (!chip) return;
        homeFolderFilter = chip.dataset.fid || "all";
        mobHaptic("selection");
        syncMobileHomeWidgets();
      });
    }
    const colAllBtn = document.getElementById("mob-collapse-all");
    if (colAllBtn) {
      colAllBtn.addEventListener("click", () => {
        expandedIds.clear();
        saveExpandedIds();
        mobHaptic("selection");
        syncMobileHomeWidgets();
      });
    }

    // Takvim günü seçerken hafif dokunsal geri bildirim
    const calPage = document.getElementById("page-calendar");
    if (calPage) {
      calPage.addEventListener("click", (e) => {
        if (!isMobileActive()) return;
        if (e.target.closest(".cfp-cell, .cfp-mini-cell")) {
          mobHaptic("selection");
        }
      });
    }

    // Ana Ekran widget başlığına TEK TIK aç/kapa, ÇİFT TIK Odak Modu + Mobilde sürüklemeyi engelle
    const canvasInnerEl = document.getElementById("canvas-inner");
    if (canvasInnerEl) {
      // Mobilde masaüstü sürükleme/resize çakışmasını engelle + Mobil sıralama tutamacı (drag-to-reorder)
      canvasInnerEl.addEventListener("pointerdown", (e) => {
        if (!isMobileActive()) return;
        const handle = e.target.closest(".mob-drag-handle");
        if (handle) {
          const widgetEl = handle.closest(".widget");
          if (!widgetEl || widgetEl.classList.contains("focus-mode")) return;
          e.preventDefault();
          e.stopPropagation();

          const dragId = widgetEl.dataset.id;
          const startY = e.clientY;
          const canvasScroll = document.getElementById("canvas");
          const startScrollTop = canvasScroll ? canvasScroll.scrollTop : 0;
          let dropIndicator = document.createElement("div");
          dropIndicator.className = "mob-drop-indicator";
          canvasInnerEl.appendChild(dropIndicator);
          widgetEl.classList.add("mob-reordering");
          mobHaptic("medium");

          const getSortedVisible = () => Array.from(canvasInnerEl.querySelectorAll(":scope > .widget:not(.mob-filtered-out)"))
            .filter((el) => el !== widgetEl)
            .sort((a, b) => (parseInt(a.style.order, 10) || 0) - (parseInt(b.style.order, 10) || 0));

          let targetInsertBeforeId = null; // null = en sona
          let moved = false;

          const updateDropPos = (clientY) => {
            // Ekran üst/alt kenarında otomatik kaydır
            if (canvasScroll) {
              const cr = canvasScroll.getBoundingClientRect();
              if (clientY < cr.top + 48) canvasScroll.scrollTop -= 10;
              else if (clientY > cr.bottom - 48) canvasScroll.scrollTop += 10;
            }
            const curScrollTop = canvasScroll ? canvasScroll.scrollTop : 0;
            const dy = (clientY - startY) + (curScrollTop - startScrollTop);
            if (Math.abs(dy) > 3) moved = true;
            widgetEl.style.transform = "translate3d(0, " + dy.toFixed(1) + "px, 0)";

            const peers = getSortedVisible();
            targetInsertBeforeId = null;
            let indOrder = peers.length ? ((parseInt(peers[peers.length - 1].style.order, 10) || 0) + 1) : 0;
            for (let i = 0; i < peers.length; i++) {
              const r = peers[i].getBoundingClientRect();
              if (clientY < r.top + r.height / 2) {
                targetInsertBeforeId = peers[i].dataset.id;
                indOrder = (parseInt(peers[i].style.order, 10) || 0) - 1;
                break;
              }
            }
            dropIndicator.style.order = String(indOrder);
          };

          updateDropPos(startY);
          try { handle.setPointerCapture(e.pointerId); } catch (_) {}

          const onMove = (ev) => updateDropPos(ev.clientY);
          const onEnd = () => {
            handle.removeEventListener("pointermove", onMove);
            handle.removeEventListener("pointerup", onEnd);
            handle.removeEventListener("pointercancel", onEnd);
            widgetEl.classList.remove("mob-reordering");
            widgetEl.style.transform = "";
            if (dropIndicator && dropIndicator.parentNode) dropIndicator.remove();

            if (moved && dragId) {
              const nextOrder = mobOrderIds.filter((id) => id !== dragId);
              if (targetInsertBeforeId) {
                const idx = nextOrder.indexOf(targetInsertBeforeId);
                if (idx >= 0) nextOrder.splice(idx, 0, dragId);
                else nextOrder.push(dragId);
              } else {
                nextOrder.push(dragId);
              }
              mobOrderIds = nextOrder;
              saveMobileOrder();
              syncMobileHomeWidgets();
              mobHaptic("light");
              if (window.NHSounds && typeof window.NHSounds.play === "function") window.NHSounds.play("drop");
            }
          };

          handle.addEventListener("pointermove", onMove);
          handle.addEventListener("pointerup", onEnd);
          handle.addEventListener("pointercancel", onEnd);
          return;
        }
        const tb = e.target.closest(".widget-titlebar");
        if (tb && !e.target.closest("button, input, .tb-icon-btn")) {
          e.stopPropagation();
        }
      }, true);

      // Odak modundayken üst başlığa her zaman görünür "← Geri" butonu enjekte et
      function syncMobileFocusBackBtn() {
        document.querySelectorAll(".mob-focus-back-btn").forEach((b) => {
          const wEl = b.closest(".widget");
          if (!isMobileActive() || !wEl || !wEl.classList.contains("focus-mode")) b.remove();
        });
        if (!isMobileActive()) return;
        const focused = document.querySelector(".widget.focus-mode");
        if (!focused) return;
        const tb = focused.querySelector(".widget-titlebar");
        if (!tb || tb.querySelector(".mob-focus-back-btn")) return;
        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "mob-focus-back-btn";
        backBtn.setAttribute("aria-label", "Odak modundan çık");
        backBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg><span>Geri</span>`;
        backBtn.addEventListener("pointerdown", (ev) => ev.stopPropagation());
        backBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const w = typeof getWidgetById === "function" ? getWidgetById(focused.dataset.id) : null;
          if (typeof exitFocusMode === "function") exitFocusMode(focused, w);
          else {
            focused.classList.remove("focus-mode", "focus-mode-exiting");
            document.body.classList.remove("has-focus-widget");
          }
          mobHaptic("light");
          syncMobileFocusBackBtn();
        });
        tb.prepend(backBtn);
      }

      const bodyFocusMo = new MutationObserver(() => syncMobileFocusBackBtn());
      bodyFocusMo.observe(document.body, { attributes: true, attributeFilter: ["class"] });

      // Mobilde odak modunun dışındaki karartılmış kenara dokunulunca da çık
      document.addEventListener("pointerdown", (ev) => {
        if (!isMobileActive() || !document.body.classList.contains("has-focus-widget")) return;
        const focused = document.querySelector(".widget.focus-mode");
        if (!focused) return;
        if (ev.target.closest(".widget.focus-mode, .popover, .ctx-menu, .slash-cmd-menu, .slash-menu, .block-action-menu, .float-bar, .nh-modal-backdrop, .nh-select-menu, #cal-item-alarm-pop, #alarm-active-banner, #missed-reminders-panel, #nh-toast-container, .toast")) {
          return;
        }
        ev.preventDefault();
        ev.stopPropagation();
        const w = typeof getWidgetById === "function" ? getWidgetById(focused.dataset.id) : null;
        if (typeof exitFocusMode === "function") exitFocusMode(focused, w);
        else {
          focused.classList.remove("focus-mode", "focus-mode-exiting");
          document.body.classList.remove("has-focus-widget");
        }
        mobHaptic("light");
        syncMobileFocusBackBtn();
      }, true);

      canvasInnerEl.addEventListener("click", (e) => {
        if (!isMobileActive()) return;
        const tb = e.target.closest(".widget-titlebar");
        if (!tb) return;
        if (e.target.closest("button, .tb-icon-btn, .note-reminder-btn")) return;
        const widgetEl = tb.closest(".widget");
        if (!widgetEl) return;
        const id = widgetEl.dataset.id;
        if (!id) return;

        // Odak modundayken: başlığa çift tık odak modundan çıkarır (başlık input'u hariç; tek tık kapatmaz)
        if (widgetEl.classList.contains("focus-mode")) {
          if (e.target.matches("input.tb-name")) return;
          const nowF = Date.now();
          if (lastTapTitlebarEl === tb && (nowF - lastTapAt) < 350) {
            lastTapTitlebarEl = null;
            lastTapAt = 0;
            const w = typeof getWidgetById === "function" ? getWidgetById(id) : null;
            if (typeof exitFocusMode === "function") exitFocusMode(widgetEl, w);
            mobHaptic("light");
            syncMobileFocusBackBtn();
          } else {
            lastTapTitlebarEl = tb;
            lastTapAt = nowF;
          }
          return;
        }

        // İsim input'una dokunulduysa blur edip aç/kapa yap (yanlışlıkla klavye fırlamasın)
        if (e.target.matches("input.tb-name")) {
          e.target.blur();
        }

        const now = Date.now();
        if (lastTapTitlebarEl === tb && (now - lastTapAt) < 320) {
          // ÇİFT TIK -> Yüzen Odak Modu (açık kartı arada kapatıp titretmeden!)
          clearTimeout(pendingCollapseTimer);
          pendingCollapseTimer = null;
          lastTapTitlebarEl = null;
          lastTapAt = 0;
          expandedIds.add(id);
          saveExpandedIds();
          widgetEl.classList.add("mob-expanded");
          const w = typeof getWidgetById === "function" ? getWidgetById(id) : null;
          if (w && typeof enterFocusMode === "function") {
            if (w.type === "text" && typeof isNoteLocked === "function" && isNoteLocked(w)) {
              const pwInp = widgetEl.querySelector(".pw-unlock-input");
              if (pwInp) pwInp.focus();
              return;
            }
            enterFocusMode(widgetEl, w);
            mobHaptic("medium");
            syncMobileFocusBackBtn();
          }
          return;
        }

        // TEK TIK -> Kapalıysa anında aç; zaten açıksa çift tık için 230ms bekleyip kapat (PC konumuna dokunmaz)
        lastTapTitlebarEl = tb;
        lastTapAt = now;
        const doCollapse = () => {
          pendingCollapseTimer = null;
          expandedIds.delete(id);
          widgetEl.classList.remove("mob-expanded");
          saveExpandedIds();
          mobHaptic("light");
          const openVisCount = canvasInnerEl.querySelectorAll(":scope > .widget.mob-expanded").length;
          const colBtn = document.getElementById("mob-collapse-all");
          if (colBtn) colBtn.style.display = openVisCount > 0 ? "" : "none";
        };
        if (expandedIds.has(id)) {
          clearTimeout(pendingCollapseTimer);
          pendingCollapseTimer = setTimeout(doCollapse, 230);
        } else {
          expandedIds.add(id);
          widgetEl.classList.add("mob-expanded");
          saveExpandedIds();
          mobHaptic("light");
          const openVisCount = canvasInnerEl.querySelectorAll(":scope > .widget.mob-expanded").length;
          const colBtn = document.getElementById("mob-collapse-all");
          if (colBtn) colBtn.style.display = openVisCount > 0 ? "" : "none";
        }
      }, true);

      // Yeni widget eklendiğinde mobilde hemen açık gelsin; silinenler expandedIds'den temizlensin
      const mo = new MutationObserver((mutations) => {
        if (!isMobileActive()) return;
        let changed = false;
        let newlyBootedEl = null;
        mutations.forEach((m) => {
          m.addedNodes.forEach((node) => {
            if (node && node.nodeType === 1 && node.classList.contains("widget")) {
              changed = true;
              if (node.classList.contains("widget-boot") && node.dataset.id) {
                expandedIds.add(node.dataset.id);
                saveExpandedIds();
                newlyBootedEl = node;
              }
            }
          });
          m.removedNodes.forEach((node) => {
            if (node && node.nodeType === 1 && node.classList.contains("widget") && node.dataset.id) {
              changed = true;
              const stillExists = typeof getWidgetById === "function" && !!getWidgetById(node.dataset.id);
              if (!stillExists && expandedIds.delete(node.dataset.id)) saveExpandedIds();
            }
          });
        });
        if (changed) {
          if (newlyBootedEl && activeTab !== "home") {
            setMobileTab("home");
          } else {
            syncMobileHomeWidgets();
            if (activeTab === "today") renderMobileTodayAll();
          }
          if (newlyBootedEl && newlyBootedEl.scrollIntoView) {
            requestAnimationFrame(() => newlyBootedEl.scrollIntoView({ behavior: "smooth", block: "nearest" }));
          }
        }
      });
      mo.observe(canvasInnerEl, { childList: true });
    }

    // Android yumuşak klavye algılama -> klavye açıkken alt barı gizle
    function isTextEditableTarget(node) {
      if (!node || node.nodeType !== 1) return false;
      if (node.isContentEditable) return true;
      if (node.tagName === "TEXTAREA") return !node.readOnly && !node.disabled;
      if (node.tagName === "INPUT") {
        const t = (node.type || "text").toLowerCase();
        return !["checkbox", "radio", "range", "color", "button", "submit", "reset", "file", "hidden"].includes(t);
      }
      return false;
    }
    function syncMobileKeyboardState() {
      if (!isMobileActive()) {
        document.body.classList.remove("mob-kb-open");
        return;
      }
      const focusedEditable = isTextEditableTarget(document.activeElement);
      const vv = window.visualViewport;
      const viewportShrunk = !!(vv && window.innerHeight && vv.height < window.innerHeight * 0.78);
      document.body.classList.toggle("mob-kb-open", focusedEditable || viewportShrunk);
    }
    document.addEventListener("focusin", (ev) => {
      if (!isMobileActive()) return;
      if (isTextEditableTarget(ev.target)) {
        clearTimeout(kbBlurTimer);
        document.body.classList.add("mob-kb-open");
      }
    }, true);
    document.addEventListener("focusout", () => {
      clearTimeout(kbBlurTimer);
      kbBlurTimer = setTimeout(syncMobileKeyboardState, 80);
    }, true);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === "function") {
      window.visualViewport.addEventListener("resize", syncMobileKeyboardState, { passive: true });
    }

    wireMobilePullToRefresh();
  }

  let _ptrBusy = false;
  async function performMobilePullRefresh(indEl) {
    if (_ptrBusy) return false;
    _ptrBusy = true;
    const txtEl = indEl ? indEl.querySelector(".mob-ptr-txt") : null;
    if (indEl) {
      indEl.classList.remove("is-pulling", "is-ready", "is-done");
      indEl.classList.add("is-refreshing");
      indEl.style.height = "";
      if (txtEl) txtEl.textContent = "Eşitleniyor…";
    }
    try {
      if (window.NHSync && typeof window.NHSync.getConfig === "function" && typeof window.NHSync.syncNow === "function") {
        const cfg = window.NHSync.getConfig();
        if (cfg && cfg.enabled && cfg.url) {
          await window.NHSync.syncNow({ pushChanges: true });
        }
      }
      renderMobileTodayAll();
      syncMobileHomeWidgets();
      if (window.NHOSWidgets && typeof window.NHOSWidgets.pushSnapshot === "function") {
        await window.NHOSWidgets.pushSnapshot(true);
      }
      if (indEl) {
        indEl.classList.remove("is-refreshing");
        indEl.classList.add("is-done");
        if (txtEl) txtEl.textContent = "Güncellendi ✓";
      }
      mobHaptic("success");
    } catch (_) {
    } finally {
      setTimeout(() => {
        if (indEl) {
          indEl.classList.remove("is-pulling", "is-ready", "is-refreshing", "is-done");
          indEl.style.height = "";
          if (txtEl) txtEl.textContent = "Yenilemek için çek";
        }
        _ptrBusy = false;
      }, 460);
    }
    return true;
  }

  function wireMobilePullToRefresh() {
    const attach = (scrollEl, indEl) => {
      if (!scrollEl || !indEl) return;
      let sy = 0, sx = 0, pulling = false, wasReady = false;

      scrollEl.addEventListener("touchstart", (e) => {
        if (!isMobileActive() || _ptrBusy || !e.touches || e.touches.length !== 1) return;
        if (scrollEl.scrollTop > 0) return;
        if (document.body.classList.contains("has-focus-widget") || document.body.classList.contains("invisible-mode") || document.body.classList.contains("drawing-mode")) return;
        if (document.querySelector(".mob-reordering, .mob-note-item.is-dragging-swipe, .popover, .ctx-menu, .nh-modal-backdrop")) return;
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        pulling = true;
        wasReady = false;
      }, { passive: true });

      scrollEl.addEventListener("touchmove", (e) => {
        if (!pulling || _ptrBusy || !e.touches || e.touches.length !== 1) return;
        if (scrollEl.scrollTop > 0 || document.querySelector(".mob-note-item.is-dragging-swipe, .mob-reordering")) {
          pulling = false;
          indEl.classList.remove("is-pulling", "is-ready");
          indEl.style.height = "";
          return;
        }
        const dx = e.touches[0].clientX - sx;
        const dy = e.touches[0].clientY - sy;
        if (dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.4) {
          const h = Math.min(68, Math.round(dy * 0.72));
          const ready = h >= 54;
          indEl.classList.add("is-pulling");
          indEl.style.height = h + "px";
          indEl.classList.toggle("is-ready", ready);
          const txtEl = indEl.querySelector(".mob-ptr-txt");
          if (txtEl) txtEl.textContent = ready ? "Bırak ve yenile" : "Yenilemek için çek";
          if (ready && !wasReady) {
            wasReady = true;
            mobHaptic("medium");
          } else if (!ready) {
            wasReady = false;
          }
        }
      }, { passive: true });

      const finishPtr = (cancelled) => {
        if (!pulling) return;
        pulling = false;
        const ready = !cancelled && wasReady;
        wasReady = false;
        if (ready) {
          performMobilePullRefresh(indEl);
        } else {
          indEl.classList.remove("is-pulling", "is-ready");
          indEl.style.height = "";
        }
      };

      scrollEl.addEventListener("touchend", () => finishPtr(false), { passive: true });
      scrollEl.addEventListener("touchcancel", () => finishPtr(true), { passive: true });
    };

    attach(document.getElementById("mob-today-feed"), document.getElementById("mob-today-ptr"));
    attach(document.getElementById("canvas"), document.getElementById("mob-home-ptr"));
  }

  function applyMobileModeState() {
    const active = isMobileActive();
    const wasActive = document.body.classList.contains("mobile-ui-active");
    document.body.classList.toggle("mobile-ui-active", active);

    if (active) {
      buildMobileShell();
      if (!wasActive) {
        setMobileTab(activeTab || "today");
      } else {
        if (activeTab === "today") renderMobileTodayAll();
        else if (activeTab === "home") syncMobileHomeWidgets();
      }
      if (!liveRefreshTimer) {
        liveRefreshTimer = setInterval(() => {
          if (!isMobileActive()) return;
          if (activeTab === "today") {
            renderMobileSpotifyBar();
            renderMobileTimepieBar();
          } else if (activeTab === "home") {
            document.querySelectorAll("#canvas-inner > .widget:not(.mob-expanded):not(.focus-mode)").forEach((el) => {
              const id = el.dataset.id;
              const w = (id && typeof getWidgetById === "function") ? getWidgetById(id) : null;
              if (w) updateMobileCardPreview(el, w);
            });
          }
        }, 2000);
      }
    } else if (wasActive) {
      clearTimeout(pendingCollapseTimer);
      clearTimeout(kbBlurTimer);
      document.body.classList.remove("mob-kb-open");
      delete document.body.dataset.mobTab;
      syncMobileHomeWidgets();
      if (liveRefreshTimer) {
        clearInterval(liveRefreshTimer);
        liveRefreshTimer = null;
      }
    }
  }

  function bootMobile() {
    loadExpandedIds();
    loadMobileOrder();
    applyMobileModeState();
    let lastMobResizeW = window.innerWidth;
    let lastMobActive = isMobileActive();
    let mobResizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(mobResizeTimer);
      mobResizeTimer = setTimeout(() => {
        mobResizeTimer = null;
        const wNow = window.innerWidth;
        const actNow = isMobileActive();
        if (wNow === lastMobResizeW && actNow === lastMobActive) return;
        lastMobResizeW = wNow;
        lastMobActive = actNow;
        applyMobileModeState();
      }, 140);
    }, { passive: true });
    // Pantheon açılış state yüklemesi bittikten sonra Bugün & Ana Ekran listesini tazele
    setTimeout(() => {
      if (isMobileActive()) {
        renderMobileTodayAll();
        syncMobileHomeWidgets();
      }
    }, 650);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootMobile);
  } else {
    bootMobile();
  }

  function openWidgetOnMobile(id) {
    if (!id || !isMobileActive()) return;
    expandedIds.add(id);
    saveExpandedIds();
    setMobileTab("home");
    requestAnimationFrame(() => {
      const el = typeof getWidgetEl === "function" ? getWidgetEl(id) : document.querySelector('#canvas-inner .widget[data-id="' + id + '"]');
      if (el) {
        el.classList.add("mob-expanded");
        el.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  }

  function collapseTopMobileWidget() {
    clearTimeout(pendingCollapseTimer);
    pendingCollapseTimer = null;
    const expW = document.querySelector("#canvas-inner > .widget.mob-expanded:not(.focus-mode)");
    if (!expW) return false;
    const id = expW.dataset.id;
    if (id) expandedIds.delete(id);
    expW.classList.remove("mob-expanded");
    saveExpandedIds();
    const openVisCount = document.querySelectorAll("#canvas-inner > .widget.mob-expanded").length;
    const colBtn = document.getElementById("mob-collapse-all");
    if (colBtn) colBtn.style.display = openVisCount > 0 ? "" : "none";
    return true;
  }

  window.NHMobile = {
    isActive: isMobileActive,
    setTab: setMobileTab,
    getTab: () => activeTab,
    refreshToday: renderMobileTodayAll,
    syncHome: syncMobileHomeWidgets,
    openWidget: openWidgetOnMobile,
    collapseTop: collapseTopMobileWidget,
    triggerPullRefresh: () => {
      const ind = activeTab === "home" ? document.getElementById("mob-home-ptr") : document.getElementById("mob-today-ptr");
      return performMobilePullRefresh(ind);
    },
    setForce: (val) => {
      forcedMode = val;
      applyMobileModeState();
    },
  };
})();
