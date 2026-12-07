"use strict";
/* js/27-os-widgets-bridge.js — Windows (Tauri 2) & Android (Capacitor) Ana Ekran Widget Altyapısı
   - Yalnızca altyapı & canlı veri köprüsüdür (henüz görünür OS widget'ı eklemez).
   - Uygulama durumu değiştikçe gizlilik-güvenli (kilitli notları hariç tutan) kompakt JSON
     anlık görüntüsü üretir ve Windows/Android yerel katmanlarına aktarır. */

(function initOSWidgetsBridge() {
  const SNAPSHOT_KEY = "pantheon_os_widget_snapshot_v1";
  let pushTimer = null;
  let lastHash = "";

  function isTauri() {
    return !!(window.__TAURI_INTERNALS__ || window.__TAURI__);
  }

  function isCapacitor() {
    try {
      return !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
    } catch (_) {
      return false;
    }
  }

  function safeDateKey(d) {
    const dt = d || new Date();
    return dt.getFullYear() + "-" + dt.getMonth() + "-" + dt.getDate();
  }

  function stripHtml(html) {
    return String(html || "")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function buildSnapshot() {
    const st = typeof state !== "undefined" && state ? state : {};
    const rootStyle = typeof getComputedStyle === "function" ? getComputedStyle(document.documentElement) : null;
    const now = new Date();
    const todayKey = safeDateKey(now);

    // 1. Tema renkleri (OS widget'ları aktif Pantheon temasına otomatik uysun)
    const pack = st.stylePack || st.activeStylePack || "linear-minimal";
    const isLight = pack === "linear-minimal" && st.linearPreset === "arctic";
    const theme = {
      pack: pack,
      isLight: isLight,
      bg: rootStyle ? (rootStyle.getPropertyValue("--bg-widget") || "#141620").trim() : "#141620",
      accent: rootStyle ? (rootStyle.getPropertyValue("--accent") || "#6366F1").trim() : "#6366F1",
      accent2: rootStyle ? (rootStyle.getPropertyValue("--accent-2") || "#38BDF8").trim() : "#38BDF8",
      text: rootStyle ? (rootStyle.getPropertyValue("--text-primary") || "#F8FAFC").trim() : "#F8FAFC",
    };

    // 2. Bugünün takvim görevleri + içinde bulunulan ayın mini takvim özeti
    const rawDayTasks = (st.calendar && Array.isArray(st.calendar[todayKey])) ? st.calendar[todayKey] : [];
    const tasks = rawDayTasks.slice(0, 12).map((t) => ({
      id: String(t.id || ""),
      text: String(t.text || "").slice(0, 100),
      done: !!t.done,
    }));
    const doneCount = tasks.filter((t) => t.done).length;

    const TR_MONTHS_FULL = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
    const TR_DAYS_FULL = ["PAZAR", "PAZARTESİ", "SALI", "ÇARŞAMBA", "PERŞEMBE", "CUMA", "CUMARTESİ"];
    const calY = now.getFullYear();
    const calM = now.getMonth();
    const daysInMonth = new Date(calY, calM + 1, 0).getDate();
    const firstDowMon = (new Date(calY, calM, 1).getDay() + 6) % 7; // Pzt=0..Paz=6
    const daysWithEvents = [];
    const tasksByDay = {};
    for (let d = 1; d <= daysInMonth; d++) {
      const k = calY + "-" + calM + "-" + d;
      const arr = st.calendar && Array.isArray(st.calendar[k]) ? st.calendar[k] : null;
      if (arr && arr.length) {
        daysWithEvents.push(d);
        tasksByDay[d] = arr.slice(0, 8).map((t) => ({
          id: String(t.id || ""),
          text: String(t.text || "").slice(0, 90),
          done: !!t.done,
        }));
      }
    }
    const calendarMonth = {
      year: calY,
      month: calM,
      monthName: TR_MONTHS_FULL[calM],
      monthLabel: TR_MONTHS_FULL[calM] + " " + calY,
      todayDate: now.getDate(),
      todayWeekday: TR_DAYS_FULL[now.getDay()],
      daysInMonth: daysInMonth,
      firstDowMon: firstDowMon,
      daysWithEvents: daysWithEvents,
      tasksByDay: tasksByDay,
    };

    // 3. Alışkanlıklar (bugün durumu)
    const widgets = Array.isArray(st.widgets) ? st.widgets : [];
    const habits = widgets
      .filter((w) => w && w.type === "habit")
      .slice(0, 8)
      .map((h) => ({
        id: h.id,
        title: String(h.title || "Alışkanlık").slice(0, 40),
        color: h.habitColor || theme.accent,
        doneToday: !!(h.habitDone && h.habitDone[todayKey]),
      }));

    // 4. Aktif 24 Saat zaman bloğu (V2 dikey zaman akışı: önceki · şu an · sıradaki)
    let timeBlockNow = null;
    const tpW = widgets.find((w) => w && w.type === "timepie" && Array.isArray(w.timeSlices) && w.timeSlices.length);
    if (tpW) {
      const fmtClock = (totalMin) => {
        const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
        return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
      };
      const startParts = String(tpW.timeDayStart || "08:00").split(":");
      const dayStartMin = (parseInt(startParts[0], 10) || 8) * 60 + (parseInt(startParts[1], 10) || 0);
      const nowMin = now.getHours() * 60 + now.getMinutes();
      let rel = nowMin - dayStartMin;
      if (rel < 0) rel += 1440;

      const built = [];
      let cursor = 0;
      let activeIdx = -1;
      for (let idx = 0; idx < tpW.timeSlices.length; idx++) {
        const s = tpW.timeSlices[idx];
        const dur = Math.max(0, (Number(s.hours) || 0) * 60);
        const startClock = fmtClock(dayStartMin + cursor);
        const isNow = dur > 0 && rel >= cursor && rel < cursor + dur;
        const elapsed = isNow ? (rel - cursor) : 0;
        const leftMin = isNow ? Math.max(1, Math.round(cursor + dur - rel)) : 0;
        const progressPct = isNow ? Math.max(2, Math.min(100, Math.round((elapsed / dur) * 100))) : 0;
        if (isNow) activeIdx = idx;
        built.push({
          label: String(s.label || "Blok").slice(0, 40),
          color: s.color || theme.accent,
          startText: startClock,
          isNow: isNow,
          isPast: !isNow && (cursor + dur <= rel),
          leftMin: leftMin,
          progressPct: progressPct,
        });
        cursor += dur;
      }

      if (activeIdx >= 0) {
        const cur = built[activeIdx];
        const nextSlice = built[(activeIdx + 1) % built.length];
        const sliceStart = Math.max(0, Math.min(activeIdx - 1, Math.max(0, built.length - 3)));
        const timelineBlocks = built.slice(sliceStart, sliceStart + 3).map((it) => ({
          label: it.label,
          color: it.color,
          startText: it.startText,
          state: it.isNow ? "now" : (it.isPast ? "past" : "next"),
          leftMin: it.leftMin,
          progressPct: it.progressPct,
        }));
        timeBlockNow = {
          label: cur.label,
          color: cur.color,
          leftMin: cur.leftMin,
          progressPct: cur.progressPct,
          nextLabel: nextSlice && nextSlice !== cur ? nextSlice.label : "",
          timelineBlocks: timelineBlocks,
        };
      }
    }

    // 5. Geri sayımlar (en yakın 3)
    const countdowns = widgets
      .filter((w) => w && w.type === "countdown" && w.countdownDate)
      .map((w) => {
        const targetMs = new Date(w.countdownDate + "T00:00:00").getTime();
        const diffDays = isNaN(targetMs) ? null : Math.ceil((targetMs - now.getTime()) / 86400000);
        return {
          id: w.id,
          title: String(w.title || "Geri Sayım").slice(0, 40),
          targetDate: w.countdownDate,
          daysLeft: diffDays,
        };
      })
      .filter((c) => c.daysLeft !== null)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 3);

    // 6. Hava durumu önbelleği
    let weather = null;
    try {
      const wc = window.NHWeather && typeof window.NHWeather.readCache === "function" ? window.NHWeather.readCache() : null;
      if (wc && wc.temp != null) {
        weather = {
          temp: Math.round(Number(wc.temp)),
          city: String((st.weatherConfig && (st.weatherConfig.resolvedName || st.weatherConfig.city)) || wc.city || "").slice(0, 40),
          code: wc.code != null ? wc.code : null,
        };
      }
    } catch (_) {}

    // 7. İlk kilitli olmayan yapışkan not (yoksa ilk kilitli olmayan normal not)
    let stickyNote = null;
    const unlockedSticky = widgets.find((w) => w && w.type === "sticky" && !w.passwordHash && !w.lockedNote);
    if (unlockedSticky) {
      stickyNote = {
        id: unlockedSticky.id,
        title: String(unlockedSticky.title || "Yapışkan Not").slice(0, 40),
        text: String(unlockedSticky.stickyText || "").trim().slice(0, 260),
      };
    }

    let pinnedNote = null;
    const unlockedText = widgets.find((w) => w && w.type === "text" && !w.passwordHash && !w.lockedNote);
    if (unlockedText && Array.isArray(unlockedText.blocks)) {
      const preview = unlockedText.blocks
        .map((b) => stripHtml(b && b.html))
        .filter(Boolean)
        .join(" · ")
        .slice(0, 180);
      pinnedNote = {
        id: unlockedText.id,
        title: String(unlockedText.title || "Not").slice(0, 40),
        preview: preview,
      };
    }

    return {
      schemaVersion: 1,
      updatedAt: now.toISOString(),
      todayKey: todayKey,
      theme: theme,
      today: { tasks: tasks, doneCount: doneCount, totalCount: tasks.length },
      calendarMonth: calendarMonth,
      habits: habits,
      timeBlockNow: timeBlockNow,
      countdowns: countdowns,
      weather: weather,
      stickyNote: stickyNote,
      pinnedNote: pinnedNote,
    };
  }

  async function pushSnapshot(force) {
    try {
      const snap = buildSnapshot();
      const json = JSON.stringify(snap);
      // updatedAt hariç içerik değişmediyse gereksiz disk/IPC yazımını atla
      const sig = json.replace(/"updatedAt":"[^"]*"/, "");
      if (!force && sig === lastHash) return snap;
      lastHash = sig;

      try { localStorage.setItem(SNAPSHOT_KEY, json); } catch (_) {}

      // Windows (Tauri 2) yerel widget deposu & açık masaüstü widget pencerelerine yayın
      if (isTauri() && window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === "function") {
        try {
          await window.__TAURI__.core.invoke("sync_os_widget_snapshot", { payloadJson: json });
        } catch (_) {}
      }

      // Android (Capacitor) yerel widget köprüsü (SharedPreferences + AppWidget refresh)
      if (isCapacitor() && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PantheonWidgetBridge) {
        try {
          await window.Capacitor.Plugins.PantheonWidgetBridge.saveSnapshot({ payloadJson: json });
        } catch (_) {}
      }

      return snap;
    } catch (_) {
      return null;
    }
  }

  function scheduleSnapshotPush(delayMs) {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      pushSnapshot(false);
    }, delayMs != null ? delayMs : 900);
  }

  const WIDGET_PRESETS = {
    countdown: { label: "Geri Sayım", width: 224, height: 122 },
    sticky: { label: "Yapışkan Not", width: 242, height: 210 },
    habits: { label: "Alışkanlık Zinciri", width: 234, height: 128 },
    timeblock: { label: "Aktif 24 Saat Bloğu", width: 256, height: 196 },
    calendar: { label: "Takvim (Kompakt)", width: 192, height: 172 },
    calendar_lg: { label: "Takvim (Büyük · Notlu)", width: 468, height: 252 },
    quickcapture: { label: "Hızlı Yakalama", width: 244, height: 66 },
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatLeftMin(mins) {
    const m = Math.max(0, Math.round(Number(mins) || 0));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (h > 0 && r > 0) return h + "s " + r + "dk kaldı";
    if (h > 0) return h + " saat kaldı";
    return r + " dk kaldı";
  }

  function formatTrDate(isoDate) {
    const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(isoDate || "");
    const months = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
    const mo = months[Math.max(0, Math.min(11, parseInt(m[2], 10) - 1))];
    return parseInt(m[3], 10) + " " + mo + " " + m[1];
  }

  function resolveOSWidgetTheme(rawPack) {
    if (rawPack === "apple-classic") return "apple-classic";
    if (rawPack === "cyberpunk") return "cyberpunk";
    return "apple-glass";
  }

  function renderWidgetHtml(kind, snap, showClose) {
    const s = snap || {};
    const th = s.theme || {};
    const oswTheme = resolveOSWidgetTheme(th.pack);
    const accent = th.accent || (oswTheme === "cyberpunk" ? "#FF2A54" : "#0A84FF");
    const text = th.text || "#F8FAFC";
    const styleVars =
      "--osw-accent:" + esc(accent) +
      ";--osw-text:" + esc(text);

    let kicker = "Pantheon";
    let badge = "";
    let bodyHtml = "";

    if (kind === "countdown") {
      kicker = "Geri Sayım";
      const list = Array.isArray(s.countdowns) ? s.countdowns : [];
      const first = list[0] || null;
      if (first) {
        const d = Number(first.daysLeft);
        const unit = d === 0 ? "BUGÜN" : (d > 0 ? "GÜN KALDI" : "GÜN GEÇTİ");
        badge = formatTrDate(first.targetDate);
        bodyHtml =
          '<div class="osw-cd-row">' +
            '<span class="osw-cd-num">' + esc(Math.abs(d)) + '</span>' +
            '<span class="osw-cd-unit">' + unit + '</span>' +
          '</div>' +
          '<div class="osw-cd-title">' + esc(first.title) + '</div>';
      } else {
        bodyHtml = '<div class="osw-empty">Henüz geri sayım eklenmedi.</div>';
      }
    } else if (kind === "sticky") {
      kicker = "Yapışkan Not";
      const note = s.stickyNote || (s.pinnedNote ? { title: s.pinnedNote.title, text: s.pinnedNote.preview } : null);
      if (note && (note.text || note.title)) {
        bodyHtml =
          '<div class="osw-sticky-title">' + esc(note.title || "Not") + '</div>' +
          '<div class="osw-sticky-text">' + esc(note.text || "İçerik boş…") + '</div>';
      } else {
        bodyHtml = '<div class="osw-empty">Kilitli olmayan yapışkan not yok.</div>';
      }
    } else if (kind === "habits") {
      kicker = "Alışkanlıklar";
      const list = Array.isArray(s.habits) ? s.habits.slice(0, 6) : [];
      const doneCnt = list.filter((h) => h.doneToday).length;
      if (list.length) badge = doneCnt + "/" + list.length;
      if (list.length) {
        bodyHtml =
          '<div class="osw-habits-grid">' +
            list.map((h) =>
              '<div class="osw-habit-chip' + (h.doneToday ? " is-done" : "") + '" style="--hb-col:' + esc(h.color || accent) + '">' +
                '<span class="osw-habit-chk">' + (h.doneToday ? "✓" : "") + '</span>' +
                '<span class="osw-habit-lbl">' + esc(h.title) + '</span>' +
              '</div>'
            ).join("") +
          '</div>';
      } else {
        bodyHtml = '<div class="osw-empty">Henüz alışkanlık eklenmedi.</div>';
      }
    } else if (kind === "timeblock") {
      kicker = "24 Saat";
      const tb = s.timeBlockNow || null;
      if (tb) {
        badge = (tb.progressPct || 0) + "%";
        const rows = Array.isArray(tb.timelineBlocks) && tb.timelineBlocks.length
          ? tb.timelineBlocks
          : [{ label: tb.label, color: tb.color || accent, startText: "ŞU AN", state: "now", leftMin: tb.leftMin, progressPct: tb.progressPct }];
        bodyHtml =
          '<div class="osw-vb2-list">' +
            rows.map((r) => {
              const cls = r.state === "now" ? " is-now" : (r.state === "past" ? " is-past" : "");
              return (
                '<div class="osw-vb2-item' + cls + '" style="--blk-col:' + esc(r.color || accent) + '">' +
                  '<span class="osw-vb2-time">' + esc(r.startText || "") + '</span>' +
                  '<span class="osw-vb2-rail"></span>' +
                  '<div class="osw-vb2-card">' +
                    '<span class="osw-vb2-name">' + esc(r.label) + '</span>' +
                    (r.state === "now" ? '<span class="osw-vb2-sub">' + esc(formatLeftMin(r.leftMin)) + ' · %' + esc(r.progressPct || 0) + '</span>' : '') +
                  '</div>' +
                '</div>'
              );
            }).join("") +
          '</div>';
      } else {
        bodyHtml = '<div class="osw-empty">Şu an aktif zaman bloğu yok.</div>';
      }
    } else if (kind === "calendar") {
      const cm = s.calendarMonth || {};
      const evSet = new Set(Array.isArray(cm.daysWithEvents) ? cm.daysWithEvents : []);
      kicker = cm.monthLabel || "Takvim";
      badge = "";
      const dowLabels = ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"];
      let gridCells = dowLabels.map((d) => '<span class="osw-cal-dow">' + d + '</span>').join("");
      const pad = Number(cm.firstDowMon) || 0;
      for (let p = 0; p < pad; p++) gridCells += '<span class="osw-cal-cell is-pad"></span>';
      const totalDays = Number(cm.daysInMonth) || 30;
      for (let d = 1; d <= totalDays; d++) {
        const isToday = d === cm.todayDate;
        const hasEv = evSet.has(d);
        gridCells +=
          '<span class="osw-cal-cell' + (isToday ? " is-today" : "") + (hasEv ? " has-ev" : "") + '">' +
            '<span>' + d + '</span>' +
            (hasEv ? '<i class="osw-cal-ev-dot"></i>' : '') +
          '</span>';
      }
      bodyHtml = '<div class="osw-cal-grid is-compact">' + gridCells + '</div>';
    } else if (kind === "calendar_lg") {
      const cm = s.calendarMonth || {};
      const selDay = (s._selectedDay && s._selectedDay >= 1 && s._selectedDay <= (cm.daysInMonth || 31))
        ? s._selectedDay
        : (cm.todayDate || new Date().getDate());
      const evSet = new Set(Array.isArray(cm.daysWithEvents) ? cm.daysWithEvents : []);
      const dayTasks = (cm.tasksByDay && Array.isArray(cm.tasksByDay[selDay])) ? cm.tasksByDay[selDay] : [];
      const selDateKey = (cm.year != null && cm.month != null) ? (cm.year + "-" + cm.month + "-" + selDay) : (s.todayKey || "");
      kicker = cm.monthLabel || "Takvim";
      badge = selDay + " " + (cm.monthName ? cm.monthName.slice(0, 3) : "") + " · " + dayTasks.length + " not";

      const dowLabels = ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"];
      let gridCells = dowLabels.map((d) => '<span class="osw-cal-dow">' + d + '</span>').join("");
      const pad = Number(cm.firstDowMon) || 0;
      for (let p = 0; p < pad; p++) gridCells += '<span class="osw-cal-cell is-pad"></span>';
      const totalDays = Number(cm.daysInMonth) || 30;
      for (let d = 1; d <= totalDays; d++) {
        const isToday = d === cm.todayDate;
        const isSel = d === selDay;
        const hasEv = evSet.has(d);
        gridCells +=
          '<button type="button" class="osw-cal-cell' + (isToday ? " is-today" : "") + (isSel ? " is-sel" : "") + (hasEv ? " has-ev" : "") + '" data-cal-day="' + d + '">' +
            '<span>' + d + '</span>' +
            (hasEv ? '<i class="osw-cal-ev-dot"></i>' : '') +
          '</button>';
      }

      const agendaHtml = dayTasks.length
        ? dayTasks.map((t) =>
            '<button type="button" class="osw-cal-task' + (t.done ? " is-done" : "") + '" data-cal-key="' + esc(selDateKey) + '" data-task-id="' + esc(t.id) + '">' +
              '<span class="osw-cal-chk">' + (t.done ? "✓" : "") + '</span>' +
              '<span class="osw-cal-task-txt">' + esc(t.text) + '</span>' +
            '</button>'
          ).join("")
        : '<div class="osw-empty osw-cal-empty">Bu gün için not yok.</div>';

      bodyHtml =
        '<div class="osw-cal-split">' +
          '<div class="osw-cal-grid-col">' +
            '<div class="osw-cal-grid">' + gridCells + '</div>' +
          '</div>' +
          '<div class="osw-cal-agenda-col">' +
            '<div class="osw-cal-agenda-list">' + agendaHtml + '</div>' +
            '<form class="osw-cal-add-form" data-cal-key="' + esc(selDateKey) + '">' +
              '<input type="text" class="osw-cal-add-inp" placeholder="+ Not veya görev ekle…" autocomplete="off" />' +
              '<button type="submit" class="osw-cal-add-btn" title="Ekle">+</button>' +
            '</form>' +
          '</div>' +
        '</div>';
    } else if (kind === "quickcapture") {
      return (
        '<div class="osw-card" data-osw-theme="' + esc(oswTheme) + '" data-osw-kind="quickcapture" style="' + styleVars + '" data-tauri-drag-region>' +
          (showClose ? '<button type="button" class="osw-close-btn" title="Kapat">×</button>' : '') +
          '<form class="osw-qc-form">' +
            '<span class="osw-dot"></span>' +
            '<input type="text" class="osw-qc-inp" placeholder="Hızlı not veya görev yaz…" autocomplete="off" />' +
            '<button type="submit" class="osw-qc-btn" title="Kaydet">+</button>' +
          '</form>' +
        '</div>'
      );
    }

    return (
      '<div class="osw-card" data-osw-theme="' + esc(oswTheme) + '" data-osw-kind="' + esc(kind) + '" style="' + styleVars + '" data-tauri-drag-region>' +
        (showClose ? '<button type="button" class="osw-close-btn" title="Kapat">×</button>' : '') +
        '<div class="osw-head" data-tauri-drag-region>' +
          '<span class="osw-kicker"><span class="osw-dot"></span>' + esc(kicker) + '</span>' +
          (badge ? '<span class="osw-badge">' + esc(badge) + '</span>' : '') +
        '</div>' +
        '<div class="osw-body" data-tauri-drag-region>' + bodyHtml + '</div>' +
      '</div>'
    );
  }

  async function mountStandaloneOSWidget(kind) {
    document.body.classList.add("os-widget-mode");
    const bs = document.getElementById("boot-screen");
    if (bs) bs.remove();

    let root = document.getElementById("os-widget-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "os-widget-root";
      document.body.appendChild(root);
    }

    let currentSnap = null;
    let selectedCalDay = null;

    async function sendWidgetAction(actionObj) {
      const actionJson = JSON.stringify(actionObj);
      try {
        if (isTauri() && window.__TAURI__ && window.__TAURI__.core) {
          await window.__TAURI__.core.invoke("emit_os_widget_action", { actionJson: actionJson });
        }
      } catch (_) {}
    }

    const paint = (snap) => {
      currentSnap = snap || {};
      if (selectedCalDay != null) currentSnap._selectedDay = selectedCalDay;
      root.innerHTML = renderWidgetHtml(kind, currentSnap, true);
      const closeBtn = root.querySelector(".osw-close-btn");
      if (closeBtn) {
        closeBtn.addEventListener("click", () => {
          closeDesktopWidget(kind);
        });
      }
      if (kind === "calendar_lg") {
        root.querySelectorAll(".osw-cal-cell[data-cal-day]").forEach((btn) => {
          btn.addEventListener("click", () => {
            selectedCalDay = parseInt(btn.dataset.calDay, 10) || null;
            paint(currentSnap);
          });
        });
        root.querySelectorAll(".osw-cal-task[data-task-id]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const dk = btn.dataset.calKey;
            const tid = btn.dataset.taskId;
            if (!dk || !tid) return;
            sendWidgetAction({ type: "cal-toggle", dateKey: dk, taskId: tid });
          });
        });
        const form = root.querySelector(".osw-cal-add-form");
        if (form) {
          form.addEventListener("submit", (e) => {
            e.preventDefault();
            const inp = form.querySelector(".osw-cal-add-inp");
            const txt = inp ? inp.value.trim() : "";
            const dk = form.dataset.calKey;
            if (!txt || !dk) return;
            inp.value = "";
            sendWidgetAction({ type: "cal-add", dateKey: dk, text: txt });
          });
        }
      } else if (kind === "quickcapture") {
        const qcForm = root.querySelector(".osw-qc-form");
        if (qcForm) {
          qcForm.addEventListener("submit", (e) => {
            e.preventDefault();
            const inp = qcForm.querySelector(".osw-qc-inp");
            const txt = inp ? inp.value.trim() : "";
            if (!txt) return;
            inp.value = "";
            const prevPh = inp.placeholder;
            inp.placeholder = "Eklendi ✓";
            setTimeout(() => { inp.placeholder = prevPh; }, 1400);
            sendWidgetAction({ type: "quick-capture", text: txt });
          });
        }
      }
    };

    // İlk veri: Tauri diskten oku, yoksa localStorage
    let initialSnap = null;
    try {
      if (isTauri() && window.__TAURI__ && window.__TAURI__.core) {
        const raw = await window.__TAURI__.core.invoke("read_os_widget_snapshot");
        if (raw && raw !== "{}") initialSnap = JSON.parse(raw);
      }
    } catch (_) {}
    if (!initialSnap) {
      try {
        const ls = localStorage.getItem(SNAPSHOT_KEY);
        if (ls) initialSnap = JSON.parse(ls);
      } catch (_) {}
    }
    paint(initialSnap || buildSnapshot());

    // Canlı güncelleme: Tauri event + storage event
    try {
      if (isTauri() && window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === "function") {
        window.__TAURI__.event.listen("pantheon:widget-snapshot", (ev) => {
          try {
            const parsed = typeof ev.payload === "string" ? JSON.parse(ev.payload) : ev.payload;
            if (parsed) paint(parsed);
          } catch (_) {}
        });
      }
    } catch (_) {}
    window.addEventListener("storage", (ev) => {
      if (ev.key === SNAPSHOT_KEY && ev.newValue) {
        try { paint(JSON.parse(ev.newValue)); } catch (_) {}
      }
    });
  }

  async function openDesktopWidget(kind, opts) {
    if (!isTauri() || !window.__TAURI__ || !window.__TAURI__.core) return false;
    const preset = WIDGET_PRESETS[kind] || { width: 240, height: 150 };
    const o = opts || {};
    try {
      await pushSnapshot(true);
      await window.__TAURI__.core.invoke("open_desktop_widget", {
        kind: String(kind || "countdown"),
        width: Number(o.width) || preset.width,
        height: Number(o.height) || preset.height,
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  async function closeDesktopWidget(kind) {
    if (!isTauri() || !window.__TAURI__ || !window.__TAURI__.core) return false;
    try {
      await window.__TAURI__.core.invoke("close_desktop_widget", { kind: String(kind || "countdown") });
      return true;
    } catch (_) {
      return false;
    }
  }

  window.NHOSWidgets = {
    schemaVersion: 1,
    presets: WIDGET_PRESETS,
    buildSnapshot: buildSnapshot,
    pushSnapshot: pushSnapshot,
    schedulePush: scheduleSnapshotPush,
    renderWidgetHtml: renderWidgetHtml,
    openDesktopWidget: openDesktopWidget,
    closeDesktopWidget: closeDesktopWidget,
  };

  function handleIncomingWidgetAction(rawPayload) {
    try {
      const act = typeof rawPayload === "string" ? JSON.parse(rawPayload) : rawPayload;
      if (!act || !act.type || typeof state === "undefined" || !state) return;
      state.calendar = state.calendar || {};
      if (act.type === "quick-capture" && act.text) {
        const dk = safeDateKey(new Date());
        const list = Array.isArray(state.calendar[dk]) ? state.calendar[dk] : [];
        list.push({ id: "osw_" + Date.now().toString(36), text: String(act.text).slice(0, 140), done: false });
        state.calendar[dk] = list;
        if (typeof scheduleSave === "function") scheduleSave();
        if (typeof renderAll === "function") renderAll();
        pushSnapshot(true);
      } else if (act.type === "cal-add" && act.dateKey && act.text) {
        const list = Array.isArray(state.calendar[act.dateKey]) ? state.calendar[act.dateKey] : [];
        list.push({ id: "osw_" + Date.now().toString(36), text: String(act.text).slice(0, 120), done: false });
        state.calendar[act.dateKey] = list;
        if (typeof scheduleSave === "function") scheduleSave();
        if (typeof renderAll === "function") renderAll();
        pushSnapshot(true);
      } else if (act.type === "cal-toggle" && act.dateKey && act.taskId) {
        const list = Array.isArray(state.calendar[act.dateKey]) ? state.calendar[act.dateKey] : [];
        const item = list.find((t) => String(t.id) === String(act.taskId));
        if (item) {
          item.done = !item.done;
          if (typeof scheduleSave === "function") scheduleSave();
          if (typeof renderAll === "function") renderAll();
          pushSnapshot(true);
        }
      }
    } catch (_) {}
  }

  window.addEventListener("DOMContentLoaded", () => {
    const params = new URLSearchParams(window.location.search || "");
    const osWidgetKind = params.get("osWidget");
    if (osWidgetKind && WIDGET_PRESETS[osWidgetKind]) {
      mountStandaloneOSWidget(osWidgetKind);
      return;
    }
    setTimeout(() => pushSnapshot(true), 1500);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pushSnapshot(false);
    });
    try {
      if (isTauri() && window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === "function") {
        window.__TAURI__.event.listen("pantheon:widget-action", (ev) => {
          handleIncomingWidgetAction(ev.payload);
        });
      }
    } catch (_) {}
  });
})();
