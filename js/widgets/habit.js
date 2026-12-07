"use strict";
/* js/widgets/habit.js — Alışkanlık takipçisi widget'ı */

  /* ================= Alışkanlık Takipçisi widget'ı ================= */
  function computeHabitStreak(done) {
    if (!done) return 0;
    const d = new Date();
    const keyOf = (dt) => dt.getFullYear() + "-" + dt.getMonth() + "-" + dt.getDate();
    if (!done[keyOf(d)]) d.setDate(d.getDate() - 1);
    let streak = 0;
    while (done[keyOf(d)] && streak < 3650) {
      streak++;
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }

  function refreshAllTodayWidgets() {
    (state.widgets || []).filter((x) => x.type === "today" && !x.hidden).forEach((tw) => {
      const tEl = getWidgetEl(tw.id);
      if (tEl && tEl._todayRerender) tEl._todayRerender();
    });
  }

  function buildHabitHtml(w) {
    const now = new Date();
    const nowY = now.getFullYear(), nowM = now.getMonth(), nowD = now.getDate();
    const offset = Math.min(0, Number(w._habitViewOffset) || 0);
    w._habitViewOffset = offset;
    const viewDate = new Date(nowY, nowM + offset, 1);
    const year = viewDate.getFullYear(), month = viewDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    let startWeekday = firstDay.getDay();
    startWeekday = (startWeekday + 6) % 7;
    const done = w.habitDone || {};
    const todayKey = nowY + "-" + nowM + "-" + nowD;
    const streak = computeHabitStreak(done);
    const doneBg = w.habitColor || "#4ADE80";
    const doneInk = typeof contrastInkForHex === "function" ? contrastInkForHex(doneBg) : "#0B0D14";

    let cellsHtml = "";
    for (let i = 0; i < startWeekday; i++) cellsHtml += '<div class="habit-cell blank"></div>';
    for (let d = 1; d <= daysInMonth; d++) {
      const key = year + "-" + month + "-" + d;
      const isDone = !!done[key];
      const isToday = (year === nowY && month === nowM && d === nowD);
      const isFuture = (year > nowY) || (year === nowY && month > nowM) || (year === nowY && month === nowM && d > nowD);
      cellsHtml += '<div class="habit-cell' + (isToday ? " today" : "") + (isDone ? " is-done done" : "") + (isFuture ? " future" : "") + '" data-key="' + key + '" title="' + d + " " + MONTH_NAMES[month] + (isFuture ? " (Gelecek)" : "") + '"' + (isDone ? ' style="background:' + doneBg + ";color:" + doneInk + ';"' : "") + ">" + d + "</div>";
    }
    const totalCells = startWeekday + daysInMonth;
    const trailing = (7 - (totalCells % 7)) % 7;
    for (let i = 0; i < trailing; i++) cellsHtml += '<div class="habit-cell blank"></div>';

    const weekdaysHtml = ["Pt", "Sa", "Ça", "Pe", "Cu", "Ct", "Pz"].map((lbl) => "<span>" + lbl + "</span>").join("");
    const isTodayDone = !!done[todayKey];
    return (
      '<div class="habit-content">' +
        '<div class="habit-head">' +
          '<div class="habit-month-nav">' +
            '<button type="button" class="habit-nav-btn habit-prev-btn" title="Önceki Ay">‹</button>' +
            '<span class="habit-month-label">' + MONTH_NAMES[month] + " " + year + '</span>' +
            '<button type="button" class="habit-nav-btn habit-next-btn" title="Sonraki Ay"' + (offset >= 0 ? ' disabled' : '') + '>›</button>' +
          '</div>' +
          '<span class="habit-streak" title="Güncel Seri">' + (streak > 0 ? streak + " gün seri" : "Seri: 0") + '</span>' +
        '</div>' +
        '<div class="habit-weekdays">' + weekdaysHtml + '</div>' +
        '<div class="habit-grid">' + cellsHtml + "</div>" +
        '<button class="habit-mark-btn' + (isTodayDone ? " done" : "") + '">' + (isTodayDone ? "✓ Bugün İşaretlendi" : "Bugünü İşaretle") + "</button>" +
      "</div>"
    );
  }

  function wireHabitWidget(el, w) {
    function wireInner() {
      const wrap = el.querySelector(".habit-content");
      wrap.addEventListener("pointerdown", (e) => e.stopPropagation());
      const prevBtn = wrap.querySelector(".habit-prev-btn");
      const nextBtn = wrap.querySelector(".habit-next-btn");
      if (prevBtn) {
        prevBtn.addEventListener("click", () => {
          w._habitViewOffset = Math.min(0, (Number(w._habitViewOffset) || 0) - 1);
          rerender();
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener("click", () => {
          w._habitViewOffset = Math.min(0, (Number(w._habitViewOffset) || 0) + 1);
          rerender();
        });
      }
      wrap.querySelector(".habit-mark-btn").addEventListener("click", () => {
        const now = new Date();
        const key = now.getFullYear() + "-" + now.getMonth() + "-" + now.getDate();
        if (!w.habitDone) w.habitDone = {};
        const wasDone = !!w.habitDone[key];
        if (wasDone) delete w.habitDone[key];
        else w.habitDone[key] = true;
        scheduleSave();
        rerender();
        refreshCalendarIfOpen();
        refreshAllTodayWidgets();
        if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
        if (!wasDone) playOnceAnim(el.querySelector('.habit-cell[data-key="' + key + '"]'), "habit-pop", 300);
      });
      wrap.querySelectorAll(".habit-cell:not(.blank)").forEach((cell) => {
        cell.addEventListener("click", () => {
          if (cell.classList.contains("future")) return;
          const key = cell.dataset.key;
          if (!key) return;
          if (!w.habitDone) w.habitDone = {};
          const wasDone = !!w.habitDone[key];
          if (wasDone) delete w.habitDone[key];
          else w.habitDone[key] = true;
          scheduleSave();
          rerender();
          refreshCalendarIfOpen();
          refreshAllTodayWidgets();
          if (!wasDone) playOnceAnim(el.querySelector('.habit-cell[data-key="' + key + '"]'), "habit-pop", 300);
        });
      });
    }
    function rerender() {
      el.querySelector(".habit-content").outerHTML = buildHabitHtml(w);
      wireInner();
    }
    el._habitRerender = rerender;
    wireInner();
  }


if (window.NHWidgets) NHWidgets.register("habit", { buildHtml: buildHabitHtml, wire: wireHabitWidget });
