"use strict";
/* 07-takvim.js — Takvim widget'ı ve takvim sayfası
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Takvim widget'ı ================= */
  const MONTH_NAMES = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
  const WEEKDAY_LABELS = ["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"];
  const DEFAULT_CAL_CATEGORIES = [
    { id: "kisisel", name: "kişisel", color: "var(--accent-2)" },
    { id: "is", name: "iş", color: "#1FFF8F" },
    { id: "aliskanlik", name: "alışkanlıklar", color: "#F4FF1F" },
    { id: "finans", name: "finans", color: "#00C2FF" },
  ];
  const CAL_COLOR_PALETTE = [
    { id: "",        label: "Varsayılan", hex: "" },
    { id: "#FF453A", label: "Kırmızı",    hex: "#FF453A" },
    { id: "#FF9F0A", label: "Turuncu",    hex: "#FF9F0A" },
    { id: "#FFD60A", label: "Sarı",       hex: "#FFD60A" },
    { id: "#30D158", label: "Yeşil",      hex: "#30D158" },
    { id: "#38BDF8", label: "Camgöbeği",  hex: "#38BDF8" },
    { id: "#5E5CE6", label: "Mor",        hex: "#5E5CE6" },
    { id: "#FF375F", label: "Pembe",      hex: "#FF375F" },
  ];
  function getCalItemColor(it) {
    const c = it && typeof it.color === "string" ? it.color.trim() : "";
    return /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : "";
  }
  function openCalColorPicker(anchorEl, currentColor, onPick) {
    document.querySelectorAll(".cal-color-picker-pop").forEach((p) => p.remove());
    const pop = document.createElement("div");
    pop.className = "cal-color-picker-pop";
    pop.innerHTML = CAL_COLOR_PALETTE.map((c) => {
      const isAct = (currentColor || "") === c.hex;
      return '<button type="button" class="cal-cp-swatch' + (isAct ? " active" : "") + (!c.hex ? " is-default" : "") + '" data-hex="' + c.hex + '" title="' + c.label + '"' + (c.hex ? ' style="--sw:' + c.hex + '"' : '') + '></button>';
    }).join("");
    document.body.appendChild(pop);
    const r = anchorEl.getBoundingClientRect();
    const popW = pop.offsetWidth || 196;
    const popH = pop.offsetHeight || 34;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, r.left - 8));
    const top = (r.bottom + 6 + popH <= window.innerHeight - 8) ? (r.bottom + 6) : Math.max(8, r.top - popH - 6);
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    const closePicker = (ev) => {
      if (ev && pop.contains(ev.target)) return;
      pop.remove();
      document.removeEventListener("pointerdown", closePicker, true);
    };
    pop.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    pop.querySelectorAll(".cal-cp-swatch").forEach((sw) => {
      sw.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const hex = sw.dataset.hex || "";
        pop.remove();
        document.removeEventListener("pointerdown", closePicker, true);
        if (typeof onPick === "function") onPick(hex);
      });
    });
    setTimeout(() => document.addEventListener("pointerdown", closePicker, true), 0);
  }
  function parseCalKeyDate(key) {
    const p = String(key || "").split("-");
    if (p.length !== 3) return null;
    const y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
    return new Date(y, m, d);
  }
  function dateToCalKey(dt) {
    return dt.getFullYear() + "-" + dt.getMonth() + "-" + dt.getDate();
  }
  function getMondayOfDate(dt) {
    const c = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
    const diff = (c.getDay() + 6) % 7;
    c.setDate(c.getDate() - diff);
    return c;
  }
  function getActiveWeekMonday(w) {
    if (w && w.calWeekAnchor) {
      const parsed = parseCalKeyDate(w.calWeekAnchor);
      if (parsed) return getMondayOfDate(parsed);
    }
    const now = new Date();
    const base = (w && w.calYear === now.getFullYear() && w.calMonth === now.getMonth())
      ? now
      : new Date((w && Number.isFinite(w.calYear)) ? w.calYear : now.getFullYear(), (w && Number.isFinite(w.calMonth)) ? w.calMonth : now.getMonth(), 1);
    const mon = getMondayOfDate(base);
    if (w) w.calWeekAnchor = dateToCalKey(mon);
    return mon;
  }

  function getCalendarDataSource(w) {
    const hasOwn = (x) => x && (
      (x.calNotes && Object.keys(x.calNotes).length > 0) ||
      (x.calNoteItems && Object.keys(x.calNoteItems).length > 0) ||
      (x.calExtras && Object.keys(x.calExtras).length > 0)
    );
    if (hasOwn(w)) return w;
    if (typeof getPrimaryCalendarWidget === "function") {
      const prim = getPrimaryCalendarWidget();
      if (prim) return prim;
    }
    return w;
  }

  function refreshAllCalendarWidgets(skipWidgetId) {
    (state.widgets || []).forEach((cw) => {
      if (cw.type !== "calendar" || cw.hidden) return;
      if (skipWidgetId && cw.id === skipWidgetId) return;
      const el = getWidgetEl(cw.id);
      if (!el) return;
      const oldWrap = el.querySelector(".cal-content");
      if (oldWrap) {
        oldWrap.outerHTML = buildCalendarHtml(cw);
        wireCalendarWidget(el, cw);
      }
    });
  }

  // Boyuta duyarlı Takvim widget'ı:
  // Küçük/Standart/Yatay modda bugünün kartını/şeridini; büyütülünce canlı aylık mini takvim + gündemi gösterir.
  function buildCalendarHtml(w) {
    const today = new Date();
    const tY = today.getFullYear();
    const tM = today.getMonth();
    const tD = today.getDate();
    const todayKey = tY + "-" + tM + "-" + tD;
    const wdIdx = (today.getDay() + 6) % 7;
    const weekday = WEEKDAY_LABELS[wdIdx];
    const weekdayFull = (typeof WEEKDAY_FULL_TR !== "undefined" && WEEKDAY_FULL_TR[wdIdx]) ? WEEKDAY_FULL_TR[wdIdx] : weekday;

    const srcW = getCalendarDataSource(w);
    const todayItems = getCalDayItems(srcW, todayKey);
    const todayCount = todayItems.length;
    const firstPlanText = todayCount ? String(todayItems[0].text || "").trim() : "";

    // Aylık ızgara görünüm durumu
    const viewY = w && Number.isFinite(w._calWidgetYear) ? w._calWidgetYear : tY;
    const viewM = w && Number.isFinite(w._calWidgetMonth) ? w._calWidgetMonth : tM;
    const selectedKey = (w && w._calWidgetSelectedKey) ? w._calWidgetSelectedKey : todayKey;

    const firstDay = new Date(viewY, viewM, 1);
    const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
    const startPad = (firstDay.getDay() + 6) % 7;

    let cellsHtml = "";
    for (let i = 0; i < startPad; i++) {
      cellsHtml += '<div class="cal-w-cell is-blank"></div>';
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const k = viewY + "-" + viewM + "-" + d;
      const isToday = (viewY === tY && viewM === tM && d === tD);
      const isSel = (k === selectedKey);
      const colIdx = (startPad + d - 1) % 7;
      const isWeekend = (colIdx === 5 || colIdx === 6);
      const dayItems = getCalDayItems(srcW, k);
      const hasNote = dayItems.length > 0;
      const hasExtra = !!(srcW && srcW.calExtras && String(srcW.calExtras[k] || "").trim());
      const dotCount = Math.min(3, dayItems.length + (hasExtra && !hasNote ? 1 : 0));
      let dotsHtml = "";
      if (dotCount > 0) {
        let ds = "";
        for (let di = 0; di < dotCount; di++) {
          const dCol = dayItems[di] ? getCalItemColor(dayItems[di]) : "";
          ds += '<i class="cal-w-dot"' + (dCol ? ' style="background:' + dCol + '"' : '') + '></i>';
        }
        dotsHtml = '<span class="cal-w-dots">' + ds + "</span>";
      }
      cellsHtml +=
        '<button type="button" class="cal-w-cell' +
          (isToday ? " is-today" : "") +
          (isSel ? " is-selected" : "") +
          (isWeekend ? " is-weekend" : "") +
          (hasNote || hasExtra ? " has-events" : "") +
        '" data-key="' + k + '" title="' + d + " " + MONTH_NAMES[viewM] + " " + viewY + (hasNote ? " · " + dayItems.length + " plan" : "") + '">' +
          '<span class="cal-w-daynum">' + d + "</span>" +
          dotsHtml +
        "</button>";
    }
    const totalCells = startPad + daysInMonth;
    const tailPad = (7 - (totalCells % 7)) % 7;
    for (let i = 0; i < tailPad; i++) {
      cellsHtml += '<div class="cal-w-cell is-blank"></div>';
    }

    // Geniş görünüm sağ gündem sütunu (seçili günün notları)
    const selParts = selectedKey.split("-");
    const sY = parseInt(selParts[0], 10) || tY;
    const sM = parseInt(selParts[1], 10);
    const sMValid = Number.isFinite(sM) ? sM : tM;
    const sD = parseInt(selParts[2], 10) || tD;
    const selDateObj = new Date(sY, sMValid, sD);
    const selWdIdx = (selDateObj.getDay() + 6) % 7;
    const selWdName = (typeof WEEKDAY_FULL_TR !== "undefined" && WEEKDAY_FULL_TR[selWdIdx]) ? WEEKDAY_FULL_TR[selWdIdx] : WEEKDAY_LABELS[selWdIdx];
    const selLabel = selectedKey === todayKey
      ? "Bugün · " + sD + " " + MONTH_NAMES[sMValid].slice(0, 3)
      : sD + " " + MONTH_NAMES[sMValid].slice(0, 3) + " · " + selWdName;
    const selItems = getCalDayItems(srcW, selectedKey);
    const activeCalRems = (srcW && Array.isArray(srcW.noteReminders))
      ? srcW.noteReminders.filter((r) => r && r.enabled && !r.fired)
      : [];
    const agendaListHtml = selItems.length
      ? selItems.map((it) => {
          const matchedRem = it.reminderId
            ? activeCalRems.find((r) => r.id === it.reminderId)
            : (it.reminderTime ? activeCalRems.find((r) => r.time === it.reminderTime && r.label === it.text) : null);
          const remTime = matchedRem ? (matchedRem.time || "") : (it.reminderId ? "" : (it.reminderTime || ""));
          return (
            '<label class="cal-w-agenda-item' + (it.done ? " is-done" : "") + (remTime ? " has-alarm" : "") + '" data-item-id="' + escapeHtml(it.id || "") + '" title="Sağ tık: Alarm ekle / düzenle">' +
              '<input type="checkbox" class="cal-w-agenda-chk"' + (it.done ? " checked" : "") + '>' +
              '<span class="cal-w-agenda-txt">' + escapeHtml(it.text || "") + "</span>" +
              (remTime ? '<span class="cal-w-agenda-rem" title="Alarm · Sağ tıkla düzenle"><span class="cal-w-rem-ico">' + (ICON.bell || "") + "</span><span>" + escapeHtml(remTime) + "</span></span>" : "") +
            "</label>"
          );
        }).join("")
      : '<div class="cal-w-agenda-empty">Bu gün için plan yok</div>';

    const wkHeadersHtml = ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"].map((l, idx) => '<span' + (idx >= 5 ? ' class="is-wknd"' : "") + ">" + l + "</span>").join("");
    const stripSubHtml = firstPlanText
      ? '<span class="cal-preview-plan-dot"></span><span class="cal-preview-plan-txt">' + escapeHtml(firstPlanText) + (todayCount > 1 ? " (+" + (todayCount - 1) + ")" : "") + "</span>"
      : '<span class="cal-preview-open-lbl">Takvimi aç →</span>';

    return (
      '<div class="cal-content cal-preview" data-cal-key="' + selectedKey + '">' +
        /* 1. Micro / Şerit / Standart Önizleme Yüzü */
        '<div class="cal-preview-face">' +
          '<div class="cal-preview-badge-col">' +
            '<div class="cal-preview-weekday">' + weekdayFull + "</div>" +
            '<div class="cal-preview-weekday-short">' + weekday + "</div>" +
            '<div class="cal-preview-day">' + tD + "</div>" +
          "</div>" +
          '<div class="cal-preview-meta-col">' +
            '<div class="cal-preview-weekday-full">' + weekdayFull + "</div>" +
            '<div class="cal-preview-month">' + MONTH_NAMES[tM] + " " + tY + "</div>" +
            '<div class="cal-preview-month-short">' + MONTH_NAMES[tM] + "</div>" +
            (todayCount > 0 ? '<div class="cal-preview-count">' + todayCount + " plan</div>" : "") +
            '<div class="cal-preview-hint">' + stripSubHtml + "</div>" +
          "</div>" +
          '<div class="cal-preview-strip-right">' +
            (firstPlanText
              ? '<div class="cal-strip-plan"><span class="cal-preview-plan-dot"></span><span class="cal-strip-plan-txt">' + escapeHtml(firstPlanText) + "</span>" + (todayCount > 1 ? '<span class="cal-strip-more">+' + (todayCount - 1) + "</span>" : "") + "</div>"
              : '<span class="cal-strip-open">Takvim →</span>') +
          "</div>" +
        "</div>" +

        /* 2. Genişletilmiş Simetrik Aylık Mini Takvim + Gündem Yüzü */
        '<div class="cal-expanded-face">' +
          '<div class="cal-w-month-pane">' +
            '<div class="cal-w-head">' +
              '<span class="cal-w-month-title">' + MONTH_NAMES[viewM] + " " + viewY + "</span>" +
              '<div class="cal-w-head-acts">' +
                ((viewY !== tY || viewM !== tM) ? '<button type="button" class="cal-w-today-btn" title="Bugüne Dön">Bugün</button>' : "") +
                '<div class="cal-w-nav">' +
                  '<button type="button" class="cal-w-nav-btn cal-w-prev" title="Önceki Ay">‹</button>' +
                  '<button type="button" class="cal-w-nav-btn cal-w-next" title="Sonraki Ay">›</button>' +
                "</div>" +
                '<button type="button" class="cal-w-open-full" title="Tam Sayfa Takvimi Aç">↗</button>' +
              "</div>" +
            "</div>" +
            '<div class="cal-w-weekdays">' + wkHeadersHtml + "</div>" +
            '<div class="cal-w-grid">' + cellsHtml + "</div>" +
          "</div>" +

          '<div class="cal-w-agenda-pane">' +
            '<div class="cal-w-agenda-head">' +
              '<span class="cal-w-agenda-title">' + escapeHtml(selLabel) + "</span>" +
              '<button type="button" class="cal-w-agenda-open" title="Tam Takvimde Aç">Tam →</button>' +
            "</div>" +
            '<div class="cal-w-agenda-list">' + agendaListHtml + "</div>" +
            '<div class="cal-w-agenda-add">' +
              '<input type="text" class="cal-w-agenda-inp" placeholder="Plan ekle..." autocomplete="off">' +
              '<button type="button" class="cal-w-agenda-btn" title="Ekle">+</button>' +
            "</div>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function getCalDayItems(w, key) {
    if (!w) return [];
    if (w.calNoteItems && Array.isArray(w.calNoteItems[key])) {
      return w.calNoteItems[key];
    }
    const raw = (w.calNotes && w.calNotes[key]) || "";
    const lines = String(raw).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (!lines.length) return [];
    const fallbackCat = (w.calNoteCats && w.calNoteCats[key]) || "";
    const items = lines.map((line, i) => ({
      id: "cn_" + key + "_" + i + "_" + Math.random().toString(36).slice(2, 6),
      text: line,
      cat: fallbackCat,
    }));
    if (!w.calNoteItems) w.calNoteItems = {};
    w.calNoteItems[key] = items;
    return items;
  }

  function saveCalDayItems(w, key, items, opts) {
    if (!w) return;
    if (!w.calNoteItems) w.calNoteItems = {};
    if (!w.calNotes) w.calNotes = {};
    if (!w.calNoteCats) w.calNoteCats = {};
    const cleaned = (items || []).filter((it) => it && String(it.text || "").trim() !== "");
    if (cleaned.length) {
      w.calNoteItems[key] = cleaned;
      const joined = cleaned.map((it) => String(it.text || "").trim()).join("\n");
      w.calNotes[key] = joined;
      if (cleaned[0].cat) w.calNoteCats[key] = cleaned[0].cat;
      else delete w.calNoteCats[key];
      syncCalNoteTimesForKey(w, key, joined);
    } else {
      delete w.calNoteItems[key];
      delete w.calNotes[key];
      delete w.calNoteCats[key];
      syncCalNoteTimesForKey(w, key, "");
    }
    scheduleSave();
    refreshCfpCellNote(w, key);
    if (typeof refreshAllCalendarWidgets === "function") refreshAllCalendarWidgets(opts && opts.skipCalWidgetId);
    if (key === todayCalKey()) {
      renderCfpTodayNotes();
      syncCalTodayToTodayWidgets((w.calNotes && w.calNotes[key]) || "");
      renderDiscChatHistory();
      if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
    }
  }

  function updateCalDayItemText(calW, dayKey, itemId, nextText) {
    if (!calW || !dayKey || !itemId) return false;
    const trimmed = String(nextText || "").replace(/\s+/g, " ").trim();
    if (!trimmed) return false;
    const items = getCalDayItems(calW, dayKey).slice();
    const target = items.find((it) => it && it.id === itemId);
    if (!target) return false;
    const oldText = String(target.text || "").trim();
    if (trimmed === oldText) return false;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    target.text = trimmed;
    target.updatedAt = Date.now();
    if (Array.isArray(calW.noteReminders)) {
      let remUpdated = false;
      calW.noteReminders.forEach((r) => {
        if (!r) return;
        const matched = (target.reminderId && r.id === target.reminderId)
          || (!target.reminderId && r.label === oldText && (!target.reminderTime || r.time === target.reminderTime));
        if (matched) {
          r.label = trimmed;
          remUpdated = true;
        }
      });
      if (remUpdated && typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
    }
    saveCalDayItems(calW, dayKey, items);
    return true;
  }

  function startInlineMobileTaskEdit(row, calW, dayKey, itemId, onSaved) {
    if (!row || !calW || !dayKey || !itemId || row.classList.contains("is-editing")) return false;
    const txtEl = row.querySelector(".mob-note-txt");
    const mainEl = row.querySelector(".mob-note-main");
    if (!txtEl || !mainEl) return false;
    const hostEl = row.querySelector(".mob-note-swipe-inner") || row;
    const items = getCalDayItems(calW, dayKey);
    const curItem = items.find((it) => it && it.id === itemId);
    const origText = String((curItem && curItem.text) || txtEl.textContent || "").trim();

    row.classList.add("is-editing");
    txtEl.hidden = true;

    const inp = document.createElement("textarea");
    inp.rows = 1;
    inp.className = "mob-note-edit-input";
    inp.setAttribute("enterkeyhint", "done");
    inp.setAttribute("autocomplete", "off");
    inp.setAttribute("spellcheck", "false");
    inp.setAttribute("aria-label", "Görevi düzenle");
    inp.value = origText;
    mainEl.appendChild(inp);

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "mob-note-edit-save";
    saveBtn.setAttribute("aria-label", "Kaydet");
    saveBtn.title = "Kaydet";
    saveBtn.textContent = "✓";
    hostEl.appendChild(saveBtn);

    const autoSize = () => {
      inp.style.height = "auto";
      inp.style.height = Math.max(24, inp.scrollHeight) + "px";
    };

    let finished = false;
    const cleanup = () => {
      if (document.activeElement === inp) inp.blur();
      row.classList.remove("is-editing");
      txtEl.hidden = false;
      if (inp.parentNode) inp.remove();
      if (saveBtn.parentNode) saveBtn.remove();
    };
    const cancel = () => {
      if (finished) return;
      finished = true;
      cleanup();
    };
    const commit = () => {
      if (finished) return;
      finished = true;
      const val = String(inp.value || "").replace(/\s+/g, " ").trim();
      if (!val || val === origText) {
        cleanup();
        return;
      }
      const changed = updateCalDayItemText(calW, dayKey, itemId, val);
      cleanup();
      if (changed) {
        if (window.NHNative && typeof window.NHNative.haptic === "function") {
          window.NHNative.haptic("light");
        }
        if (typeof onSaved === "function") onSaved(val);
      }
    };

    inp.addEventListener("input", autoSize);
    inp.addEventListener("click", (e) => e.stopPropagation());
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    });
    inp.addEventListener("blur", () => {
      commit();
    });
    const preventBlur = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    saveBtn.addEventListener("pointerdown", preventBlur);
    saveBtn.addEventListener("mousedown", preventBlur);
    saveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      commit();
    });

    inp.focus();
    try {
      const endPos = inp.value.length;
      inp.setSelectionRange(endPos, endPos);
    } catch (_) {}
    autoSize();
    requestAnimationFrame(() => {
      try { inp.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (_) {}
    });
    return true;
  }

  function syncCalTextToItems(w, key, textVal) {
    if (!w) return;
    if (!w.calNoteItems) w.calNoteItems = {};
    const lines = String(textVal || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const prev = Array.isArray(w.calNoteItems[key]) ? w.calNoteItems[key] : [];
    const fallbackCat = (w.calNoteCats && w.calNoteCats[key]) || "";
    if (!lines.length) {
      delete w.calNoteItems[key];
      if (w.calNoteCats) delete w.calNoteCats[key];
      return;
    }
    const used = new Set();
    const matched = new Array(lines.length).fill(null);
    // 1. Önce birebir metin eşleşmesiyle mevcut öğelerin kategori/id'sini koru
    lines.forEach((line, i) => {
      const idx = prev.findIndex((p, pi) => !used.has(pi) && (p.text || "").trim() === line);
      if (idx !== -1) {
        used.add(idx);
        matched[i] = prev[idx];
      }
    });
    // 2. Kalan (düzenlenmiş) satırlar için yalnızca tek satır aynı pozisyonda değiştiyse onu koru
    w.calNoteItems[key] = lines.map((line, i) => {
      if (matched[i]) return Object.assign({}, matched[i], { text: line });
      const posCand = (lines.length === prev.length && !used.has(i)) ? prev[i] : null;
      if (posCand) {
        used.add(i);
        return Object.assign({}, posCand, { text: line });
      }
      return {
        id: "cn_" + Date.now().toString(36) + "_" + i + "_" + Math.random().toString(36).slice(2, 5),
        text: line,
        cat: prev.length === 0 ? fallbackCat : "",
      };
    });
  }

  const WEEKDAY_FULL_TR = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  let _cfpSearchQuery = "";
  let _cfpDragBar = null; // { fromKey, itemId }

  function buildCfpDayNotesHtml(w, key) {
    const items = getCalDayItems(w, key);
    if (!items.length) return "";
    const q = (_cfpSearchQuery || "").trim().toLocaleLowerCase("tr-TR");
    const MAX_VISIBLE = 3;
    const ordered = q
      ? items.slice().sort((a, b) => {
          const am = String(a.text || "").toLocaleLowerCase("tr-TR").includes(q) ? 0 : 1;
          const bm = String(b.text || "").toLocaleLowerCase("tr-TR").includes(q) ? 0 : 1;
          return am - bm;
        })
      : items;
    const visibleItems = ordered.slice(0, MAX_VISIBLE);
    const overflowCount = Math.max(0, ordered.length - MAX_VISIBLE);
    return (
      '<div class="cfp-notes-list">' +
      visibleItems.map((it) => {
        const isMatch = q ? String(it.text || "").toLocaleLowerCase("tr-TR").includes(q) : false;
        const col = getCalItemColor(it);
        return (
          '<div class="cfp-note' + (it.done ? " is-done" : "") + (isMatch ? " is-search-match" : "") + (col ? " has-color" : "") + '"' +
            (col ? ' style="--cal-item-color:' + col + '"' : '') +
            ' draggable="true"' +
            ' data-key="' + escapeHtml(key) + '"' +
            ' data-item-id="' + escapeHtml(it.id || "") + '"' +
            ' title="' + escapeHtml(it.text || "") + ' (Taşı: sürükle · Kopyala: Ctrl+Sürükle)">' +
            '<span class="cfp-note-dot"></span>' +
            '<span class="cfp-note-txt">' + escapeHtml(it.text) + '</span>' +
          '</div>'
        );
      }).join("") +
      (overflowCount > 0 ? '<div class="cfp-more-badge">+' + overflowCount + " daha</div>" : "") +
      "</div>"
    );
  }

  function moveCalBarToDay(w, fromKey, itemId, toKey) {
    if (!w || !fromKey || !toKey || fromKey === toKey) return;
    const fromItems = getCalDayItems(w, fromKey).slice();
    const idx = fromItems.findIndex((it) => it && it.id === itemId);
    if (idx === -1) return;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    const [moved] = fromItems.splice(idx, 1);
    const toItems = getCalDayItems(w, toKey).slice();
    toItems.push(moved);
    saveCalDayItems(w, fromKey, fromItems);
    saveCalDayItems(w, toKey, toItems);
    renderFullCalendar();
    const tp = toKey.split("-");
    showToast('"' + (moved.text || "Not") + '" → ' + tp[2] + " " + MONTH_NAMES[parseInt(tp[1], 10)] + " tarihine taşındı (Geri al: Ctrl+Z)");
  }

  function copyCalBarToDay(w, fromKey, itemId, toKey) {
    if (!w || !fromKey || !toKey || fromKey === toKey) return;
    const fromItems = getCalDayItems(w, fromKey);
    const src = fromItems.find((it) => it && it.id === itemId);
    if (!src) return;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    const toItems = getCalDayItems(w, toKey).slice();
    toItems.push({
      id: "cn_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
      text: src.text || "",
      done: !!src.done,
      color: getCalItemColor(src),
    });
    saveCalDayItems(w, toKey, toItems);
    renderFullCalendar();
    const tp = toKey.split("-");
    showToast('"' + (src.text || "Not") + '" → ' + tp[2] + " " + MONTH_NAMES[parseInt(tp[1], 10)] + " tarihine kopyalandı");
  }

  function openDayDetailPopover(w, key, anchorEl) {
    closeAnyPopover();
    const parts = key.split("-");
    const yNum = parseInt(parts[0], 10), mNum = parseInt(parts[1], 10), dNum = parseInt(parts[2], 10);
    const dtObj = new Date(yNum, mNum, dNum);
    const wdName = WEEKDAY_FULL_TR[(dtObj.getDay() + 6) % 7] || "";
    const dateLabel = dNum + " " + MONTH_NAMES[mNum] + " " + yNum;
    const hasExtra = !!(w.calExtras && String(w.calExtras[key] || "").trim());

    const pop = document.createElement("div");
    pop.className = "popover day-detail-panel";
    pop.innerHTML =
      '<div class="panel-header ddp-header">' +
        '<div class="ddp-head-title">' +
          '<span class="ddp-date-main">' + dateLabel + '</span>' +
          '<span class="ddp-date-sub">' + wdName + '</span>' +
        '</div>' +
        '<div class="ddp-head-actions">' +
          '<button type="button" class="ddp-extra-btn' + (hasExtra ? " has-extra" : "") + '" title="Bu günün detaylı ekstra notunu aç">ekstra</button>' +
          '<button class="panel-close-btn">' + ICON.close + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="day-detail-list"></div>' +
      '<div class="day-detail-add">' +
        '<div class="day-detail-input-row">' +
          '<button type="button" class="cal-color-dot ddp-new-color-btn" title="Yeni kayıt rengi"></button>' +
          '<input type="text" class="day-detail-new-input" placeholder="Yeni kayıt ekle... (Enter)">' +
          '<button type="button" class="day-detail-add-btn" title="Kayıt Ekle">+</button>' +
        '</div>' +
      '</div>';

    const rect = anchorEl.getBoundingClientRect();
    positionPopoverAt(pop, rect.left, rect.bottom + 6);
    pop.addEventListener("pointerdown", (e) => e.stopPropagation());
    pop.querySelector(".panel-close-btn").addEventListener("click", () => {
      if (typeof pop._cleanup === "function") pop._cleanup();
      pop.remove();
    });
    const extraBtn = pop.querySelector(".ddp-extra-btn");
    if (extraBtn) {
      extraBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        closeAnyPopover();
        if (document.body.classList.contains("mobile-ui-active") && window.NHMobile && typeof window.NHMobile.setTab === "function") {
          activeCalendarWidgetId = w.id;
          window.NHMobile.setTab("calendar");
        } else if (typeof currentActivePage !== "undefined" && currentActivePage !== "calendar") {
          if (typeof openFullCalendarFromWidget === "function") openFullCalendarFromWidget(w);
          else if (typeof switchPage === "function") switchPage("calendar");
        }
        openExtraPanel(w, key);
      });
    }

    const listEl = pop.querySelector(".day-detail-list");
    const newInput = pop.querySelector(".day-detail-new-input");
    const addBtn = pop.querySelector(".day-detail-add-btn");
    const newColorBtn = pop.querySelector(".ddp-new-color-btn");
    let pendingNewColor = "";
    if (newColorBtn) {
      newColorBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openCalColorPicker(newColorBtn, pendingNewColor, (hex) => {
          pendingNewColor = hex;
          newColorBtn.style.setProperty("--cal-item-color", hex || "");
          newColorBtn.classList.toggle("has-color", !!hex);
        });
      });
    }

    function reclampPopoverBounds() {
      const popH = pop.offsetHeight || 220;
      const popW = pop.offsetWidth || 300;
      let left = Math.max(10, Math.min(window.innerWidth - popW - 10, rect.left));
      let top = rect.bottom + 6;
      if (top + popH > window.innerHeight - 10) {
        const aboveTop = rect.top - popH - 6;
        top = aboveTop >= 10 ? aboveTop : Math.max(10, window.innerHeight - popH - 10);
      }
      pop.style.left = left + "px";
      pop.style.top = top + "px";
    }

    function renderItemsList() {
      const items = getCalDayItems(w, key).slice();
      listEl.innerHTML = "";
      if (!items.length) {
        listEl.innerHTML = '<div class="day-detail-empty">Bu gün için henüz kayıt yok</div>';
        reclampPopoverBounds();
        return;
      }
      items.forEach((it, idx) => {
        const row = document.createElement("div");
        row.className = "day-detail-item" + (it.done ? " is-done" : "");

        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.className = "ddi-done-chk";
        chk.checked = !!it.done;
        chk.title = "Tamamlandı olarak işaretle";
        chk.addEventListener("change", (e) => {
          e.stopPropagation();
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          items[idx] = Object.assign({}, items[idx], { done: chk.checked });
          saveCalDayItems(w, key, items);
          renderItemsList();
        });

        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "ddi-text-input";
        inp.value = it.text || "";
        let pushedEditUndo = false;
        inp.addEventListener("input", () => {
          if (!pushedEditUndo && typeof pushUndoSnapshot === "function") {
            pushUndoSnapshot();
            pushedEditUndo = true;
          }
          items[idx] = Object.assign({}, items[idx], { text: inp.value });
          saveCalDayItems(w, key, items);
        });
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            newInput.focus();
          }
        });

        const del = document.createElement("button");
        del.type = "button";
        del.className = "ddi-del-btn";
        del.title = "Sil";
        del.innerHTML = ICON.close;
        del.addEventListener("click", (e) => {
          e.stopPropagation();
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          const removed = items[idx];
          if (removed && Array.isArray(w.noteReminders)) {
            w.noteReminders = w.noteReminders.filter((r) => {
              if (!r) return false;
              if (removed.reminderId && r.id === removed.reminderId) return false;
              if (!removed.reminderId && removed.reminderTime && r.label === removed.text && r.time === removed.reminderTime) return false;
              return true;
            });
          }
          items.splice(idx, 1);
          saveCalDayItems(w, key, items);
          renderItemsList();
        });

        const itemCol = getCalItemColor(it);
        const colBtn = document.createElement("button");
        colBtn.type = "button";
        colBtn.className = "cal-color-dot ddi-color-btn" + (itemCol ? " has-color" : "");
        if (itemCol) colBtn.style.setProperty("--cal-item-color", itemCol);
        colBtn.title = "Renk kodu seç";
        colBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openCalColorPicker(colBtn, itemCol, (hex) => {
            if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
            items[idx] = Object.assign({}, items[idx], { color: hex });
            saveCalDayItems(w, key, items);
            renderItemsList();
          });
        });

        row.appendChild(chk);
        row.appendChild(colBtn);
        row.appendChild(inp);
        row.appendChild(del);
        row.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (it && it.id) openCalItemAlarmMenu(w, key, it.id, e.clientX, e.clientY, renderItemsList);
        });
        listEl.appendChild(row);
      });
      reclampPopoverBounds();
    }

    function addNewBar() {
      const txt = newInput.value.trim();
      if (!txt) return;
      if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      const items = getCalDayItems(w, key).slice();
      items.push({
        id: "cn_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
        text: txt,
        color: pendingNewColor || "",
      });
      saveCalDayItems(w, key, items);
      newInput.value = "";
      renderItemsList();
      newInput.focus();
    }

    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      addNewBar();
    });
    newInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addNewBar();
      }
    });

    renderItemsList();
    requestAnimationFrame(() => newInput.focus());
  }

  function wireCalendarWidget(el, w) {
    function rerenderSelf() {
      const oldWrap = el.querySelector(".cal-content");
      if (!oldWrap) return;
      oldWrap.outerHTML = buildCalendarHtml(w);
      wireCalendarWidget(el, w);
    }

    function wireInner() {
      const wrap = el.querySelector(".cal-content");
      if (!wrap) return;
      const srcW = getCalendarDataSource(w);

      // Kompakt / Şerit / Standart yüz: tıklandığında tam sayfa takvimi aç (sürükleme/boyutlandırma sonrası tetiklenmez)
      const previewFace = wrap.querySelector(".cal-preview-face");
      if (previewFace) {
        previewFace.addEventListener("click", (e) => {
          e.stopPropagation();
          if (el.dataset.justResized === "1" || el.dataset.justDragged === "1") return;
          openFullCalendarFromWidget(srcW || w);
        });
      }

      // Genişletilmiş aylık takvim + gündem yüzü etkileşimleri (boş alanlardan sürüklemeye izin ver)
      const expFace = wrap.querySelector(".cal-expanded-face");
      if (!expFace) return;
      expFace.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button, input, label, .cal-w-cell")) e.stopPropagation();
      });

      const prevBtn = expFace.querySelector(".cal-w-prev");
      const nextBtn = expFace.querySelector(".cal-w-next");
      const todayBtn = expFace.querySelector(".cal-w-today-btn");
      const openFullBtns = expFace.querySelectorAll(".cal-w-open-full, .cal-w-agenda-open");

      const shiftMonth = (delta) => {
        const now = new Date();
        const curY = Number.isFinite(w._calWidgetYear) ? w._calWidgetYear : now.getFullYear();
        const curM = Number.isFinite(w._calWidgetMonth) ? w._calWidgetMonth : now.getMonth();
        const d = new Date(curY, curM + delta, 1);
        w._calWidgetYear = d.getFullYear();
        w._calWidgetMonth = d.getMonth();
        rerenderSelf();
      };

      if (prevBtn) prevBtn.addEventListener("click", (e) => { e.stopPropagation(); shiftMonth(-1); });
      if (nextBtn) nextBtn.addEventListener("click", (e) => { e.stopPropagation(); shiftMonth(1); });
      if (todayBtn) {
        todayBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const now = new Date();
          w._calWidgetYear = now.getFullYear();
          w._calWidgetMonth = now.getMonth();
          w._calWidgetSelectedKey = todayCalKey();
          rerenderSelf();
        });
      }
      openFullBtns.forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          openFullCalendarFromWidget(srcW || w);
        });
      });

      // Gün hücreleri: geniş modda gündemi değiştir, orta modda gün detay popover'ını aç
      expFace.querySelectorAll(".cal-w-cell[data-key]").forEach((cell) => {
        cell.addEventListener("click", (e) => {
          e.stopPropagation();
          const key = cell.dataset.key;
          if (!key) return;
          w._calWidgetSelectedKey = key;
          const agendaPane = expFace.querySelector(".cal-w-agenda-pane");
          const isAgendaVisible = agendaPane && getComputedStyle(agendaPane).display !== "none";
          rerenderSelf();
          if (!isAgendaVisible && typeof openDayDetailPopover === "function") {
            const newCell = el.querySelector('.cal-w-cell[data-key="' + key + '"]');
            openDayDetailPopover(srcW || w, key, newCell || el);
          }
        });
      });

      // Gündem listesindeki checkbox'lar
      expFace.querySelectorAll(".cal-w-agenda-chk").forEach((chk) => {
        chk.addEventListener("change", (e) => {
          e.stopPropagation();
          const row = chk.closest(".cal-w-agenda-item");
          const itemId = row && row.dataset.itemId;
          const key = wrap.dataset.calKey || todayCalKey();
          const items = getCalDayItems(srcW, key).slice();
          const target = items.find((it) => it && it.id === itemId);
          if (target) {
            target.done = !!chk.checked;
            if (row) row.classList.toggle("is-done", target.done);
            saveCalDayItems(srcW, key, items, { skipCalWidgetId: w.id });
          }
        });
      });

      // Gündem notuna sağ tık -> Alarm ekle / düzenle
      expFace.querySelectorAll(".cal-w-agenda-item").forEach((row) => {
        row.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const itemId = row.dataset.itemId;
          const key = wrap.dataset.calKey || todayCalKey();
          if (itemId) openCalItemAlarmMenu(srcW || w, key, itemId, e.clientX, e.clientY, rerenderSelf);
        });
      });

      // Gündeme hızlı plan ekleme
      const inp = expFace.querySelector(".cal-w-agenda-inp");
      const addBtn = expFace.querySelector(".cal-w-agenda-btn");
      const commitQuickAdd = () => {
        if (!inp) return;
        const txt = String(inp.value || "").trim();
        if (!txt) return;
        const key = wrap.dataset.calKey || todayCalKey();
        const items = getCalDayItems(srcW, key).slice();
        items.push({
          id: "cn_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
          text: txt,
          done: false,
        });
        inp.value = "";
        saveCalDayItems(srcW, key, items);
      };
      if (addBtn) addBtn.addEventListener("click", (e) => { e.stopPropagation(); commitQuickAdd(); });
      if (inp) {
        inp.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); commitQuickAdd(); }
        });
      }
    }
    wireInner();
  }

  /* ================= Takvim Notu Sağ Tık Alarm Menüsü ================= */
  function openCalItemAlarmMenu(calW, dayKey, itemId, clientX, clientY, onSaved) {
    const existing = document.getElementById("cal-item-alarm-pop");
    if (existing) existing.remove();
    if (!calW || !dayKey || !itemId) return;

    const items = getCalDayItems(calW, dayKey).slice();
    const target = items.find((it) => it && it.id === itemId);
    if (!target) return;

    const activeRems = Array.isArray(calW.noteReminders)
      ? calW.noteReminders.filter((r) => r && r.enabled && !r.fired)
      : [];
    const currentRem = target.reminderId
      ? activeRems.find((r) => r.id === target.reminderId)
      : (target.reminderTime ? activeRems.find((r) => r.time === target.reminderTime && r.label === target.text) : null);
    const curTime = currentRem ? (currentRem.time || "") : "";

    const pad2 = (n) => String(n).padStart(2, "0");
    const defD = new Date(Date.now() + 30 * 60000);
    const defaultTime = curTime || (pad2(defD.getHours()) + ":" + pad2(defD.getMinutes()));

    const pop = document.createElement("div");
    pop.id = "cal-item-alarm-pop";
    pop.className = "cal-item-alarm-pop";
    pop.innerHTML =
      '<div class="ciap-head">' +
        '<span class="ciap-title">' + (ICON.bell ? '<span class="ciap-ico">' + ICON.bell + "</span>" : "") + "<span>" + (curTime ? "Alarmı Düzenle" : "Alarm Ekle") + "</span></span>" +
        '<button type="button" class="ciap-close" title="Kapat">×</button>' +
      "</div>" +
      '<div class="ciap-note">' + escapeHtml((target.text || "").slice(0, 64)) + "</div>" +
      '<div class="ciap-presets">' +
        '<button type="button" class="ciap-chip" data-rel="15">+15 dk</button>' +
        '<button type="button" class="ciap-chip" data-rel="60">+1 sa</button>' +
        '<button type="button" class="ciap-chip" data-hm="09:00">09:00</button>' +
        '<button type="button" class="ciap-chip" data-hm="14:00">14:00</button>' +
        '<button type="button" class="ciap-chip" data-hm="20:00">20:00</button>' +
      "</div>" +
      '<div class="ciap-row">' +
        '<input type="time" class="ciap-time" value="' + escapeHtml(defaultTime) + '">' +
        '<button type="button" class="ciap-save">Kaydet</button>' +
        (curTime ? '<button type="button" class="ciap-clear" title="Alarmı kaldır">Sil</button>' : "") +
      "</div>";

    document.body.appendChild(pop);

    // Viewport içinde konumlandır
    const pw = pop.offsetWidth || 248;
    const ph = pop.offsetHeight || 152;
    const left = Math.max(8, Math.min(window.innerWidth - pw - 8, (clientX || 120)));
    const top = Math.max(8, Math.min(window.innerHeight - ph - 8, (clientY || 120)));
    pop.style.left = left + "px";
    pop.style.top = top + "px";

    const closePop = () => {
      document.removeEventListener("pointerdown", onOutside, true);
      document.removeEventListener("keydown", onKey, true);
      if (pop.parentNode) pop.remove();
    };
    const onOutside = (ev) => { if (!pop.contains(ev.target)) closePop(); };
    const onKey = (ev) => { if (ev.key === "Escape") { ev.stopPropagation(); closePop(); } };
    setTimeout(() => {
      document.addEventListener("pointerdown", onOutside, true);
      document.addEventListener("keydown", onKey, true);
    }, 0);

    ["pointerdown", "mousedown", "click", "contextmenu"].forEach((ev) => {
      pop.addEventListener(ev, (e) => e.stopPropagation());
    });

    const saveAlarmTime = (hhmm) => {
      if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) return;
      const [hh, mm] = hhmm.split(":").map((n) => parseInt(n, 10));
      const parts = String(dayKey).split("-");
      const now = new Date();
      const y = parseInt(parts[0], 10) || now.getFullYear();
      const m = Number.isFinite(parseInt(parts[1], 10)) ? parseInt(parts[1], 10) : now.getMonth();
      const d = parseInt(parts[2], 10) || now.getDate();
      let targetAt = new Date(y, m, d, hh, mm, 0, 0).getTime();
      if (dayKey === todayCalKey() && targetAt <= Date.now()) {
        targetAt += 86400000;
      }

      if (!Array.isArray(calW.noteReminders)) calW.noteReminders = [];
      if (target.reminderId) {
        calW.noteReminders = calW.noteReminders.filter((r) => r && r.id !== target.reminderId);
      }
      const remId = typeof uid === "function" ? uid("nrem") : ("nrem_" + Date.now());
      const normHm = pad2(hh) + ":" + pad2(mm);
      target.reminderId = remId;
      target.reminderTime = normHm;
      calW.noteReminders.unshift({
        id: remId,
        targetAt,
        time: normHm,
        label: target.text || "Takvim Notu",
        enabled: true,
        fired: false,
      });

      saveCalDayItems(calW, dayKey, items);
      if (typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
      if (window.NHNative) {
        if (typeof window.NHNative.ensureNotificationPermission === "function") window.NHNative.ensureNotificationPermission();
        if (typeof window.NHNative.scheduleNotificationSync === "function") window.NHNative.scheduleNotificationSync();
      }
      if (typeof showToast === "function") showToast("Hatırlatıcı kuruldu · " + normHm);
      closePop();
      if (typeof onSaved === "function") onSaved();
    };

    const clearAlarm = () => {
      if (Array.isArray(calW.noteReminders)) {
        calW.noteReminders = calW.noteReminders.filter((r) => {
          if (!r) return false;
          if (target.reminderId && r.id === target.reminderId) return false;
          if (!target.reminderId && target.reminderTime && r.time === target.reminderTime && r.label === target.text) return false;
          return true;
        });
      }
      delete target.reminderId;
      delete target.reminderTime;
      saveCalDayItems(calW, dayKey, items);
      if (typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
      if (window.NHNative && typeof window.NHNative.scheduleNotificationSync === "function") {
        window.NHNative.scheduleNotificationSync();
      }
      if (typeof showToast === "function") showToast("Hatırlatıcı kaldırıldı");
      closePop();
      if (typeof onSaved === "function") onSaved();
    };

    const timeInp = pop.querySelector(".ciap-time");
    pop.querySelector(".ciap-close").addEventListener("click", closePop);
    pop.querySelector(".ciap-save").addEventListener("click", () => saveAlarmTime(timeInp && timeInp.value));
    const clrBtn = pop.querySelector(".ciap-clear");
    if (clrBtn) clrBtn.addEventListener("click", clearAlarm);
    if (timeInp) {
      timeInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); saveAlarmTime(timeInp.value); }
      });
    }
    pop.querySelectorAll(".ciap-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        if (chip.dataset.rel) {
          const mins = parseInt(chip.dataset.rel, 10) || 15;
          const dt = new Date(Date.now() + mins * 60000);
          saveAlarmTime(pad2(dt.getHours()) + ":" + pad2(dt.getMinutes()));
        } else if (chip.dataset.hm) {
          saveAlarmTime(chip.dataset.hm);
        }
      });
    });
  }

  /* ================= Sayfa geçiş sistemi (ana ekran / takvim) ================= */
  let activeCalendarWidgetId = null;
  function getPrimaryCalendarWidget() {
    const hasCalData = (x) => x && (
      (x.calNotes && Object.keys(x.calNotes).length > 0) ||
      (x.calExtras && Object.keys(x.calExtras).length > 0) ||
      (x.calNoteItems && Object.keys(x.calNoteItems).length > 0)
    );
    let w = activeCalendarWidgetId ? state.widgets.find((x) => x.id === activeCalendarWidgetId && x.type === "calendar") : null;
    if (!w) w = state.widgets.find((x) => x.type === "calendar" && !x.hidden && hasCalData(x));
    if (!w) w = state.widgets.find((x) => x.type === "calendar" && hasCalData(x));
    if (!w) w = state.widgets.find((x) => x.type === "calendar" && !x.hidden);
    if (!w) w = state.widgets.find((x) => x.type === "calendar");
    if (!w) {
      w = makeWidget({
        x: 0, y: 0, type: "calendar", title: "Takvim", emoji: "calendar",
        w: 220, h: 150,
        calYear: new Date().getFullYear(),
        calMonth: new Date().getMonth(),
        calNotes: {},
        calExtras: {},
        calNoteCats: {},
        calCategories: DEFAULT_CAL_CATEGORIES.slice(),
        calCatHidden: [],
        calViewMode: "month",
      });
      w.hidden = true;
      state.widgets.push(w);
      scheduleSave();
    }
    if (!w.calCategories || !w.calCategories.length) w.calCategories = DEFAULT_CAL_CATEGORIES.slice();
    if (!w.calCatHidden) w.calCatHidden = [];
    if (!w.calNoteCats) w.calNoteCats = {};
    if (!w.calViewMode) w.calViewMode = "month";
    return w;
  }

  function todayCalKey() {
    const now = new Date();
    return now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
  }
  function wireCfpDraggableBars(container) {
    if (!container) return;
    const grid = document.getElementById("cfp-grid");
    container.querySelectorAll(".cfp-note[draggable='true']").forEach((bar) => {
      bar.addEventListener("dragstart", (e) => {
        _cfpDragBar = { fromKey: bar.dataset.key, itemId: bar.dataset.itemId };
        bar.classList.add("is-dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "copyMove";
          e.dataTransfer.setData("text/plain", bar.dataset.itemId || "");
        }
      });
      bar.addEventListener("dragend", () => {
        _cfpDragBar = null;
        bar.classList.remove("is-dragging");
        if (grid) grid.querySelectorAll(".cfp-cell.cfp-drop-over").forEach((c) => c.classList.remove("cfp-drop-over"));
      });
    });
  }

  function refreshCfpCellNote(w, key) {
    if (w && w.calViewMode === "week" && typeof currentActivePage !== "undefined" && currentActivePage === "calendar") {
      renderFullCalendar();
      return;
    }
    const cell = document.querySelector('.cfp-cell[data-key="' + key + '"]');
    if (!cell) return;
    cell.querySelectorAll(".cfp-notes-list, .cfp-note").forEach((el) => el.remove());
    const html = buildCfpDayNotesHtml(w, key);
    const hasItems = !!html;
    const parts = key.split("-");
    const miniCell = document.querySelector('#cfp-mini-grid .cfp-mini-cell[data-day="' + parts[2] + '"]');
    if (miniCell && w.calYear === parseInt(parts[0], 10) && w.calMonth === parseInt(parts[1], 10)) {
      miniCell.classList.toggle("has-note", hasItems);
    }
    if (!html) return;
    const temp = document.createElement("div");
    temp.innerHTML = html;
    const listEl = temp.firstElementChild;
    const anchor = cell.querySelector(".cfp-habit-dots");
    if (anchor) cell.insertBefore(listEl, anchor);
    else cell.appendChild(listEl);
    wireCfpDraggableBars(listEl);
  }
  let mobSelectedCalKey = null;

  function renderMobileCalAgenda(w, key) {
    if (!w) return;
    const host = document.querySelector("#page-calendar .cfp-today-notes");
    if (!host) return;
    const tKey = todayCalKey();
    const activeKey = key || mobSelectedCalKey || tKey;
    mobSelectedCalKey = activeKey;

    let agEl = document.getElementById("mob-cal-day-agenda");
    if (!agEl) {
      agEl = document.createElement("div");
      agEl.id = "mob-cal-day-agenda";
      host.appendChild(agEl);
    }

    const kp = String(activeKey).split("-");
    const mIdx = parseInt(kp[1], 10);
    const dayLabel = (kp[2] || "") + " " + (MONTH_NAMES[mIdx] || "") + (activeKey === tKey ? " (Bugün)" : "");
    const items = getCalDayItems(w, activeKey);
    const openCount = items.filter((it) => it && !it.done).length;
    const badgeTxt = items.length ? (openCount > 0 ? openCount + " açık" : "Tamam ✓") : "0 kayıt";

    const rowsHtml = items.length
      ? items.map((it) => {
          const hasRem = !!(it.rem && it.rem.timeStr);
          const itemCol = getCalItemColor(it);
          const bellSvg = (typeof ICON !== "undefined" && ICON.bell) ? ICON.bell : '<svg class="ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5a4 4 0 0 1 8 0c0 2.7 1.2 4 1.7 4.5H2.3C2.8 10.5 4 9.2 4 6.5"/><path d="M6.7 13a1.5 1.5 0 0 0 2.6 0"/></svg>';
          return (
            '<div class="mob-cal-ag-row' + (it.done ? " is-done" : "") + (itemCol ? " has-color" : "") + '"' + (itemCol ? ' style="--cal-item-color:' + itemCol + '"' : '') + ' data-item-id="' + escapeHtml(it.id || "") + '">' +
              '<div class="mob-note-main">' +
                '<label class="mob-note-chk-wrap"><input type="checkbox" class="mob-note-chk"' + (it.done ? " checked" : "") + "></label>" +
                '<button type="button" class="cal-color-dot mob-cal-color-btn' + (itemCol ? " has-color" : "") + '"' + (itemCol ? ' style="--cal-item-color:' + itemCol + '"' : '') + ' data-item-id="' + escapeHtml(it.id || "") + '" title="Renk kodu"></button>' +
                '<span class="mob-note-txt" role="button" tabindex="0">' + escapeHtml(it.text || "") + "</span>" +
              "</div>" +
              '<button type="button" class="mob-note-rem-btn' + (hasRem ? " has-time" : "") + '" data-item-id="' + escapeHtml(it.id || "") + '" title="Alarm / Hatırlatma">' +
                bellSvg +
                (hasRem ? "<span>" + escapeHtml(it.rem.timeStr) + "</span>" : "") +
              "</button>" +
              '<button type="button" class="mob-note-del" data-item-id="' + escapeHtml(it.id || "") + '" title="Sil">×</button>' +
            "</div>"
          );
        }).join("")
      : '<div class="mob-cal-ag-empty">Bu gün için not veya görev yok.</div>';

    agEl.innerHTML =
      '<div class="mob-cal-ag-head">' +
        '<div class="mob-cal-ag-title-wrap">' +
          '<span class="mob-cal-ag-title">' + escapeHtml(dayLabel) + "</span>" +
          '<span class="mob-cal-ag-count">' + escapeHtml(badgeTxt) + "</span>" +
        "</div>" +
        '<button type="button" class="mob-cal-ag-extra">Ekstra</button>' +
      "</div>" +
      '<div class="mob-cal-ag-list">' + rowsHtml + "</div>" +
      '<div class="mob-cal-ag-add">' +
        '<button type="button" class="cal-color-dot mob-cal-new-color-btn" title="Yeni kayıt rengi"></button>' +
        '<input type="text" class="mob-cal-ag-input" placeholder="Bu güne görev veya not ekle...">' +
        '<button type="button" class="mob-cal-ag-add-btn">Ekle</button>' +
      "</div>";

    const extraBtn = agEl.querySelector(".mob-cal-ag-extra");
    if (extraBtn) extraBtn.addEventListener("click", () => openExtraPanel(w, activeKey));

    agEl.querySelectorAll(".mob-cal-ag-row").forEach((row) => {
      const itemId = row.dataset.itemId;
      const mainEl = row.querySelector(".mob-note-main");
      const txtEl = row.querySelector(".mob-note-txt");
      const openAgendaEdit = () => {
        if (!itemId) return;
        startInlineMobileTaskEdit(row, w, activeKey, itemId, () => {
          renderFullCalendar();
          if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
        });
      };
      if (mainEl) {
        mainEl.addEventListener("click", (ev) => {
          if (ev.target.closest(".mob-note-chk-wrap, .mob-note-chk, .mob-cal-color-btn, .mob-note-edit-input, .mob-note-edit-save")) return;
          openAgendaEdit();
        });
      }
      const mobColBtn = row.querySelector(".mob-cal-color-btn");
      if (mobColBtn) {
        mobColBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const list = getCalDayItems(w, activeKey).slice();
          const target = list.find((it) => it && it.id === itemId);
          if (!target) return;
          openCalColorPicker(mobColBtn, getCalItemColor(target), (hex) => {
            target.color = hex;
            saveCalDayItems(w, activeKey, list);
            renderFullCalendar();
            if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
          });
        });
      }
      if (txtEl) {
        txtEl.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            openAgendaEdit();
          }
        });
      }
      const chk = row.querySelector(".mob-note-chk");
      if (chk) {
        chk.addEventListener("change", () => {
          const list = getCalDayItems(w, activeKey).slice();
          const target = list.find((it) => it && it.id === itemId);
          if (!target) return;
          target.done = !!chk.checked;
          saveCalDayItems(w, activeKey, list);
          renderFullCalendar();
          if (target.done && typeof window.NHPulseCheckbox === "function") {
            const agRows = document.querySelectorAll("#mob-cal-day-agenda .mob-cal-ag-row");
            for (let i = 0; i < agRows.length; i++) {
              if (agRows[i].dataset.itemId === itemId) {
                const cb = agRows[i].querySelector(".mob-note-chk");
                if (cb) window.NHPulseCheckbox(cb);
                break;
              }
            }
          }
          if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
        });
      }
      const remBtn = row.querySelector(".mob-note-rem-btn");
      if (remBtn) {
        remBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const r = remBtn.getBoundingClientRect();
          openCalItemAlarmMenu(w, activeKey, itemId, r.left, r.bottom + 4, () => {
            renderFullCalendar();
            if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
          });
        });
      }
      const delBtn = row.querySelector(".mob-note-del");
      if (delBtn) {
        delBtn.addEventListener("click", () => {
          const next = getCalDayItems(w, activeKey).filter((it) => it && it.id !== itemId);
          saveCalDayItems(w, activeKey, next);
          renderFullCalendar();
          if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
        });
      }
    });

    const addInp = agEl.querySelector(".mob-cal-ag-input");
    const addBtn = agEl.querySelector(".mob-cal-ag-add-btn");
    const mobNewColBtn = agEl.querySelector(".mob-cal-new-color-btn");
    let mobPendingCol = "";
    if (mobNewColBtn) {
      mobNewColBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        openCalColorPicker(mobNewColBtn, mobPendingCol, (hex) => {
          mobPendingCol = hex;
          mobNewColBtn.style.setProperty("--cal-item-color", hex || "");
          mobNewColBtn.classList.toggle("has-color", !!hex);
        });
      });
    }
    const submitAdd = () => {
      if (!addInp) return;
      const val = addInp.value.trim();
      if (!val) return;
      const list = getCalDayItems(w, activeKey).slice();
      list.push({
        id: "cn_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
        text: val,
        done: false,
        color: mobPendingCol || "",
      });
      saveCalDayItems(w, activeKey, list);
      renderFullCalendar();
      if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
    };
    if (addBtn) addBtn.addEventListener("click", submitAdd);
    if (addInp) {
      addInp.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          submitAdd();
        }
      });
    }
  }

  function renderCfpTodayNotes() {
    const w = getPrimaryCalendarWidget();
    const key = todayCalKey();
    const now = new Date();
    const head = document.getElementById("cfp-today-notes-head");
    if (head) head.innerHTML = '<span class="pfx">~/</span>bugün — ' + now.getDate() + " " + MONTH_NAMES[now.getMonth()];
    const ta = document.getElementById("cfp-today-notes-textarea");
    if (ta) {
      ta.dataset.key = key;
      if (document.activeElement !== ta) ta.value = (w.calNotes && w.calNotes[key]) || "";
    }
    renderMobileCalAgenda(w, mobSelectedCalKey || key);
  }
  function htmlToPlainTextWithBreaks(html) {
    if (!html) return "";
    const s = String(html)
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<(?:div|p)(?:\s[^>]*)?>/gi, "\n")
      .replace(/<\/(?:div|p)>/gi, "\n")
      .replace(/<[^>]+>/g, "");
    const doc = new DOMParser().parseFromString(s, "text/html");
    return (doc.body.textContent || "").replace(/\n{2,}/g, "\n").trim();
  }

  function syncCalTodayToTodayWidgets(plainText) {
    const html = escapeHtml(plainText || "").replace(/\n/g, "<br>");
    const tk = todayCalKey();
    const todayWidgets = (state.widgets || []).filter((x) => x.type === "today");
    todayWidgets.forEach((tw) => {
      tw.content = html;
      tw.todayDateKey = tk;
      const el = getWidgetEl(tw.id);
      if (el) {
        const noteEl = el.querySelector(".today-note");
        if (noteEl && document.activeElement !== noteEl) {
          noteEl.innerHTML = html;
        }
      }
    });
  }

  function addNoteToTodayWidgets(text) {
    const safeText = escapeHtml(text);
    const tk = todayCalKey();
    const todayWidgets = (state.widgets || []).filter((x) => x.type === "today");
    todayWidgets.forEach((tw) => {
      if (tw.todayDateKey && tw.todayDateKey !== tk) tw.content = "";
      tw.todayDateKey = tk;
      const raw = (tw.content || "").replace(/<br\s*\/?>/gi, "").trim();
      const isPlaceholder = !raw ||
        raw === "Odaklanılacak ana hedefleri buraya not düşebilirsin." ||
        raw === "<p>Odaklanılacak ana hedefleri buraya not düşebilirsin.</p>" ||
        raw === "<div>Odaklanılacak ana hedefleri buraya not düşebilirsin.</div>";
      if (isPlaceholder) {
        tw.content = safeText;
      } else {
        const curRaw = (tw.content || "").trim();
        if (curRaw.endsWith("</div>") || curRaw.endsWith("</p>")) {
          tw.content = curRaw + "<div>" + safeText + "</div>";
        } else {
          tw.content = curRaw + "<br>" + safeText;
        }
      }
      const el = getWidgetEl(tw.id);
      if (el) {
        const noteEl = el.querySelector(".today-note");
        if (noteEl) {
          noteEl.innerHTML = tw.content;
        } else if (el._todayRerender) {
          el._todayRerender();
        }
      }
    });
  }

  function wireCfpTodayNotes() {
    const ta = document.getElementById("cfp-today-notes-textarea");
    if (!ta) return;
    ta.addEventListener("pointerdown", (e) => e.stopPropagation());
    ta.addEventListener("input", () => {
      const w = getPrimaryCalendarWidget();
      const key = ta.dataset.key || todayCalKey();
      if (!w.calNotes) w.calNotes = {};
      w.calNotes[key] = ta.value;
      syncCalTextToItems(w, key, ta.value);
      syncCalNoteTimesForKey(w, key, ta.value);
      scheduleSave();
      refreshCfpCellNote(w, key);
      if (typeof refreshAllCalendarWidgets === "function") refreshAllCalendarWidgets();
      if (key === todayCalKey()) {
        syncCalTodayToTodayWidgets(ta.value);
        if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
      }
    });
  }
  function formatNowHM() {
    const d = new Date();
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function syncCalNoteTimesForKey(w, key, textVal) {
    if (!w) return;
    if (!w.calNoteTimes) w.calNoteTimes = {};
    if (!w._calPrevLinesByKey) w._calPrevLinesByKey = {};
    const lines = String(textVal || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const prevTimes = Array.isArray(w.calNoteTimes[key]) ? w.calNoteTimes[key].slice() : [];
    const prevLines = Array.isArray(w._calPrevLinesByKey[key]) ? w._calPrevLinesByKey[key] : [];
    const nowHM = formatNowHM();
    const used = new Set();
    const nextTimes = lines.map((line, i) => {
      const matchIdx = prevLines.findIndex((pl, pi) => !used.has(pi) && pl === line);
      if (matchIdx !== -1 && prevTimes[matchIdx] !== undefined) {
        used.add(matchIdx);
        return prevTimes[matchIdx];
      }
      if (lines.length === prevLines.length && !used.has(i) && prevTimes[i] !== undefined) {
        used.add(i);
        return prevTimes[i];
      }
      return nowHM;
    });
    w.calNoteTimes[key] = nextTimes;
    w._calPrevLinesByKey[key] = lines.slice();
  }

  function isDiscChatLockedNow() {
    if (typeof screenLockApplies === "function") {
      return screenLockApplies(typeof autoHiddenByIdle !== "undefined" ? autoHiddenByIdle : false);
    }
    return !!(state.screenLock && state.screenLock.hash && !overdriveOn);
  }

  function renderDiscChatHistory() {
    const histEl = document.getElementById("disc-chat-history");
    if (!histEl) return;
    if (isDiscChatLockedNow()) {
      histEl.innerHTML = "";
      return;
    }
    const w = getPrimaryCalendarWidget();
    const key = todayCalKey();
    const raw = (w && w.calNotes && w.calNotes[key]) || "";
    const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const times = (w && w.calNoteTimes && Array.isArray(w.calNoteTimes[key])) ? w.calNoteTimes[key] : [];
    if (!lines.length) {
      histEl.innerHTML = '<div class="disc-chat-msg is-system"><span class="dcm-tag"><span class="dcm-id">SYS</span><span class="dcm-sep">//</span><span class="dcm-time">IDLE</span></span> <span class="dcm-txt">kayıt hazır — mesaj bekleniyor...</span></div>';
      return;
    }
    const startIdx = Math.max(0, lines.length - 6);
    const recent = lines.slice(startIdx);
    histEl.innerHTML = recent.map((line, i) => {
      const absIdx = startIdx + i;
      const numStr = String(absIdx + 1).padStart(2, "0");
      const timeStr = times[absIdx] || "";
      const tagHtml = timeStr
        ? '<span class="dcm-id">LOG#' + numStr + '</span><span class="dcm-sep">//</span><span class="dcm-time">' + escapeHtml(timeStr) + '</span>'
        : '<span class="dcm-id">LOG#' + numStr + '</span>';
      return '<div class="disc-chat-msg"><span class="dcm-tag">' + tagHtml + '</span><span class="dcm-txt">' + escapeHtml(line) + '</span></div>';
    }).join("");
    histEl.scrollTop = histEl.scrollHeight;
  }

  // Gizli ekrandaki hızlı not kutusu: Enter -> bugünün notuna yeni satır olarak eklenir
  function wireDiscQuickNote() {
    const inp = document.getElementById("disc-quicknote");
    const chatBox = document.getElementById("disc-chat-box");
    if (!inp) return;
    if (chatBox) {
      ["pointerdown", "mousedown", "click", "keyup"].forEach((evt) => chatBox.addEventListener(evt, (e) => e.stopPropagation()));
    } else {
      ["pointerdown", "mousedown", "click", "keyup"].forEach((evt) => inp.addEventListener(evt, (e) => e.stopPropagation()));
    }
    renderDiscChatHistory();
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { inp.blur(); requestExitInvisible(); return; }
      if (e.key !== "Enter" || e.isComposing) return;
      e.preventDefault();
      if (isDiscChatLockedNow()) return;
      const text = inp.value.trim();
      if (!text) return;
      const w = getPrimaryCalendarWidget();
      const key = todayCalKey();
      if (!w.calNotes) w.calNotes = {};
      if (!w.calNoteTimes) w.calNoteTimes = {};
      const curLines = (w.calNotes[key] || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const curTimes = Array.isArray(w.calNoteTimes[key]) ? w.calNoteTimes[key].slice(0, curLines.length) : [];
      while (curTimes.length < curLines.length) curTimes.push("");
      curTimes.push(formatNowHM());
      w.calNoteTimes[key] = curTimes;
      const cur = (w.calNotes[key] || "").replace(/\n+$/, "");
      w.calNotes[key] = cur ? cur + "\n" + text : text;
      syncCalTextToItems(w, key, w.calNotes[key]);
      scheduleSave();
      refreshCfpCellNote(w, key);
      if (typeof refreshAllCalendarWidgets === "function") refreshAllCalendarWidgets();
      renderCfpTodayNotes();
      addNoteToTodayWidgets(text);
      renderDiscChatHistory();
      if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
      inp.value = "";
      inp.classList.add("sent");
      setTimeout(() => inp.classList.remove("sent"), 350);
    });
  }
  function refreshCalendarIfOpen() {
    if (typeof currentActivePage !== "undefined" && currentActivePage === "calendar") renderFullCalendar();
  }
  let cfpLastKnownDayKey = null;
  function checkCalendarDayRollover() {
    const key = todayCalKey();
    if (cfpLastKnownDayKey === null) { cfpLastKnownDayKey = key; return; }
    if (key !== cfpLastKnownDayKey) {
      cfpLastKnownDayKey = key;
      if (typeof currentActivePage !== "undefined" && currentActivePage === "calendar") renderFullCalendar();
      renderCfpTodayNotes();
      renderDiscChatHistory();
      if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
      (state.widgets || []).forEach((w) => {
        const el = getWidgetEl(w.id);
        if (!el) return;
        if (w.type === "today" && el._todayRerender) el._todayRerender();
        else if (w.type === "habit" && el._habitRerender) el._habitRerender();
        else if (w.type === "money" && el._moneyRerender) el._moneyRerender();
        else if (w.type === "weather" && el._weatherRefresh) el._weatherRefresh(false);
        else if (w.type === "calendar") {
          const oldWrap = el.querySelector(".cal-content");
          if (oldWrap) {
            oldWrap.outerHTML = buildCalendarHtml(w);
            wireCalendarWidget(el, w);
          }
        }
      });
    }
  }

  function catColor(w, catId) {
    const cat = (w.calCategories || []).find((c) => c.id === catId);
    return cat ? cat.color : null;
  }

  function renderCategoryList(w) {
    const list = document.getElementById("cfp-cat-list");
    if (!list) return;
    const cats = w.calCategories || DEFAULT_CAL_CATEGORIES;
    const hidden = w.calCatHidden || [];
    list.innerHTML = cats.map((c) =>
      '<label class="cfp-cat-item">' +
        '<input type="checkbox" class="cfp-cat-checkbox" data-cat="' + c.id + '"' + (hidden.indexOf(c.id) === -1 ? " checked" : "") + '>' +
        '<span class="dot" style="background:' + c.color + '"></span>' +
        '<span class="cat-name">' + escapeHtml(c.name) + "</span>" +
      "</label>"
    ).join("");
    list.querySelectorAll(".cfp-cat-checkbox").forEach((cb) => {
      cb.addEventListener("change", () => {
        const catId = cb.dataset.cat;
        if (!w.calCatHidden) w.calCatHidden = [];
        const idx = w.calCatHidden.indexOf(catId);
        if (cb.checked && idx !== -1) w.calCatHidden.splice(idx, 1);
        else if (!cb.checked && idx === -1) w.calCatHidden.push(catId);
        scheduleSave();
        document.querySelectorAll('.cfp-note[data-cat="' + catId + '"]').forEach((note) => {
          note.style.display = cb.checked ? "" : "none";
        });
        if (catId === "aliskanlik") {
          document.querySelectorAll(".cfp-habit-dots").forEach((dots) => {
            dots.style.display = cb.checked ? "" : "none";
          });
        }
      });
    });
  }

  function renderMiniCalendar(w, year, month, startWeekday, daysInMonth, today, isCurrentMonth, grid) {
    document.getElementById("cfp-mini-head").textContent = MONTH_NAMES[month] + " " + year;
    let miniHtml = "";
    for (let i = 0; i < startWeekday; i++) miniHtml += '<div class="cfp-mini-cell blank"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday = isCurrentMonth && today.getDate() === d;
      const miniWeekdayIdx = (startWeekday + (d - 1)) % 7;
      const miniIsWeekend = miniWeekdayIdx === 5 || miniWeekdayIdx === 6;
      const key = year + "-" + month + "-" + d;
      const hasNote = getCalDayItems(w, key).length > 0;
      miniHtml += '<div class="cfp-mini-cell' + (isToday ? " today" : "") + (miniIsWeekend ? " weekend" : "") + (hasNote ? " has-note" : "") + '" data-day="' + d + '">' + d + "</div>";
    }
    const mini = document.getElementById("cfp-mini-grid");
    mini.innerHTML = miniHtml;
    mini.querySelectorAll(".cfp-mini-cell:not(.blank)").forEach((cell) => {
      cell.addEventListener("click", () => {
        const key = year + "-" + month + "-" + cell.dataset.day;
        const targetCell = grid ? grid.querySelector('.cfp-cell[data-key="' + key + '"]') : null;
        if (targetCell) openDayDetailPopover(w, key, targetCell);
      });
    });
  }

  function renderWeeklyCalendarGrid(w, gridEl, habitWidgets, q) {
    const mon = getActiveWeekMonday(w);
    const todayKey = todayCalKey();
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    const sameMonth = mon.getMonth() === sun.getMonth();
    const sameYear = mon.getFullYear() === sun.getFullYear();
    const titleStr = sameMonth
      ? (mon.getDate() + " – " + sun.getDate() + " " + MONTH_NAMES[mon.getMonth()] + " " + mon.getFullYear())
      : sameYear
        ? (mon.getDate() + " " + MONTH_NAMES[mon.getMonth()].slice(0, 3) + " – " + sun.getDate() + " " + MONTH_NAMES[sun.getMonth()].slice(0, 3) + " " + sun.getFullYear())
        : (mon.getDate() + " " + MONTH_NAMES[mon.getMonth()].slice(0, 3) + " " + mon.getFullYear() + " – " + sun.getDate() + " " + MONTH_NAMES[sun.getMonth()].slice(0, 3) + " " + sun.getFullYear());
    const titleEl = document.getElementById("cfp-title-text");
    if (titleEl) titleEl.textContent = titleStr;

    let weekTotal = 0;
    let weekBusy = 0;
    let html = "";
    for (let i = 0; i < 7; i++) {
      const dt = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
      const key = dateToCalKey(dt);
      const isToday = key === todayKey;
      const isWeekend = i === 5 || i === 6;
      const dayItems = getCalDayItems(w, key);
      if (dayItems.length) { weekTotal += dayItems.length; weekBusy++; }
      const extraText = (w.calExtras && String(w.calExtras[key] || "").trim()) || "";
      const hasExtra = !!extraText;
      const hasSearchMatch = !q || dayItems.some((it) => String(it.text || "").toLocaleLowerCase("tr-TR").includes(q)) || extraText.toLocaleLowerCase("tr-TR").includes(q);
      const wdShort = WEEKDAY_LABELS[i] || "";
      const wdFull = (typeof WEEKDAY_FULL_TR !== "undefined" && WEEKDAY_FULL_TR[i]) ? WEEKDAY_FULL_TR[i] : wdShort;

      const itemsHtml = dayItems.length
        ? dayItems.map((it) => {
            const col = getCalItemColor(it);
            const isMatch = q ? String(it.text || "").toLocaleLowerCase("tr-TR").includes(q) : false;
            return (
              '<div class="cfp-wk-item' + (it.done ? " is-done" : "") + (col ? " has-color" : "") + (isMatch ? " is-search-match" : "") + '"' +
                (col ? ' style="--cal-item-color:' + col + '"' : '') +
                ' draggable="true" data-key="' + key + '" data-item-id="' + escapeHtml(it.id || "") + '">' +
                '<input type="checkbox" class="cfp-wk-chk"' + (it.done ? " checked" : "") + ' title="Tamamlandı">' +
                '<button type="button" class="cal-color-dot cfp-wk-col-btn' + (col ? " has-color" : "") + '"' + (col ? ' style="--cal-item-color:' + col + '"' : '') + ' title="Renk kodu"></button>' +
                '<span class="cfp-wk-txt" title="' + escapeHtml(it.text || "") + '">' + escapeHtml(it.text || "") + '</span>' +
                '<button type="button" class="cfp-wk-del" title="Sil">' + ICON.close + '</button>' +
              '</div>'
            );
          }).join("")
        : '<div class="cfp-wk-empty">Kayıt yok</div>';

      const habitDotsHtml = habitWidgets
        .filter((h) => h.habitDone && h.habitDone[key])
        .map((h) => '<span class="cfp-habit-dot" style="background:' + (h.habitColor || "var(--accent-2)") + '" title="' + escapeHtml(h.title || "Alışkanlık") + '"></span>')
        .join("");

      html +=
        '<div class="cfp-wk-col cfp-cell' + (isToday ? " today" : "") + (isWeekend ? " weekend" : "") + (q && !hasSearchMatch ? " search-dim" : "") + (q && hasSearchMatch ? " search-hit" : "") + '" data-key="' + key + '">' +
          '<div class="cfp-wk-head">' +
            '<div class="cfp-wk-day-info">' +
              '<span class="cfp-wk-wd">' + wdFull + '</span>' +
              '<span class="cfp-wk-date">' + dt.getDate() + ' ' + MONTH_NAMES[dt.getMonth()].slice(0, 3) + '</span>' +
            '</div>' +
            '<button type="button" class="cfp-extra-tag' + (hasExtra ? " has-extra" : "") + '" data-key="' + key + '" title="Günlük ekstra notu aç">ekstra</button>' +
          '</div>' +
          '<div class="cfp-wk-items">' + itemsHtml + '</div>' +
          (hasExtra ? '<div class="cfp-wk-extra-prev" data-key="' + key + '" title="Ekstra notu aç">' + escapeHtml(extraText.slice(0, 72)) + '</div>' : '') +
          (habitDotsHtml ? '<div class="cfp-habit-dots">' + habitDotsHtml + '</div>' : '') +
          '<div class="cfp-wk-add">' +
            '<button type="button" class="cal-color-dot cfp-wk-add-col" title="Renk seç"></button>' +
            '<input type="text" class="cfp-wk-add-inp" placeholder="+ Ekle..." autocomplete="off">' +
          '</div>' +
        '</div>';
    }

    gridEl.innerHTML = html;

    const statsEl = document.getElementById("cfp-month-stats");
    const clearBtn = document.getElementById("cfp-search-clear");
    if (clearBtn) clearBtn.classList.toggle("visible", !!q);
    if (statsEl) {
      statsEl.textContent = weekTotal > 0 ? (weekTotal + " kayıt · " + weekBusy + " gün") : "Bu hafta kayıt yok";
    }

    gridEl.querySelectorAll(".cfp-wk-col").forEach((colEl) => {
      const key = colEl.dataset.key;
      const headEl = colEl.querySelector(".cfp-wk-head");
      if (headEl) {
        headEl.addEventListener("click", (e) => {
          if (e.target.closest(".cfp-extra-tag")) return;
          openDayDetailPopover(w, key, headEl);
        });
      }
      const extraTag = colEl.querySelector(".cfp-extra-tag");
      if (extraTag) extraTag.addEventListener("click", (e) => { e.stopPropagation(); openExtraPanel(w, key); });
      const extraPrev = colEl.querySelector(".cfp-wk-extra-prev");
      if (extraPrev) extraPrev.addEventListener("click", (e) => { e.stopPropagation(); openExtraPanel(w, key); });

      colEl.querySelectorAll(".cfp-wk-item").forEach((itemEl) => {
        const itemId = itemEl.dataset.itemId;
        const chk = itemEl.querySelector(".cfp-wk-chk");
        if (chk) {
          chk.addEventListener("change", (e) => {
            e.stopPropagation();
            if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
            const list = getCalDayItems(w, key).slice();
            const t = list.find((x) => x && x.id === itemId);
            if (!t) return;
            t.done = !!chk.checked;
            saveCalDayItems(w, key, list);
          });
        }
        const colBtn = itemEl.querySelector(".cfp-wk-col-btn");
        if (colBtn) {
          colBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const list = getCalDayItems(w, key).slice();
            const t = list.find((x) => x && x.id === itemId);
            if (!t) return;
            openCalColorPicker(colBtn, getCalItemColor(t), (hex) => {
              if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
              t.color = hex;
              saveCalDayItems(w, key, list);
            });
          });
        }
        const txtEl = itemEl.querySelector(".cfp-wk-txt");
        if (txtEl) {
          txtEl.addEventListener("click", (e) => {
            e.stopPropagation();
            openDayDetailPopover(w, key, itemEl);
          });
        }
        const delBtn = itemEl.querySelector(".cfp-wk-del");
        if (delBtn) {
          delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
            const next = getCalDayItems(w, key).filter((x) => x && x.id !== itemId);
            saveCalDayItems(w, key, next);
          });
        }
        itemEl.addEventListener("dragstart", (e) => {
          _cfpDragBar = { fromKey: key, itemId: itemId };
          itemEl.classList.add("is-dragging");
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "copyMove";
            e.dataTransfer.setData("text/plain", itemId || "");
          }
        });
        itemEl.addEventListener("dragend", () => {
          _cfpDragBar = null;
          itemEl.classList.remove("is-dragging");
          gridEl.querySelectorAll(".cfp-wk-col.cfp-drop-over").forEach((c) => c.classList.remove("cfp-drop-over"));
        });
      });

      colEl.addEventListener("dragover", (e) => {
        if (!_cfpDragBar) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = (e.ctrlKey || e.metaKey) ? "copy" : "move";
        colEl.classList.add("cfp-drop-over");
      });
      colEl.addEventListener("dragleave", () => colEl.classList.remove("cfp-drop-over"));
      colEl.addEventListener("drop", (e) => {
        colEl.classList.remove("cfp-drop-over");
        if (!_cfpDragBar) return;
        e.preventDefault();
        e.stopPropagation();
        const info = _cfpDragBar;
        _cfpDragBar = null;
        if (e.ctrlKey || e.metaKey) copyCalBarToDay(w, info.fromKey, info.itemId, key);
        else moveCalBarToDay(w, info.fromKey, info.itemId, key);
      });

      const addInp = colEl.querySelector(".cfp-wk-add-inp");
      const addColBtn = colEl.querySelector(".cfp-wk-add-col");
      let pendingCol = "";
      if (addColBtn) {
        addColBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          openCalColorPicker(addColBtn, pendingCol, (hex) => {
            pendingCol = hex;
            addColBtn.style.setProperty("--cal-item-color", hex || "");
            addColBtn.classList.toggle("has-color", !!hex);
          });
        });
      }
      if (addInp) {
        addInp.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key !== "Enter") return;
          e.preventDefault();
          const txt = addInp.value.trim();
          if (!txt) return;
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          const list = getCalDayItems(w, key).slice();
          list.push({
            id: "cn_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6),
            text: txt,
            done: false,
            color: pendingCol || "",
          });
          addInp.value = "";
          saveCalDayItems(w, key, list);
        });
      }
    });
  }

  function renderFullCalendar() {
    const w = getPrimaryCalendarWidget();
    const viewMode = (w && w.calViewMode === "week") ? "week" : "month";
    const year = w.calYear, month = w.calMonth;
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    let startWeekday = firstDay.getDay();
    startWeekday = (startWeekday + 6) % 7;

    const today = new Date();
    const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;

    const viewSwitch = document.getElementById("cfp-view-switch");
    if (viewSwitch) {
      viewSwitch.querySelectorAll(".cfp-view-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.view === viewMode);
      });
    }
    const wdBar = document.getElementById("cfp-weekdays");
    if (wdBar) wdBar.style.display = viewMode === "week" ? "none" : "";

    closeExtraPanel();
    renderCategoryList(w);

    const gridEl = document.getElementById("cfp-grid");
    gridEl.classList.toggle("is-week-view", viewMode === "week");
    const habitWidgets = state.widgets.filter((x) => x.type === "habit" && !x.hidden);
    const q = (_cfpSearchQuery || "").trim().toLocaleLowerCase("tr-TR");

    if (viewMode === "week") {
      renderWeeklyCalendarGrid(w, gridEl, habitWidgets, q);
      renderMiniCalendar(w, year, month, startWeekday, daysInMonth, today, isCurrentMonth, gridEl);
      if (typeof selectedStrokeIds !== "undefined" && selectedStrokeIds && selectedStrokeIds.size) selectedStrokeIds.clear();
      if (typeof redrawStrokes === "function") redrawStrokes();
      renderMobileCalAgenda(w, mobSelectedCalKey || todayCalKey());
      return;
    }

    document.getElementById("cfp-title-text").textContent = MONTH_NAMES[month] + " " + year;
    const hidden = w.calCatHidden || [];
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    let monthTotalNotes = 0;
    let monthBusyDays = 0;
    let html = "";
    for (let i = 0; i < startWeekday; i++) {
      const pd = prevMonthLastDay - startWeekday + 1 + i;
      html += '<div class="cfp-cell blank muted cfp-adjacent" data-jump="prev"><div class="daynum-wrap"><span class="daynum">' + pd + '</span></div></div>';
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = year + "-" + month + "-" + d;
      const isToday = isCurrentMonth && today.getDate() === d;
      const weekdayIdx = (startWeekday + (d - 1)) % 7;
      const isWeekend = weekdayIdx === 5 || weekdayIdx === 6;
      const dayItems = getCalDayItems(w, key);
      if (dayItems.length) {
        monthTotalNotes += dayItems.length;
        monthBusyDays++;
      }
      const dayNotesHtml = buildCfpDayNotesHtml(w, key);
      const hasExtra = !!(w.calExtras && String(w.calExtras[key] || "").trim());
      const extraText = hasExtra ? String(w.calExtras[key] || "") : "";
      const hasSearchMatch = !q || dayItems.some((it) => String(it.text || "").toLocaleLowerCase("tr-TR").includes(q)) || extraText.toLocaleLowerCase("tr-TR").includes(q);
      const habitsHidden = hidden.indexOf("aliskanlik") !== -1;
      const habitDotsHtml = habitWidgets
        .filter((h) => h.habitDone && h.habitDone[key])
        .map((h) => {
          const hWsId = h.workspaceId || "home";
          const hWs = hWsId !== "home" ? (state.workspaces || []).find((ws) => ws.id === hWsId) : null;
          const hTip = (h.title || "Alışkanlık") + (hWs ? " (~/" + hWs.name + ")" : "");
          return '<span class="cfp-habit-dot" style="background:' + (h.habitColor || "var(--accent-2)") + '" title="' + escapeHtml(hTip) + '"></span>';
        })
        .join("");
      html +=
        '<div class="cfp-cell' + (isToday ? " today" : "") + ((mobSelectedCalKey ? mobSelectedCalKey === key : isToday) ? " mob-selected" : "") + (isWeekend ? " weekend" : "") + (q && !hasSearchMatch ? " search-dim" : "") + (q && hasSearchMatch ? " search-hit" : "") + '" data-key="' + key + '">' +
          '<div class="cfp-cell-head">' +
            '<div class="cfp-extra-tag' + (hasExtra ? " has-extra" : "") + '" data-key="' + key + '" title="Günlük ekstra notu aç">ekstra</div>' +
            '<div class="daynum-wrap"><span class="cfp-cell-add-hint">+</span><span class="daynum">' + d + "</span></div>" +
          '</div>' +
          dayNotesHtml +
          (habitDotsHtml ? '<div class="cfp-habit-dots"' + (habitsHidden ? ' style="display:none"' : "") + '>' + habitDotsHtml + "</div>" : "") +
        "</div>";
    }
    const totalCells = startWeekday + daysInMonth;
    const trailing = (7 - (totalCells % 7)) % 7;
    for (let i = 1; i <= trailing; i++) {
      html += '<div class="cfp-cell blank muted cfp-adjacent" data-jump="next"><div class="daynum-wrap"><span class="daynum">' + i + '</span></div></div>';
    }
    const grid = gridEl;
    grid.innerHTML = html;

    const statsEl = document.getElementById("cfp-month-stats");
    const clearBtn = document.getElementById("cfp-search-clear");
    if (clearBtn) clearBtn.classList.toggle("visible", !!q);
    if (statsEl) {
      if (q) {
        let curMatches = 0;
        let otherMatches = 0;
        const prefix = year + "-" + month + "-";
        const seenKeys = new Set([
          ...Object.keys(w.calNoteItems || {}),
          ...Object.keys(w.calNotes || {}),
          ...Object.keys(w.calExtras || {}),
        ]);
        seenKeys.forEach((k) => {
          const items = getCalDayItems(w, k);
          const extra = String((w.calExtras && w.calExtras[k]) || "");
          const hitCount = items.filter((it) => String(it.text || "").toLocaleLowerCase("tr-TR").includes(q)).length +
            (extra.toLocaleLowerCase("tr-TR").includes(q) ? 1 : 0);
          if (hitCount > 0) {
            if (k.startsWith(prefix)) curMatches += hitCount;
            else otherMatches += hitCount;
          }
        });
        if (curMatches > 0) {
          statsEl.textContent = curMatches + " eşleşme" + (otherMatches > 0 ? " (+" + otherMatches + " diğer ay)" : "");
        } else if (otherMatches > 0) {
          statsEl.textContent = "Bu ayda yok · Diğer aylarda " + otherMatches;
        } else {
          statsEl.textContent = "Eşleşme yok";
        }
      } else {
        statsEl.textContent = monthTotalNotes > 0
          ? (monthTotalNotes + " kayıt · " + monthBusyDays + " gün")
          : "Bu ay kayıt yok";
      }
    }

    grid.querySelectorAll(".cfp-cell.cfp-adjacent").forEach((cell) => {
      cell.addEventListener("click", () => {
        if (cell.dataset.jump === "prev") {
          w.calMonth--;
          if (w.calMonth < 0) { w.calMonth = 11; w.calYear--; }
        } else {
          w.calMonth++;
          if (w.calMonth > 11) { w.calMonth = 0; w.calYear++; }
        }
        scheduleSave();
        renderFullCalendar();
      });
    });

    grid.querySelectorAll(".cfp-cell:not(.blank)").forEach((cell) => {
      cell.addEventListener("click", () => {
        if (document.body.classList.contains("mobile-ui-active")) {
          mobSelectedCalKey = cell.dataset.key;
          grid.querySelectorAll(".cfp-cell.mob-selected").forEach((c) => c.classList.remove("mob-selected"));
          cell.classList.add("mob-selected");
          renderMobileCalAgenda(w, mobSelectedCalKey);
          return;
        }
        openDayDetailPopover(w, cell.dataset.key, cell);
      });
      cell.addEventListener("dragover", (e) => {
        if (!_cfpDragBar) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = (e.ctrlKey || e.metaKey) ? "copy" : "move";
        cell.classList.add("cfp-drop-over");
      });
      cell.addEventListener("dragleave", () => {
        cell.classList.remove("cfp-drop-over");
      });
      cell.addEventListener("drop", (e) => {
        cell.classList.remove("cfp-drop-over");
        if (!_cfpDragBar) return;
        e.preventDefault();
        e.stopPropagation();
        const dragInfo = _cfpDragBar;
        _cfpDragBar = null;
        if (e.ctrlKey || e.metaKey) {
          copyCalBarToDay(w, dragInfo.fromKey, dragInfo.itemId, cell.dataset.key);
        } else {
          moveCalBarToDay(w, dragInfo.fromKey, dragInfo.itemId, cell.dataset.key);
        }
      });
    });

    grid.querySelectorAll(".cfp-note[draggable='true']").forEach((bar) => {
      bar.addEventListener("dragstart", (e) => {
        _cfpDragBar = { fromKey: bar.dataset.key, itemId: bar.dataset.itemId };
        bar.classList.add("is-dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "copyMove";
          e.dataTransfer.setData("text/plain", bar.dataset.itemId || "");
        }
      });
      bar.addEventListener("dragend", () => {
        _cfpDragBar = null;
        bar.classList.remove("is-dragging");
        grid.querySelectorAll(".cfp-cell.cfp-drop-over").forEach((c) => c.classList.remove("cfp-drop-over"));
      });
    });

    grid.querySelectorAll(".cfp-extra-tag").forEach((tag) => {
      tag.addEventListener("click", (e) => {
        e.stopPropagation();
        openExtraPanel(w, tag.dataset.key);
      });
    });

    renderMiniCalendar(w, year, month, startWeekday, daysInMonth, today, isCurrentMonth, grid);
    if (typeof selectedStrokeIds !== "undefined" && selectedStrokeIds && selectedStrokeIds.size) selectedStrokeIds.clear();
    if (typeof redrawStrokes === "function") redrawStrokes();
    renderMobileCalAgenda(w, mobSelectedCalKey || todayCalKey());
  }

  let extraPanelKey = null;
  let extraPanelWidget = null;

  function openExtraPanel(w, key) {
    extraPanelKey = key;
    extraPanelWidget = w;
    const parts = key.split("-");
    const dateLabel = parts[2] + " " + MONTH_NAMES[parseInt(parts[1], 10)];
    document.getElementById("cfp-extra-title").textContent = dateLabel;
    const ta = document.getElementById("cfp-extra-textarea");
    ta.value = (w.calExtras && w.calExtras[key]) || "";
    document.getElementById("cfp-extra-panel").classList.add("open");
    document.querySelectorAll(".cfp-cell.show-extra-btn").forEach((c) => c.classList.remove("show-extra-btn"));
    ta.focus();
  }

  function closeExtraPanel() {
    extraPanelKey = null;
    extraPanelWidget = null;
    const panel = document.getElementById("cfp-extra-panel");
    if (panel) panel.classList.remove("open");
  }

  function wireExtraPanel() {
    document.getElementById("cfp-extra-close").addEventListener("click", () => closeExtraPanel());
    const ta = document.getElementById("cfp-extra-textarea");
    ta.addEventListener("input", () => {
      if (!extraPanelWidget || !extraPanelKey) return;
      if (!extraPanelWidget.calExtras) extraPanelWidget.calExtras = {};
      extraPanelWidget.calExtras[extraPanelKey] = ta.value;
      scheduleSave();
      const tag = document.querySelector('.cfp-extra-tag[data-key="' + extraPanelKey + '"]');
      if (tag) tag.classList.toggle("has-extra", !!ta.value.trim());
    });
  }

  function wireFullCalendarNav() {
    const viewSwitch = document.getElementById("cfp-view-switch");
    if (viewSwitch) {
      viewSwitch.querySelectorAll(".cfp-view-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const cw = getPrimaryCalendarWidget();
          const nextMode = btn.dataset.view === "week" ? "week" : "month";
          if (cw.calViewMode === nextMode) return;
          cw.calViewMode = nextMode;
          if (nextMode === "week") {
            const now = new Date();
            const base = (cw.calYear === now.getFullYear() && cw.calMonth === now.getMonth())
              ? now : new Date(cw.calYear, cw.calMonth, 1);
            cw.calWeekAnchor = dateToCalKey(getMondayOfDate(base));
          }
          scheduleSave();
          renderFullCalendar();
        });
      });
    }
    document.getElementById("cfp-prev").addEventListener("click", () => {
      const cw = getPrimaryCalendarWidget();
      if (cw.calViewMode === "week") {
        const mon = getActiveWeekMonday(cw);
        mon.setDate(mon.getDate() - 7);
        cw.calWeekAnchor = dateToCalKey(mon);
        cw.calYear = mon.getFullYear();
        cw.calMonth = mon.getMonth();
      } else {
        cw.calMonth--;
        if (cw.calMonth < 0) { cw.calMonth = 11; cw.calYear--; }
      }
      scheduleSave();
      renderFullCalendar();
    });
    const searchInp = document.getElementById("cfp-search-input");
    const clearBtn = document.getElementById("cfp-search-clear");
    if (searchInp) {
      searchInp.addEventListener("input", () => {
        _cfpSearchQuery = searchInp.value || "";
        renderFullCalendar();
      });
      searchInp.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          searchInp.value = "";
          _cfpSearchQuery = "";
          searchInp.blur();
          renderFullCalendar();
        }
      });
    }
    if (clearBtn && searchInp) {
      clearBtn.addEventListener("click", () => {
        searchInp.value = "";
        _cfpSearchQuery = "";
        renderFullCalendar();
        searchInp.focus();
      });
    }
    document.getElementById("cfp-next").addEventListener("click", () => {
      const cw = getPrimaryCalendarWidget();
      if (cw.calViewMode === "week") {
        const mon = getActiveWeekMonday(cw);
        mon.setDate(mon.getDate() + 7);
        cw.calWeekAnchor = dateToCalKey(mon);
        cw.calYear = mon.getFullYear();
        cw.calMonth = mon.getMonth();
      } else {
        cw.calMonth++;
        if (cw.calMonth > 11) { cw.calMonth = 0; cw.calYear++; }
      }
      scheduleSave();
      renderFullCalendar();
    });
    document.getElementById("cfp-today-btn").addEventListener("click", () => {
      const cw = getPrimaryCalendarWidget();
      const now = new Date();
      cw.calMonth = now.getMonth();
      cw.calYear = now.getFullYear();
      cw.calWeekAnchor = dateToCalKey(getMondayOfDate(now));
      mobSelectedCalKey = todayCalKey();
      scheduleSave();
      renderFullCalendar();
    });

    // Takvim klavye kısayolları: ← / → ay değiştir, T bugün, / arama
    document.addEventListener("keydown", (e) => {
      if (currentActivePage !== "calendar") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const ae = document.activeElement;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable)) return;
      if (document.querySelector(".popover")) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        document.getElementById("cfp-prev").click();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        document.getElementById("cfp-next").click();
      } else if (e.key === "t" || e.key === "T") {
        e.preventDefault();
        document.getElementById("cfp-today-btn").click();
      } else if (e.key === "/" && searchInp) {
        e.preventDefault();
        searchInp.focus();
      }
    });
  }

  function wireCategoryToggle() {
    const toggle = document.getElementById("cfp-cat-toggle");
    const list = document.getElementById("cfp-cat-list");
    if (!toggle || !list) return;
    toggle.addEventListener("click", () => {
      toggle.classList.toggle("collapsed");
      list.classList.toggle("collapsed");
    });
  }

  let currentActivePage = "home"; // "home" | "calendar" | workspace id

  function getOrderedPageTabs() {
    if (!Array.isArray(state.workspaces) || !state.workspaces.length) {
      state.workspaces = [{ id: "home", name: "ana_ekran" }];
    }
    const validIds = ["home", "calendar"];
    state.workspaces.forEach((ws) => {
      if (ws && ws.id && ws.id !== "home" && !validIds.includes(ws.id)) {
        validIds.push(ws.id);
      }
    });
    const saved = Array.isArray(state.pageTabOrder) ? state.pageTabOrder : [];
    const ordered = [];
    saved.forEach((id) => {
      if (validIds.includes(id) && !ordered.includes(id)) ordered.push(id);
    });
    validIds.forEach((id) => {
      if (!ordered.includes(id)) ordered.push(id);
    });
    state.pageTabOrder = ordered;
    return ordered;
  }

  function reorderPageTab(dragId, targetId, position) {
    if (!dragId || !targetId || dragId === targetId) return false;
    const order = getOrderedPageTabs().slice();
    const fromIdx = order.indexOf(dragId);
    if (fromIdx < 0) return false;
    order.splice(fromIdx, 1);
    let toIdx = order.indexOf(targetId);
    if (toIdx < 0) return false;
    if (position === "after") toIdx += 1;
    order.splice(toIdx, 0, dragId);
    state.pageTabOrder = order;
    scheduleSave();
    renderPageSwitcher();
    return true;
  }

  function renderPageSwitcher() {
    const bar = document.getElementById("page-switcher");
    if (!bar) return;
    const orderedIds = getOrderedPageTabs();
    const activeWs = state.activeWorkspaceId || "home";
    const isCal = currentActivePage === "calendar";

    let html = "";
    const isCyberSwitcher = (document.documentElement.dataset.stylePack === "cyber-hud" || (state && state.activeStylePack === "cyberpunk"));
    const homeLabel = isCyberSwitcher ? "ana_ekran" : "Ana Ekran";
    const calLabel = isCyberSwitcher ? "takvim" : "Takvim";
    orderedIds.forEach((id, idx) => {
      const isDefault = idx === 0;
      const defCls = isDefault ? " ps-tab-default" : "";
      const isDefaultHint = isDefault ? " ★ Varsayılan açılış ekranı" : " · En başa sürükle: varsayılan yap";
      if (id === "home") {
        html +=
          '<div class="ps-tab' + defCls + (!isCal && activeWs === "home" ? " active" : "") + '" data-page="home" title="Sürükle: sırayı değiştir' + isDefaultHint + '">' +
            '<span class="ps-tab-label"><span class="pfx">~/</span>' + homeLabel + '</span>' +
          '</div>';
      } else if (id === "calendar") {
        html +=
          '<div class="ps-tab' + defCls + (isCal ? " active" : "") + '" data-page="calendar" title="Sürükle: sırayı değiştir' + isDefaultHint + '">' +
            '<span class="ps-tab-label"><span class="pfx">~/</span>' + calLabel + '</span>' +
          '</div>';
      } else {
        const ws = state.workspaces.find((x) => x && x.id === id);
        if (!ws) return;
        const isActive = !isCal && activeWs === ws.id;
        html +=
          '<div class="ps-tab ps-ws-tab' + defCls + (isActive ? " active" : "") + '" data-page="' + escapeHtml(ws.id) + '" data-ws-id="' + escapeHtml(ws.id) + '" title="Sürükle: sırayı değiştir · Sağ tık: Yeniden adlandır / Sil' + isDefaultHint + '">' +
            '<span class="ps-tab-label"><span class="pfx">~/</span>' + escapeHtml(ws.name || "sayfa") + '</span>' +
          '</div>';
      }
    });

    html +=
      '<button type="button" class="ps-tab ps-add-tab" id="ps-add-ws" title="Yeni Kanvas Sayfası Ekle">' +
        '<span class="ps-tab-label">+</span>' +
      '</button>';

    bar.innerHTML = html;

    let suppressNextTabClick = false;
    bar.querySelectorAll(".ps-tab:not(.ps-add-tab)").forEach((tab) => {
      tab.addEventListener("click", () => {
        if (suppressNextTabClick) {
          suppressNextTabClick = false;
          return;
        }
        switchPage(tab.dataset.page);
      });

      // Hassas, canlı FLIP animasyonlu sekme sürükleme (hem yatay hem dikey temalarda)
      tab.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const startX = e.clientX;
        const startY = e.clientY;
        const dragId = tab.dataset.page;
        const isHorizontal = getComputedStyle(bar).flexDirection.startsWith("row");
        let dragging = false;
        let ghost = null;
        let hintPill = null;
        let grabOffsetX = 0;
        let grabOffsetY = 0;
        const origFirstId = getOrderedPageTabs()[0];
        let movedAny = false;

        function animateFlip(beforeRects, items) {
          items.forEach((el) => {
            if (el === tab) return;
            const prev = beforeRects.get(el);
            if (!prev) return;
            const next = el.getBoundingClientRect();
            const dx = prev.left - next.left;
            const dy = prev.top - next.top;
            if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
            el.style.transition = "none";
            el.style.transform = "translate3d(" + dx + "px," + dy + "px,0)";
            void el.offsetWidth;
            el.style.transition = "transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)";
            el.style.transform = "";
            setTimeout(() => {
              el.style.transition = "";
            }, 200);
          });
        }

        function syncDefaultClass() {
          const allTabs = Array.from(bar.querySelectorAll(".ps-tab:not(.ps-add-tab)"));
          allTabs.forEach((t, idx) => t.classList.toggle("ps-tab-default", idx === 0));
          if (hintPill) {
            const firstId = allTabs[0] ? allTabs[0].dataset.page : "";
            const isNowFirst = firstId === dragId;
            hintPill.classList.toggle("is-default-slot", isNowFirst);
            hintPill.textContent = isNowFirst
              ? "★ Varsayılan açılış ekranı"
              : (isHorizontal ? "← En sola bırak: varsayılan ekran" : "↑ En üste bırak: varsayılan ekran");
          }
        }

        function startDragVisuals(ev) {
          const rect = tab.getBoundingClientRect();
          grabOffsetX = startX - rect.left;
          grabOffsetY = startY - rect.top;

          ghost = tab.cloneNode(true);
          ghost.className = tab.className + " ps-tab-ghost";
          ghost.style.width = rect.width + "px";
          ghost.style.height = rect.height + "px";
          ghost.style.left = (ev.clientX - grabOffsetX) + "px";
          ghost.style.top = (ev.clientY - grabOffsetY) + "px";
          document.body.appendChild(ghost);

          hintPill = document.createElement("div");
          hintPill.className = "ps-drag-hint-pill";
          const barRect = bar.getBoundingClientRect();
          if (isHorizontal) {
            hintPill.style.left = Math.max(12, barRect.left) + "px";
            hintPill.style.top = (barRect.bottom + 8) + "px";
          } else {
            hintPill.style.left = (barRect.right + 10) + "px";
            hintPill.style.top = Math.max(12, barRect.top + 8) + "px";
          }
          document.body.appendChild(hintPill);

          bar.classList.add("ps-is-reordering");
          tab.classList.add("ps-tab-dragging");
          syncDefaultClass();
        }

        function onMove(ev) {
          if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
            dragging = true;
            suppressNextTabClick = true;
            startDragVisuals(ev);
          }
          if (!dragging) return;
          if (ghost) {
            ghost.style.left = (ev.clientX - grabOffsetX) + "px";
            ghost.style.top = (ev.clientY - grabOffsetY) + "px";
          }

          const allTabs = Array.from(bar.querySelectorAll(".ps-tab:not(.ps-add-tab)"));
          const curIdx = allTabs.indexOf(tab);
          if (curIdx < 0) return;

          const beforeRects = new Map();
          allTabs.forEach((el) => beforeRects.set(el, el.getBoundingClientRect()));

          let targetIdx = curIdx;
          const cursorPos = isHorizontal ? ev.clientX : ev.clientY;
          for (let i = 0; i < allTabs.length; i++) {
            if (i === curIdx) continue;
            const r = beforeRects.get(allTabs[i]);
            const mid = isHorizontal ? (r.left + r.width / 2) : (r.top + r.height / 2);
            if (i < curIdx && cursorPos < mid) {
              targetIdx = i;
              break;
            }
            if (i > curIdx && cursorPos > mid) {
              targetIdx = i;
            }
          }

          if (targetIdx !== curIdx) {
            movedAny = true;
            const refNode = targetIdx > curIdx ? allTabs[targetIdx].nextSibling : allTabs[targetIdx];
            bar.insertBefore(tab, refNode);
            const updatedTabs = Array.from(bar.querySelectorAll(".ps-tab:not(.ps-add-tab)"));
            animateFlip(beforeRects, updatedTabs);
            syncDefaultClass();
          }
        }

        function onUp() {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          if (ghost) { ghost.remove(); ghost = null; }
          if (hintPill) { hintPill.remove(); hintPill = null; }
          bar.classList.remove("ps-is-reordering");
          tab.classList.remove("ps-tab-dragging");

          if (dragging) {
            const newOrder = Array.from(bar.querySelectorAll(".ps-tab:not(.ps-add-tab)")).map((t) => t.dataset.page);
            if (movedAny && newOrder.length) {
              state.pageTabOrder = newOrder;
              scheduleSave();
              const newFirst = newOrder[0];
              renderPageSwitcher();
              const settledEl = bar.querySelector('.ps-tab[data-page="' + dragId + '"]');
              if (settledEl) {
                settledEl.classList.add("ps-tab-settled");
                setTimeout(() => settledEl.classList.remove("ps-tab-settled"), 420);
              }
              if (newFirst !== origFirstId) {
                const isCyber = document.documentElement.dataset.stylePack === "cyber-hud";
                const rawLabel = newFirst === "home"
                  ? (isCyber ? "ana_ekran" : "Ana Ekran")
                  : newFirst === "calendar"
                    ? (isCyber ? "takvim" : "Takvim")
                    : ((state.workspaces.find((x) => x.id === newFirst) || {}).name || newFirst);
                showToast("Varsayılan açılış ekranı: " + (isCyber ? "~/" : "") + rawLabel);
              }
            }
            setTimeout(() => { suppressNextTabClick = false; }, 50);
          }
        }

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      });

      if (tab.classList.contains("ps-ws-tab")) {
        tab.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const ws = state.workspaces.find((x) => x.id === tab.dataset.wsId);
          if (ws) openWorkspaceContextMenu(ws, e.clientX, e.clientY);
        });
      }
    });

    const addBtn = bar.querySelector("#ps-add-ws");
    if (addBtn) {
      addBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const name = await nhPrompt({
          title: "Yeni Kanvas Sayfası",
          message: "Yeni çalışma alanı adı (ör: okul, proje, oyun):",
          placeholder: "proje",
          confirmText: "Oluştur",
        });
        if (!name) return;
        const clean = name.trim().slice(0, 24);
        if (!clean) return;
        const ws = { id: uid("ws"), name: clean };
        state.workspaces.push(ws);
        getOrderedPageTabs();
        scheduleSave();
        switchPage(ws.id);
        const isCyber = document.documentElement.dataset.stylePack === "cyber-hud";
        showToast("Yeni sayfa oluşturuldu: " + (isCyber ? "~/" : "") + clean);
      });
    }
  }

  function openWorkspaceContextMenu(ws, clientX, clientY) {
    closeAnyPopover();
    const menu = document.createElement("div");
    menu.className = "popover";
    menu.innerHTML =
      '<button class="ws-rename-btn" style="display:flex;align-items:center;gap:6px;">' + ICON.pencil + ' Yeniden Adlandır</button>' +
      '<button class="danger ws-delete-btn" style="display:flex;align-items:center;gap:6px;">' + ICON.trash + ' Sayfayı Sil</button>';
    positionPopoverAt(menu, clientX, clientY);

    menu.querySelector(".ws-rename-btn").addEventListener("click", async () => {
      menu.remove();
      const newName = await nhPrompt({
        title: "Sayfayı Yeniden Adlandır",
        defaultValue: ws.name || "",
        confirmText: "Kaydet",
      });
      if (!newName) return;
      ws.name = newName.trim().slice(0, 24) || ws.name;
      scheduleSave();
      renderPageSwitcher();
    });

    menu.querySelector(".ws-delete-btn").addEventListener("click", async () => {
      menu.remove();
      const ok = await nhConfirm({
        title: "Sayfayı Sil",
        message: '"' + ws.name + '" sayfası silinsin mi? İçindeki widget\'lar ana ekrana taşınacak.',
        confirmText: "Sil",
        cancelText: "Vazgeç",
        danger: true,
      });
      if (!ok) return;
      state.widgets.forEach((w) => {
        if (w.workspaceId === ws.id) w.workspaceId = "home";
      });
      (state.strokes || []).forEach((s) => {
        if (s.workspaceId === ws.id) s.workspaceId = "home";
      });
      state.workspaces = state.workspaces.filter((x) => x.id !== ws.id);
      if (state.activeWorkspaceId === ws.id) state.activeWorkspaceId = "home";
      scheduleSave();
      switchPage(state.activeWorkspaceId || "home");
      showToast("Sayfa silindi; widget'lar ana ekrana taşındı");
    });
  }

  function switchPage(name) {
    if (state && state.drawingMode && typeof setDrawingMode === "function") {
      setDrawingMode(false);
      const drawBtn = document.getElementById("cp-draw");
      if (drawBtn) drawBtn.classList.remove("active");
    }
    if (typeof detectiveMode !== "undefined" && detectiveMode && typeof setDetectiveMode === "function") {
      setDetectiveMode(false);
    }
    document.querySelectorAll(".widget.focus-mode").forEach((el) => {
      if (el._focusAnim) { try { el._focusAnim.cancel(); } catch (e) {} el._focusAnim = null; }
      el.classList.remove("focus-mode", "focus-mode-exiting");
      if (typeof restoreWidgetInlineBox === "function" && typeof getWidgetById === "function") {
        restoreWidgetInlineBox(el, getWidgetById(el.dataset.id));
      }
    });
    document.body.classList.remove("has-focus-widget");
    if (typeof activeWidgetId !== "undefined") activeWidgetId = null;
    if (typeof hoveredAnpWidgetId !== "undefined") hoveredAnpWidgetId = null;
    if (typeof hoveredCanvasWidgetId !== "undefined") hoveredCanvasWidgetId = null;
    if (typeof hideTooltip === "function") hideTooltip();
    if (typeof closeNoteFindBar === "function") closeNoteFindBar(false);
    if (typeof hideFloatingFormatBar === "function") hideFloatingFormatBar();
    closeAnyPopover();
    if (window.NHSounds) window.NHSounds.play("tab");

    const isCal = name === "calendar";
    currentActivePage = name;
    document.body.classList.toggle("page-calendar-active", isCal);
    document.getElementById("page-home").style.display = isCal ? "none" : "";
    document.getElementById("page-calendar").style.display = isCal ? "block" : "none";

    if (isCal) {
      renderPageSwitcher();
      renderFullCalendar();
      renderCfpTodayNotes();
      if (typeof redrawStrokes === "function") redrawStrokes();
      return;
    }

    const wsExists = (state.workspaces || []).some((ws) => ws.id === name);
    state.activeWorkspaceId = wsExists ? name : "home";
    renderPageSwitcher();
    renderAll();
    redrawStrokes();
    renderAllNotesList();
    scheduleSave();
  }

  function openFullCalendarFromWidget(w) {
    const primary = getPrimaryCalendarWidget();
    const hasCalData = (x) => x && (
      (x.calNotes && Object.keys(x.calNotes).length > 0) ||
      (x.calExtras && Object.keys(x.calExtras).length > 0) ||
      (x.calNoteItems && Object.keys(x.calNoteItems).length > 0)
    );
    if (w && w.id && (hasCalData(w) || !hasCalData(primary))) {
      activeCalendarWidgetId = w.id;
    } else if (primary && primary.id) {
      activeCalendarWidgetId = primary.id;
    }
    if (document.body.classList.contains("mobile-ui-active") && window.NHMobile && typeof window.NHMobile.setTab === "function") {
      window.NHMobile.setTab("calendar");
      return;
    }
    switchPage("calendar");
  }

  function wirePageSwitcher() {
    renderPageSwitcher();
    wireFullCalendarNav();
    wireExtraPanel();
    wireCategoryToggle();
    wireCfpTodayNotes();
    wireDiscQuickNote();
    wireScreenLockBox();
    startSelectEnhancer();
  }
