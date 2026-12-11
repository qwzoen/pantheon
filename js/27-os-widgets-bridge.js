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
      .replace(/<\/(p|div|li|h[1-6])>/gi, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseBridgeHHMM(str) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || "").trim());
    if (!m) return null;
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh < 0 || hh > 24 || mm < 0 || mm > 59 || (hh === 24 && mm > 0)) return null;
    return hh * 60 + mm;
  }

  function isWidgetPrivacyLocked(w) {
    return !!(w && (w.password || w.passwordHash || w.lockedNote));
  }

  function resolveActiveOSThemeId(rawPack, st) {
    const s = st || (typeof state !== "undefined" && state ? state : {});
    const ds = (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset)
      ? document.documentElement.dataset
      : {};
    const pack = String(rawPack || ds.stylePack || s.activeStylePack || s.stylePack || "").toLowerCase();
    const tone = String(ds.linearTone || s.linearColorPreset || s.linearPreset || "").toLowerCase();
    const appleVar = String(s.appleVariant || "").toLowerCase();

    if (pack === "apple-classic" || (pack === "apple" && appleVar === "classic")) return "apple-classic";
    if (pack === "apple-glass" || pack === "apple") return "apple-glass";
    if (pack === "linear-arctic" || ((pack === "linear-minimal" || pack === "linear") && tone === "arctic")) return "linear-arctic";
    if (pack === "linear-minimal" || pack === "linear-dark" || pack === "linear") return "linear-dark";
    if (pack === "cyber-hud" || pack === "cyberpunk" || pack === "neon-terminal") return "cyberpunk";
    return "apple-glass";
  }

  function buildSnapshot() {
    const st = typeof state !== "undefined" && state ? state : {};
    const rootStyle = typeof getComputedStyle === "function" ? getComputedStyle(document.documentElement) : null;
    const now = new Date();
    const todayKey = safeDateKey(now);

    // 1. Tema renkleri (gerçek DOM dataset + state pack + varyant algılama)
    const pack = resolveActiveOSThemeId(null, st);
    const activeCustomPack = (st && st.activeStylePack && Array.isArray(st.customStylePacks))
      ? st.customStylePacks.find((p) => p && p.id === st.activeStylePack)
      : null;
    const isSkinLight = (typeof document !== "undefined" && document.documentElement && document.documentElement.dataset && document.documentElement.dataset.skinTone === "light")
      || !!(activeCustomPack && ((activeCustomPack.design && activeCustomPack.design.skinTone === "light") || activeCustomPack.skinTone === "light"));
    const isLight = pack === "linear-arctic" || isSkinLight;
    const defaultPalette = {
      "apple-glass":   { bg: "rgba(24,28,40,0.44)", accent: "#0A84FF", accent2: "#38BDF8", text: "#F8FAFC" },
      "apple-classic": { bg: "rgba(28,31,38,0.88)", accent: "#007AFF", accent2: "#64D2FF", text: "#F5F7FA" },
      "linear-dark":   { bg: "#111318",            accent: "#5E6AD2", accent2: "#818CF8", text: "#F4F5F8" },
      "linear-arctic": { bg: "#FFFFFF",            accent: "#4F46E5", accent2: "#0284C7", text: "#0F172A" },
      "cyberpunk":     { bg: "rgba(10,12,20,0.92)", accent: "#FF2A54", accent2: "#00F5D4", text: "#F8FAFC" },
    }[pack] || { bg: "#141620", accent: "#0A84FF", accent2: "#38BDF8", text: "#F8FAFC" };

    const cssBg = rootStyle ? (rootStyle.getPropertyValue("--bg-widget") || "").trim() : "";
    const cssAcc = rootStyle ? (rootStyle.getPropertyValue("--accent") || "").trim() : "";
    const cssAcc2 = rootStyle ? (rootStyle.getPropertyValue("--accent-2") || "").trim() : "";
    const cssTxt = rootStyle ? (rootStyle.getPropertyValue("--text-primary") || "").trim() : "";

    const theme = {
      pack: pack,
      isLight: isLight,
      bg: isLight ? "#FFFFFF" : (cssBg || defaultPalette.bg),
      accent: cssAcc || defaultPalette.accent,
      accent2: cssAcc2 || defaultPalette.accent2,
      text: isLight ? "#0F172A" : (cssTxt || defaultPalette.text),
    };

    // 2. Bugünün takvim görevleri + içinde bulunulan ayın mini takvim özeti (gerçek takvim widget'ı + eski state.calendar yedek)
    const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
    const readDayTasksRaw = (k) => {
      const merged = [];
      const seen = new Set();
      const pushList = (arr) => {
        if (!Array.isArray(arr)) return;
        for (const it of arr) {
          if (!it) continue;
          const id = String(it.id || "");
          if (id && seen.has(id)) continue;
          if (id) seen.add(id);
          const txt = String(it.text || it.title || "").trim();
          if (!txt) continue;
          merged.push({
            id: id || ("t_" + merged.length),
            text: txt.slice(0, 100),
            done: !!it.done,
          });
        }
      };
      if (calW) {
        try {
          const items = typeof getCalDayItems === "function"
            ? getCalDayItems(calW, k)
            : (calW.calNoteItems && Array.isArray(calW.calNoteItems[k]) ? calW.calNoteItems[k] : []);
          pushList(items);
        } catch (_) {}
      }
      if (st.calendar && Array.isArray(st.calendar[k])) {
        pushList(st.calendar[k]);
      }
      return merged;
    };

    const tasks = readDayTasksRaw(todayKey).slice(0, 12);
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
      const arr = readDayTasksRaw(k);
      if (arr && arr.length) {
        daysWithEvents.push(d);
        tasksByDay[d] = arr.slice(0, 8);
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

    // 4. Aktif 24 Saat zaman bloğu (gerçek alan w.timeEntries + eski w.timeSlices yedeği)
    let timeBlockNow = null;
    const tpW = widgets.find((w) =>
      w && w.type === "timepie" &&
      ((Array.isArray(w.timeEntries) && w.timeEntries.length) || (Array.isArray(w.timeSlices) && w.timeSlices.length))
    );
    if (tpW) {
      const rawSlices = (Array.isArray(tpW.timeEntries) && tpW.timeEntries.length) ? tpW.timeEntries : tpW.timeSlices;
      const fmtClock = (totalMin) => {
        const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
        return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
      };
      const parsedStart = parseBridgeHHMM(tpW.timeDayStart);
      const dayStartMin = parsedStart !== null ? parsedStart : 480;
      const nowMin = now.getHours() * 60 + now.getMinutes();
      let rel = nowMin - dayStartMin;
      if (rel < 0) rel += 1440;

      const built = [];
      let cursor = 0;
      let activeIdx = -1;
      for (let idx = 0; idx < rawSlices.length; idx++) {
        const s = rawSlices[idx];
        if (!s) continue;
        const cStart = parseBridgeHHMM(s.startTime);
        const cEnd = parseBridgeHHMM(s.endTime);
        let sRel, dur;
        if (cStart !== null && cEnd !== null) {
          sRel = ((cStart - dayStartMin) % 1440 + 1440) % 1440;
          dur = cEnd > cStart ? (cEnd - cStart) : (1440 - cStart + cEnd);
          cursor = sRel + dur;
        } else {
          sRel = cursor;
          dur = Math.max(0, (Number(s.hours) || 0) * 60);
          cursor += dur;
        }
        const startClock = s.startTime && cStart !== null ? s.startTime : fmtClock(dayStartMin + sRel);
        const isNow = dur > 0 && rel >= sRel && rel < sRel + dur;
        const elapsed = isNow ? (rel - sRel) : 0;
        const leftMin = isNow ? Math.max(1, Math.round(sRel + dur - rel)) : 0;
        const progressPct = isNow ? Math.max(2, Math.min(100, Math.round((elapsed / dur) * 100))) : 0;
        if (isNow && activeIdx < 0) activeIdx = built.length;
        built.push({
          label: String(s.label || "Blok").slice(0, 40),
          color: s.color || theme.accent,
          startText: startClock,
          isNow: isNow,
          isPast: !isNow && (sRel + dur <= rel),
          leftMin: leftMin,
          progressPct: progressPct,
        });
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
      } else if (built.length) {
        const nextIdx = Math.max(0, built.findIndex((it) => !it.isPast));
        const cur = built[nextIdx];
        const sliceStart = Math.max(0, Math.min(nextIdx, Math.max(0, built.length - 3)));
        timeBlockNow = {
          label: cur.label,
          color: cur.color,
          leftMin: 0,
          progressPct: 0,
          nextLabel: cur.label,
          timelineBlocks: built.slice(sliceStart, sliceStart + 3).map((it) => ({
            label: it.label,
            color: it.color,
            startText: it.startText,
            state: it.isPast ? "past" : "next",
            leftMin: 0,
            progressPct: 0,
          })),
        };
      }
    }

    // 5. Geri sayımlar (en yakın 3 · gerçek alan w.countdownTarget + eski w.countdownDate)
    const countdowns = widgets
      .filter((w) => w && w.type === "countdown" && (w.countdownTarget || w.countdownDate))
      .map((w) => {
        const rawDt = String(w.countdownTarget || w.countdownDate);
        const targetMs = new Date(rawDt.includes("T") ? rawDt : rawDt + "T00:00:00").getTime();
        const diffDays = isNaN(targetMs) ? null : Math.ceil((targetMs - now.getTime()) / 86400000);
        return {
          id: w.id,
          title: String(w.countdownLabel || w.title || "Geri Sayım").slice(0, 40),
          targetDate: rawDt.slice(0, 10),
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

    // 7. İlk kilitli olmayan yapışkan not (gizlilik: w.password dahil kilitli notları kesinlikle hariç tut)
    let stickyNote = null;
    const unlockedStickies = widgets.filter((w) => w && w.type === "sticky" && !isWidgetPrivacyLocked(w));
    const unlockedSticky = unlockedStickies.find((w) => stripHtml(w.content || w.stickyText || w.text || "").length > 0) || unlockedStickies[0] || null;
    if (unlockedSticky) {
      stickyNote = {
        id: unlockedSticky.id,
        title: String(unlockedSticky.title || "Yapışkan Not").slice(0, 40),
        text: stripHtml(unlockedSticky.content || unlockedSticky.stickyText || unlockedSticky.text || "").slice(0, 260),
      };
    }

    let pinnedNote = null;
    const unlockedText = widgets.find((w) => w && w.type === "text" && !isWidgetPrivacyLocked(w));
    if (unlockedText) {
      const preview = Array.isArray(unlockedText.blocks)
        ? unlockedText.blocks.map((b) => stripHtml(b && b.html)).filter(Boolean).join(" · ").slice(0, 180)
        : stripHtml(unlockedText.content || "").slice(0, 180);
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
    return resolveActiveOSThemeId(rawPack, null);
  }

  function renderWidgetControlsHtml(showClose, isPinned) {
    if (!showClose) return "";
    const pinTitle = isPinned ? "Üstte Sabit (Kaldır)" : "Her Zaman Üstte (Sabitle)";
    const pinIcon = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 01-1.11 1.79l-1.78.9A2 2 0 005 15.24V16h14v-.76a2 2 0 00-1.11-1.79l-1.78-.9A2 2 0 0115 10.76V6a1 1 0 011-1h.5a.5.5 0 00.5-.5v-1a.5.5 0 00-.5-.5h-9a.5.5 0 00-.5.5v1a.5.5 0 00.5.5H8a1 1 0 011 1v4.76z"/></svg>';
    return (
      '<div class="osw-win-ctrls">' +
        '<button type="button" class="osw-pin-btn' + (isPinned ? " is-pinned" : "") + '" title="' + pinTitle + '" aria-label="' + pinTitle + '" aria-pressed="' + (isPinned ? "true" : "false") + '">' + pinIcon + '</button>' +
        '<button type="button" class="osw-close-btn" title="Kapat" aria-label="Kapat">×</button>' +
      '</div>'
    );
  }

  function renderWidgetHtml(kind, snap, showClose, isPinned) {
    const s = snap || {};
    const th = s.theme || {};
    const oswTheme = resolveOSWidgetTheme(th.pack);
    const accent = th.accent || (oswTheme === "cyberpunk" ? "#FF2A54" : (oswTheme.startsWith("linear") ? "#5E6AD2" : "#0A84FF"));
    const text = th.text || (oswTheme === "linear-arctic" ? "#0F172A" : "#F8FAFC");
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
      const note = s.stickyNote || (s.pinnedNote ? { title: s.pinnedNote.title, text: s.pinnedNote.preview } : null);
      const customTitle = note && note.title && note.title !== "Not" ? note.title : "Yapışkan Not";
      kicker = customTitle;
      if (note && (note.text || note.title)) {
        bodyHtml =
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
          renderWidgetControlsHtml(showClose, isPinned) +
          '<form class="osw-qc-form">' +
            '<span class="osw-qc-ico" aria-hidden="true">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
            '</span>' +
            '<input type="text" class="osw-qc-inp" placeholder="Hızlı not veya görev yaz…" autocomplete="off" />' +
            '<button type="submit" class="osw-qc-btn" title="Kaydet">+</button>' +
          '</form>' +
        '</div>'
      );
    }

    return (
      '<div class="osw-card" data-osw-theme="' + esc(oswTheme) + '" data-osw-kind="' + esc(kind) + '" style="' + styleVars + '" data-tauri-drag-region>' +
        renderWidgetControlsHtml(showClose, isPinned) +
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
    let isPinned = !!window.__PANTHEON_OS_WIDGET_PINNED__;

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
      root.innerHTML = renderWidgetHtml(kind, currentSnap, true, isPinned);
      const pinBtn = root.querySelector(".osw-pin-btn");
      if (pinBtn) {
        pinBtn.addEventListener("click", async () => {
          const nextPin = !isPinned;
          isPinned = nextPin;
          paint(currentSnap);
          await setDesktopWidgetPin(kind, nextPin);
        });
      }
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

    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeDesktopWidget(kind);
    });

    root.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || (e.buttons !== 0 && (e.buttons & 1) === 0)) return;
      if (e.target && e.target.closest && e.target.closest("button, input, textarea, select, a, form, .osw-cal-cell, .osw-cal-task")) return;
      try {
        const tw = isTauri() && window.__TAURI__ && window.__TAURI__.window;
        const win = tw && typeof tw.getCurrentWindow === "function" ? tw.getCurrentWindow() : null;
        if (win && typeof win.startDragging === "function") {
          Promise.resolve(win.startDragging()).catch(() => {});
        }
      } catch (_) {}
    });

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

    // Canlı güncelleme: Tauri event + pin değişikliği + storage event
    try {
      if (isTauri() && window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === "function") {
        window.__TAURI__.event.listen("pantheon:widget-snapshot", (ev) => {
          try {
            const parsed = typeof ev.payload === "string" ? JSON.parse(ev.payload) : ev.payload;
            if (parsed) paint(parsed);
          } catch (_) {}
        });
        window.__TAURI__.event.listen("pantheon:widget-pin-changed", (ev) => {
          try {
            const data = typeof ev.payload === "string" ? JSON.parse(ev.payload) : ev.payload;
            if (data && data.kind === kind) {
              isPinned = !!data.alwaysOnTop;
              paint(currentSnap);
            }
          } catch (_) {}
        });
      }
      if (isTauri() && window.__TAURI__ && window.__TAURI__.core) {
        const states = await getDesktopWidgetStates();
        if (states && states[kind] && typeof states[kind].alwaysOnTop === "boolean") {
          if (isPinned !== states[kind].alwaysOnTop) {
            isPinned = states[kind].alwaysOnTop;
            paint(currentSnap);
          }
        }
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
    try {
      if (isTauri() && window.__TAURI__ && window.__TAURI__.core) {
        await window.__TAURI__.core.invoke("close_desktop_widget", { kind: String(kind || "countdown") });
        return true;
      }
    } catch (_) {}
    try {
      if (window.__TAURI__ && window.__TAURI__.window && typeof window.__TAURI__.window.getCurrentWindow === "function") {
        await window.__TAURI__.window.getCurrentWindow().close();
        return true;
      }
    } catch (_) {}
    try { window.close(); } catch (_) {}
    return false;
  }

  async function closeAllDesktopWidgets() {
    if (!isTauri() || !window.__TAURI__ || !window.__TAURI__.core) return 0;
    try {
      return await window.__TAURI__.core.invoke("close_all_desktop_widgets");
    } catch (_) {
      return 0;
    }
  }

  async function setDesktopWidgetPin(kind, alwaysOnTop) {
    if (!isTauri() || !window.__TAURI__ || !window.__TAURI__.core) return !!alwaysOnTop;
    try {
      return await window.__TAURI__.core.invoke("set_desktop_widget_pin", {
        kind: String(kind || "countdown"),
        alwaysOnTop: !!alwaysOnTop,
      });
    } catch (_) {
      return !!alwaysOnTop;
    }
  }

  async function getDesktopWidgetStates() {
    if (!isTauri() || !window.__TAURI__ || !window.__TAURI__.core) return {};
    try {
      const raw = await window.__TAURI__.core.invoke("get_desktop_widget_states");
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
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
    closeAllDesktopWidgets: closeAllDesktopWidgets,
    setDesktopWidgetPin: setDesktopWidgetPin,
    getDesktopWidgetStates: getDesktopWidgetStates,
  };

  function handleIncomingWidgetAction(rawPayload) {
    try {
      const act = typeof rawPayload === "string" ? JSON.parse(rawPayload) : rawPayload;
      if (!act || !act.type || typeof state === "undefined" || !state) return;
      state.calendar = state.calendar || {};
      const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
      const appendCalTask = (dk, text) => {
        const newId = "osw_" + Date.now().toString(36);
        const cleanTxt = String(text).slice(0, 140);
        if (calW && typeof getCalDayItems === "function" && typeof saveCalDayItems === "function") {
          const items = getCalDayItems(calW, dk).slice();
          items.push({ id: newId, text: cleanTxt, done: false });
          saveCalDayItems(calW, dk, items);
        } else {
          const list = Array.isArray(state.calendar[dk]) ? state.calendar[dk] : [];
          list.push({ id: newId, text: cleanTxt, done: false });
          state.calendar[dk] = list;
        }
      };
      if (act.type === "quick-capture" && act.text) {
        appendCalTask(safeDateKey(new Date()), act.text);
        if (typeof scheduleSave === "function") scheduleSave();
        if (typeof renderAll === "function") renderAll();
        pushSnapshot(true);
      } else if (act.type === "cal-add" && act.dateKey && act.text) {
        appendCalTask(act.dateKey, act.text);
        if (typeof scheduleSave === "function") scheduleSave();
        if (typeof renderAll === "function") renderAll();
        pushSnapshot(true);
      } else if (act.type === "cal-toggle" && act.dateKey && act.taskId) {
        let toggled = false;
        if (calW && typeof getCalDayItems === "function" && typeof saveCalDayItems === "function") {
          const items = getCalDayItems(calW, act.dateKey).slice();
          const item = items.find((t) => String(t.id) === String(act.taskId));
          if (item) {
            item.done = !item.done;
            saveCalDayItems(calW, act.dateKey, items);
            toggled = true;
          }
        }
        if (!toggled) {
          const list = Array.isArray(state.calendar[act.dateKey]) ? state.calendar[act.dateKey] : [];
          const item = list.find((t) => String(t.id) === String(act.taskId));
          if (item) {
            item.done = !item.done;
            toggled = true;
          }
        }
        if (toggled) {
          if (typeof scheduleSave === "function") scheduleSave();
          if (typeof renderAll === "function") renderAll();
          pushSnapshot(true);
        }
      }
    } catch (_) {}
  }

  function bootOSWidgetsBridge() {
    const params = new URLSearchParams(window.location.search || "");
    const osWidgetKind = window.__PANTHEON_OS_WIDGET__ || params.get("osWidget");
    if (osWidgetKind && WIDGET_PRESETS[osWidgetKind]) {
      mountStandaloneOSWidget(osWidgetKind);
      return;
    }
    setTimeout(() => pushSnapshot(true), 1500);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pushSnapshot(false);
    });
    try {
      if (typeof MutationObserver !== "undefined" && document.documentElement) {
        const themeMo = new MutationObserver(() => scheduleSnapshotPush(180));
        themeMo.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-style-pack", "data-linear-tone", "data-skin-tone"],
        });
      }
    } catch (_) {}
    try {
      if (isTauri() && window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === "function") {
        window.__TAURI__.event.listen("pantheon:widget-action", (ev) => {
          handleIncomingWidgetAction(ev.payload);
        });
      }
    } catch (_) {}
  }

  if (document.readyState === "loading") {
    window.addEventListener("DOMContentLoaded", bootOSWidgetsBridge);
  } else {
    bootOSWidgetsBridge();
  }
})();
