"use strict";
/* js/widgets/countdown.js — Geri sayım widget'ı */

  /* ================= Geri Sayım widget'ı ================= */
  function toLocalDatetimeInputStr(d) {
    const dt = d || new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return dt.getFullYear() + "-" + pad(dt.getMonth() + 1) + "-" + pad(dt.getDate()) + "T" + pad(dt.getHours()) + ":" + pad(dt.getMinutes());
  }

  function formatShortTargetDate(targetDate) {
    if (!targetDate || isNaN(targetDate.getTime())) return "";
    const d = targetDate.getDate();
    const m = (typeof MONTH_NAMES !== "undefined" && MONTH_NAMES[targetDate.getMonth()]) ? MONTH_NAMES[targetDate.getMonth()].slice(0, 3) : "";
    const hh = String(targetDate.getHours()).padStart(2, "0");
    const mm = String(targetDate.getMinutes()).padStart(2, "0");
    return d + " " + m + " " + hh + ":" + mm;
  }

  function buildCountdownHtml(w) {
    const hasTarget = !!w.countdownTarget;
    return (
      '<div class="countdown-content">' +
        '<input type="text" class="cd-label-input" placeholder="Ne için?" value="' + escapeHtml(w.countdownLabel || "") + '">' +
        '<div class="cd-remaining">--</div>' +
        '<div class="cd-inline-picker" style="display:' + (hasTarget ? "none" : "flex") + ';">' +
          '<input type="datetime-local" class="cd-inline-target-input" value="' + escapeHtml(w.countdownTarget || "") + '">' +
        '</div>' +
        '<div class="cd-progress-wrap" style="display:' + (hasTarget ? "flex" : "none") + ';">' +
          '<div class="cd-progress-head">' +
            '<span class="cd-progress-pct">%0.0</span>' +
            '<span class="cd-progress-eta"></span>' +
          '</div>' +
          '<div class="cd-progress-track">' +
            '<div class="cd-progress-fill" style="width:0%"></div>' +
          '</div>' +
        '</div>' +
        '<button type="button" class="cd-edit-btn" style="display:' + (hasTarget ? "inline-flex" : "none") + ';">Tarih Değiştir</button>' +
      "</div>"
    );
  }

  function updateCountdownDisplay(el, w) {
    const remEl = el.querySelector(".cd-remaining");
    if (!remEl) return;
    const pickerWrap = el.querySelector(".cd-inline-picker");
    const progWrap = el.querySelector(".cd-progress-wrap");
    const progFill = el.querySelector(".cd-progress-fill");
    const progPct = el.querySelector(".cd-progress-pct");
    const progEta = el.querySelector(".cd-progress-eta");
    const editBtn = el.querySelector(".cd-edit-btn");

    if (!w.countdownTarget) {
      remEl.textContent = "Tarih seçilmedi";
      el.classList.remove("cd-expired");
      if (pickerWrap) pickerWrap.style.display = "flex";
      if (progWrap) progWrap.style.display = "none";
      if (editBtn) editBtn.style.display = "none";
      return;
    }

    if (pickerWrap && !el.dataset.cdEditing) pickerWrap.style.display = "none";
    if (progWrap) progWrap.style.display = "flex";
    if (editBtn) editBtn.style.display = "inline-flex";

    const target = new Date(w.countdownTarget);
    if (isNaN(target.getTime())) {
      remEl.textContent = "Geçersiz tarih";
      el.classList.remove("cd-expired");
      if (pickerWrap) pickerWrap.style.display = "flex";
      if (progWrap) progWrap.style.display = "none";
      return;
    }
    const now = new Date();
    if (!w.countdownStart) {
      w.countdownStart = toLocalDatetimeInputStr(now);
      scheduleSave();
    }
    let start = new Date(w.countdownStart);
    if (isNaN(start.getTime()) || start >= target) {
      start = new Date(target.getTime() - 24 * 3600000);
    }

    const totalMs = Math.max(1000, target.getTime() - start.getTime());
    const elapsedMs = now.getTime() - start.getTime();
    const rawPct = Math.max(0, Math.min(100, (elapsedMs / totalMs) * 100));

    if (progFill) progFill.style.width = rawPct.toFixed(2) + "%";
    if (progPct) progPct.textContent = "%" + (rawPct >= 100 ? "100" : rawPct.toFixed(1));
    if (progEta) progEta.textContent = formatShortTargetDate(target);

    const diff = target - now;
    if (diff <= 0) {
      remEl.textContent = "Süre doldu";
      el.classList.add("cd-expired");
      if (progFill) progFill.style.width = "100%";
      if (progPct) progPct.textContent = "%100";
      if (w._cdWasRunning && !w._cdNotified) {
        w._cdNotified = true;
        if (window.NHSounds && window.NHSounds.getConfig().enabled) window.NHSounds.play("alarm");
        else if (typeof playAlarmChimeBurst === "function") playAlarmChimeBurst("bell");
        showToast("Geri sayım doldu: " + (w.countdownLabel || w.title || "Geri Sayım"));
      }
      return;
    }
    w._cdWasRunning = true;
    w._cdNotified = false;
    el.classList.remove("cd-expired");
    const totalSeconds = Math.floor(diff / 1000);
    const totalMinutes = Math.floor(totalSeconds / 60);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const minutes = totalMinutes % 60;
    const seconds = totalSeconds % 60;
    let text;
    if (w.countdownPrecision === "hour") {
      text = (days * 24 + hours) + " sa " + minutes + " dk " + String(seconds).padStart(2, "0") + " sn";
    } else if (w.countdownPrecision === "week") {
      text = days > 0 ? (days + " gün") : "< 1 gün";
    } else {
      text = days > 0
        ? (days + " gün " + hours + " sa " + minutes + " dk")
        : (hours + " sa " + minutes + " dk " + String(seconds).padStart(2, "0") + " sn");
    }
    remEl.textContent = text;
  }

  function wireCountdownWidget(el, w) {
    const wrap = el.querySelector(".countdown-content");
    if (wrap) wrap.addEventListener("pointerdown", (e) => e.stopPropagation());
    const labelInput = el.querySelector(".cd-label-input");
    if (labelInput) {
      labelInput.addEventListener("input", (e) => {
        w.countdownLabel = e.target.value;
        scheduleSave();
        refreshAllTodayWidgets();
      });
    }
    const pickerWrap = el.querySelector(".cd-inline-picker");
    const inlineTarget = el.querySelector(".cd-inline-target-input");
    const editBtn = el.querySelector(".cd-edit-btn");
    if (editBtn && pickerWrap) {
      editBtn.addEventListener("click", () => {
        const isEditing = el.dataset.cdEditing === "1";
        if (isEditing) {
          delete el.dataset.cdEditing;
          pickerWrap.style.display = "none";
          editBtn.textContent = "Tarih Değiştir";
        } else {
          el.dataset.cdEditing = "1";
          if (inlineTarget) inlineTarget.value = w.countdownTarget || "";
          pickerWrap.style.display = "flex";
          editBtn.textContent = "Kapat";
        }
      });
    }
    if (inlineTarget) {
      inlineTarget.addEventListener("change", (e) => {
        if (!e.target.value) return;
        const newTargetDate = new Date(e.target.value);
        if (isNaN(newTargetDate.getTime())) return;
        const existingStart = w.countdownStart ? new Date(w.countdownStart) : null;
        if (!existingStart || isNaN(existingStart.getTime()) || existingStart >= newTargetDate) {
          w.countdownStart = toLocalDatetimeInputStr(new Date());
        }
        w.countdownTarget = e.target.value;
        w._cdNotified = false;
        w._cdWasRunning = false;
        delete el.dataset.cdEditing;
        if (editBtn) editBtn.textContent = "Tarih Değiştir";
        scheduleSave();
        updateCountdownDisplay(el, w);
        refreshAllTodayWidgets();
      });
    }
    updateCountdownDisplay(el, w);
  }


if (window.NHWidgets) NHWidgets.register("countdown", { buildHtml: buildCountdownHtml, wire: wireCountdownWidget });
