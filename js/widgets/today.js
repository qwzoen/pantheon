"use strict";
/* js/widgets/today.js — Bugün özet widget'ı */

  /* ================= Bugün widget'ı ================= */
  function getWeekRange(d) {
    const day = (d.getDay() + 6) % 7;
    const monday = new Date(d);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(d.getDate() - day);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);
    return { start: monday, end: sunday };
  }

  function buildTodayHtml(w) {
    const period = w.todayPeriod || "day";
    const now = new Date();
    const wWs = w.workspaceId || "home";
    const wsHabits = state.widgets.filter((x) => x.type === "habit" && !x.hidden && (x.workspaceId || "home") === wWs);
    const wsCountdowns = state.widgets.filter((x) => x.type === "countdown" && !x.hidden && x.countdownTarget && (x.workspaceId || "home") === wWs);
    let body = "";

    if (period === "day") {
      const todayKey = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
      const habitsHtml = wsHabits.map((h) => {
        const done = h.habitDone && h.habitDone[todayKey];
        return '<div class="today-habit-item"><input type="checkbox" class="today-habit-check" data-id="' + h.id + '"' + (done ? " checked" : "") + '><span>' + escapeHtml(h.title || "Alışkanlık") + "</span></div>";
      }).join("");
      const dueCountdowns = wsCountdowns.filter((c) => {
        const t = new Date(c.countdownTarget);
        return t.getFullYear() === now.getFullYear() && t.getMonth() === now.getMonth() && t.getDate() === now.getDate();
      });
      const countdownsHtml = dueCountdowns.map((c) => '<div class="today-countdown-item" style="display:flex;align-items:center;gap:6px;">' + ICON.countdown + '<span>' + escapeHtml(c.countdownLabel || c.title || "Geri sayım") + "</span></div>").join("");
      body =
        '<div class="today-section-label">Alışkanlıklar</div>' +
        '<div class="today-list">' + (habitsHtml || '<div class="tp-empty">Alışkanlık widget\'ı yok</div>') + "</div>" +
        (dueCountdowns.length ? '<div class="today-section-label">Bugün Bitenler</div><div class="today-list">' + countdownsHtml + "</div>" : "");
    } else if (period === "week") {
      const { start, end } = getWeekRange(now);
      const habitsHtml = wsHabits.map((h) => {
        let dots = "";
        for (let i = 0; i < 7; i++) {
          const d = new Date(start);
          d.setDate(start.getDate() + i);
          const key = d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();
          const done = h.habitDone && h.habitDone[key];
          dots += '<span class="today-week-dot"' + (done ? ' style="background:' + escapeHtml(h.habitColor || "#4ADE80") + '"' : "") + "></span>";
        }
        return '<div class="today-habit-item"><span class="today-week-dots">' + dots + '</span><span>' + escapeHtml(h.title || "Alışkanlık") + "</span></div>";
      }).join("");
      const dueCountdowns = wsCountdowns.filter((c) => {
        const t = new Date(c.countdownTarget);
        return t >= start && t <= end;
      });
      const countdownsHtml = dueCountdowns.map((c) => '<div class="today-countdown-item" style="display:flex;align-items:center;gap:6px;">' + ICON.countdown + '<span>' + escapeHtml(c.countdownLabel || c.title || "Geri sayım") + "</span></div>").join("");
      body =
        '<div class="today-section-label">Bu Hafta — Alışkanlıklar</div>' +
        '<div class="today-list">' + (habitsHtml || '<div class="tp-empty">Alışkanlık widget\'ı yok</div>') + "</div>" +
        (dueCountdowns.length ? '<div class="today-section-label">Bu Hafta Bitenler</div><div class="today-list">' + countdownsHtml + "</div>" : "");
    } else {
      const year = now.getFullYear(), month = now.getMonth();
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const habitsHtml = wsHabits.map((h) => {
        let count = 0;
        for (let d = 1; d <= daysInMonth; d++) {
          const key = year + "-" + month + "-" + d;
          if (h.habitDone && h.habitDone[key]) count++;
        }
        return '<div class="today-habit-item"><span>' + escapeHtml(h.title || "Alışkanlık") + '</span><span class="today-month-frac">' + count + "/" + daysInMonth + "</span></div>";
      }).join("");
      const dueCountdowns = wsCountdowns.filter((c) => {
        const t = new Date(c.countdownTarget);
        return t.getFullYear() === year && t.getMonth() === month;
      });
      const countdownsHtml = dueCountdowns.map((c) => '<div class="today-countdown-item" style="display:flex;align-items:center;gap:6px;">' + ICON.countdown + '<span>' + escapeHtml(c.countdownLabel || c.title || "Geri sayım") + "</span></div>").join("");
      body =
        '<div class="today-section-label">Bu Ay — Alışkanlıklar</div>' +
        '<div class="today-list">' + (habitsHtml || '<div class="tp-empty">Alışkanlık widget\'ı yok</div>') + "</div>" +
        (dueCountdowns.length ? '<div class="today-section-label">Bu Ay Bitenler</div><div class="today-list">' + countdownsHtml + "</div>" : "");
    }

    const calW = getPrimaryCalendarWidget();
    const todayKey = todayCalKey();
    const todayCalNote = (calW && calW.calNotes && calW.calNotes[todayKey]) ? calW.calNotes[todayKey].trim() : "";
    const rawContent = (w.content || "").trim();
    const isPlaceholder = !rawContent ||
      rawContent === "<br>" ||
      rawContent === "<div><br></div>" ||
      rawContent === "Odaklanılacak ana hedefleri buraya not düşebilirsin." ||
      rawContent === "<p>Odaklanılacak ana hedefleri buraya not düşebilirsin.</p>" ||
      rawContent === "<div>Odaklanılacak ana hedefleri buraya not düşebilirsin.</div>";

    const dayChanged = w.todayDateKey !== todayKey;
    if (calW) {
      if (isPlaceholder || dayChanged) {
        w.content = todayCalNote ? escapeHtml(todayCalNote).replace(/\n/g, "<br>") : "";
      }
    } else if (isPlaceholder) {
      w.content = "";
    }
    w.todayDateKey = todayKey;

    return (
      '<div class="today-content">' +
        '<div class="today-period-bar">' +
          '<button type="button" class="today-period-btn' + (period === "day" ? " active" : "") + '" data-period="day">Gün</button>' +
          '<button type="button" class="today-period-btn' + (period === "week" ? " active" : "") + '" data-period="week">Hafta</button>' +
          '<button type="button" class="today-period-btn' + (period === "month" ? " active" : "") + '" data-period="month">Ay</button>' +
        '</div>' +
        body +
        '<div class="today-section-label">Not</div>' +
        '<div class="today-note" contenteditable="true" spellcheck="false">' + (w.content || "") + "</div>" +
      "</div>"
    );
  }

  function wireTodayWidget(el, w) {
    function wireInner() {
      const wrap = el.querySelector(".today-content");
      wrap.addEventListener("pointerdown", (e) => e.stopPropagation());
      wrap.querySelectorAll(".today-period-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          w.todayPeriod = btn.dataset.period || "day";
          scheduleSave();
          if (el._todayRerender) el._todayRerender();
        });
      });
      wrap.querySelectorAll(".today-habit-check").forEach((chk) => {
        chk.addEventListener("change", () => {
          const habit = getWidgetById(chk.dataset.id);
          if (!habit) return;
          const now = new Date();
          const key = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
          if (!habit.habitDone) habit.habitDone = {};
          if (chk.checked) habit.habitDone[key] = true; else delete habit.habitDone[key];
          scheduleSave();
          const habitEl = getWidgetEl(habit.id);
          if (habitEl && habitEl._habitRerender) habitEl._habitRerender();
          (state.widgets || []).filter((x) => x.type === "today" && x.id !== w.id && !x.hidden).forEach((otherTw) => {
            const otherEl = getWidgetEl(otherTw.id);
            if (otherEl && otherEl._todayRerender) otherEl._todayRerender();
          });
          refreshCalendarIfOpen();
          if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
        });
      });
      const noteEl = wrap.querySelector(".today-note");
      if (noteEl) {
        noteEl.addEventListener("paste", (e) => {
          const text = e.clipboardData && e.clipboardData.getData("text/plain");
          if (text != null) {
            e.preventDefault();
            document.execCommand("insertText", false, text);
          }
        });
        noteEl.addEventListener("drop", (e) => {
          const text = e.dataTransfer && e.dataTransfer.getData("text/plain");
          if (text != null) {
            e.preventDefault();
            document.execCommand("insertText", false, text);
          }
        });
        noteEl.addEventListener("input", () => {
          const rawHtml = noteEl.innerHTML;
          const plain = htmlToPlainTextWithBreaks(rawHtml);
          if (!plain.trim()) {
            w.content = "";
            if (rawHtml === "<br>" || rawHtml === "<div><br></div>") noteEl.innerHTML = "";
          } else {
            w.content = rawHtml;
          }
          const calW = getPrimaryCalendarWidget();
          const key = todayCalKey();
          w.todayDateKey = key;
          if (calW) {
            if (!calW.calNotes) calW.calNotes = {};
            calW.calNotes[key] = plain;
            if (typeof syncCalTextToItems === "function") syncCalTextToItems(calW, key, plain);
            if (typeof syncCalNoteTimesForKey === "function") syncCalNoteTimesForKey(calW, key, plain);
            refreshCfpCellNote(calW, key);
            if (typeof refreshAllCalendarWidgets === "function") refreshAllCalendarWidgets();
            renderCfpTodayNotes();
            if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
          }
          (state.widgets || []).filter((x) => x.type === "today" && x.id !== w.id && !x.hidden).forEach((otherTw) => {
            otherTw.content = w.content;
            otherTw.todayDateKey = key;
            const otherEl = getWidgetEl(otherTw.id);
            if (otherEl) {
              const otherNote = otherEl.querySelector(".today-note");
              if (otherNote && document.activeElement !== otherNote) {
                otherNote.innerHTML = w.content;
              }
            }
          });
          scheduleSave();
        });
      }
    }
    el._todayRerender = function () {
      el.querySelector(".today-content").outerHTML = buildTodayHtml(w);
      wireInner();
    };
    wireInner();
  }


if (window.NHWidgets) NHWidgets.register("today", { buildHtml: buildTodayHtml, wire: wireTodayWidget });
