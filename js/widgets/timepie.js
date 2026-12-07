"use strict";
/* js/widgets/timepie.js — 24 Saat Zaman Dağılımı & Zaman Bloklama widget'ı */

  /* ================= 24 Saat Zaman Dağılımı widget'ı ================= */
  const TIME_PALETTE = ["#FF6B6B","#4ECDC4","#FFD166","#6A67CE","#06D6A0","#EF476F","#118AB2","#F78C6B","#A78BFA","#F472B6"];

  function getTimePieNowInfo() {
    const now = new Date();
    const curHours = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const angleDeg = (curHours / 24) * 360;
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const dayPct = Math.round((curHours / 24) * 100);
    return { curHours, angleDeg, hh, mm, dayPct };
  }

  function formatHourMark(h) {
    const totalMins = ((Math.round(h * 60) % 1440) + 1440) % 1440;
    const hh = Math.floor(totalMins / 60);
    const mm = totalMins % 60;
    return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
  }

  function parseTimeStrToMins(str) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || "").trim());
    if (!m) return null;
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (hh < 0 || hh > 24 || mm < 0 || mm > 59 || (hh === 24 && mm > 0)) return null;
    return hh * 60 + mm;
  }

  function calcTimeRangeHours(startStr, endStr) {
    const s = parseTimeStrToMins(startStr);
    const e = parseTimeStrToMins(endStr);
    if (s === null || e === null || s === e) return null;
    const diffMins = e > s ? (e - s) : (1440 - s + e);
    return Math.round((diffMins / 60) * 100) / 100;
  }

  function formatMinsClock(mins) {
    if (mins === 1440) return "24:00";
    const m = ((Math.round(mins) % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  }

  function addTimePieEntry(w, opts) {
    if (!w) return { ok: false, reason: "invalid" };
    const label = String((opts && opts.label) || "").trim();
    if (!label) return { ok: false, reason: "label" };
    let hours = Number(opts && opts.hours);
    const startTime = (opts && opts.startTime) ? String(opts.startTime).trim() : "";
    const endTime = (opts && opts.endTime) ? String(opts.endTime).trim() : "";
    let hasRange = false;
    if (startTime && endTime) {
      const rh = calcTimeRangeHours(startTime, endTime);
      if (!rh || rh <= 0) return { ok: false, reason: "range" };
      hours = rh;
      hasRange = true;
    }
    if (!hours || hours <= 0) return { ok: false, reason: "hours" };
    const used = (w.timeEntries || []).reduce((s, e) => s + e.hours, 0);
    if (used + hours > 24 + 1e-6) return { ok: false, reason: "overflow" };
    if (!w.timeEntries) w.timeEntries = [];
    const usedColors = new Set(w.timeEntries.map((x) => (x.color || "").toLowerCase()));
    const unusedColor = TIME_PALETTE.find((c) => !usedColors.has(c.toLowerCase()));
    const color = (opts && opts.color) || unusedColor || TIME_PALETTE[w.timeEntries.length % TIME_PALETTE.length];
    const entry = {
      id: uid("t"),
      label: label,
      hours: Math.max(0.1, Math.round(hours * 10) / 10),
      color: color,
    };
    if (hasRange) {
      entry.startTime = formatMinsClock(parseTimeStrToMins(startTime));
      entry.endTime = formatMinsClock(parseTimeStrToMins(endTime));
    }
    w.timeEntries.push(entry);
    return { ok: true, entry: entry, prevUsed: used };
  }

  function reorderTimePieEntries(w, fromId, toId, insertAfter) {
    if (!w || !Array.isArray(w.timeEntries) || !fromId || !toId || fromId === toId) return false;
    const fromIdx = w.timeEntries.findIndex((e) => e.id === fromId);
    if (fromIdx < 0) return false;
    const [moved] = w.timeEntries.splice(fromIdx, 1);
    let toIdx = w.timeEntries.findIndex((e) => e.id === toId);
    if (toIdx < 0) { w.timeEntries.push(moved); return true; }
    if (insertAfter) toIdx += 1;
    w.timeEntries.splice(toIdx, 0, moved);
    return true;
  }

  function formatRemainingMins(mins) {
    const m = Math.max(0, Math.ceil(mins));
    if (m <= 0) return "< 1 dk kaldı";
    if (m < 60) return m + " dk kaldı";
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return h + " sa" + (rem ? " " + rem + " dk" : "") + " kaldı";
  }

  function buildTimePieHtml(w) {
    if (w && w.timeViewMode !== "blocks") w.timeViewMode = "blocks";
    const entries = w.timeEntries || [];
    const rawUsed = entries.reduce((s, e) => s + e.hours, 0);
    const totalUsed = Math.round(rawUsed * 10) / 10;
    const remaining = Math.max(0, Math.round((24 - totalUsed) * 10) / 10);
    const nowInfo = getTimePieNowInfo();
    const dayStartMins = parseTimeStrToMins(w.timeDayStart) || 0;
    const dayStartStr = formatMinsClock(dayStartMins === 1440 ? 0 : dayStartMins);
    const nowMins = nowInfo.curHours * 60;
    const nowRel = (nowMins - dayStartMins + 1440) % 1440;

    const topBarHtml =
      '<div class="tp-view-bar">' +
        '<label class="tp-daystart-wrap" title="Güne başlama saati">' +
          '<span class="tp-daystart-lbl">Başlangıç</span>' +
          '<input type="time" class="tp-daystart-input" value="' + dayStartStr + '">' +
        '</label>' +
        '<span class="tp-view-meta">' + totalUsed + '/24 sa</span>' +
      '</div>';

    let curRel = 0;
    const blocksParts = [];
    entries.forEach((e, idx) => {
      const sCustom = parseTimeStrToMins(e.startTime);
      const eCustom = parseTimeStrToMins(e.endTime);
      const isCustom = sCustom !== null && eCustom !== null;
      let sRel, eRel, startStr, endStr;
      if (isCustom) {
        sRel = (sCustom - dayStartMins + 1440) % 1440;
        const durMins = eCustom > sCustom ? (eCustom - sCustom) : (1440 - sCustom + eCustom);
        eRel = sRel + durMins;
        if (idx > 0 && sRel > curRel + 4) {
          const gapHrs = Math.round(((sRel - curRel) / 60) * 10) / 10;
          blocksParts.push(
            '<div class="tp-block-gap"><span>' + formatMinsClock((dayStartMins + curRel) % 1440) + "–" + e.startTime + ' · ' + gapHrs + ' sa boş</span></div>'
          );
        }
        startStr = e.startTime;
        endStr = e.endTime;
        curRel = eRel;
      } else {
        sRel = curRel;
        const durMins = Math.round(e.hours * 60);
        eRel = sRel + durMins;
        startStr = formatMinsClock((dayStartMins + sRel) % 1440);
        endStr = (dayStartMins === 0 && eRel >= 1440) ? "24:00" : formatMinsClock((dayStartMins + eRel) % 1440);
        curRel = eRel;
      }
      const isActive = nowRel >= sRel && nowRel < eRel;
      const progPct = isActive ? Math.min(100, Math.max(0, ((nowRel - sRel) / Math.max(1, eRel - sRel)) * 100)) : 0;
      const leftTxt = isActive ? formatRemainingMins(eRel - nowRel) : "";
      blocksParts.push(
        '<div class="tp-block-card' + (isCustom ? " is-custom-range" : "") + (isActive ? " is-active-now" : "") + '" draggable="true" data-id="' + e.id + '" data-start-rel="' + sRel + '" data-end-rel="' + eRel + '" style="--blk-color:' + e.color + ';flex-grow:' + Math.max(0.5, e.hours) + ';" title="Sürükle: sırayı değiştir · Tıkla: düzenle">' +
          '<i class="tp-block-prog" style="width:' + progPct.toFixed(1) + '%"></i>' +
          '<span class="tp-drag-grip" aria-hidden="true">⋮⋮</span>' +
          '<div class="fm-color-swatch-wrap tp-dot-wrap">' +
            '<div class="fm-color-swatch-visual" style="background:' + e.color + '"></div>' +
            '<input type="color" class="fm-color-hidden tp-color-input" data-id="' + e.id + '" value="' + e.color + '">' +
          '</div>' +
          '<div class="tp-block-info">' +
            '<span class="tp-label">' + escapeHtml(e.label) + '</span>' +
            '<div class="tp-block-sub">' +
              '<span class="tp-block-range' + (isCustom ? " is-pinned" : "") + '" title="Saat aralığını düzenlemek için tıkla">' + startStr + "–" + endStr + '</span>' +
              '<span class="tp-now-left"' + (isActive ? "" : " hidden") + '>' + escapeHtml(leftTxt) + '</span>' +
            '</div>' +
          '</div>' +
          '<span class="tp-hours">' + (Math.round(e.hours * 10) / 10) + ' sa</span>' +
          '<button class="tp-del" data-id="' + e.id + '">' + ICON.close + '</button>' +
        '</div>'
      );
    });
    const blocksHtml = blocksParts.join("");
    const freeBlockHtml = remaining > 0.01
      ? '<div class="tp-block-free" style="flex-grow:' + Math.max(0.5, remaining) + ';"><span>' + remaining + ' sa boş zaman</span></div>'
      : "";
    const nowPct = Math.min(100, Math.max(0, (nowRel / 1440) * 100));
    const bodyHtml =
      '<div class="tp-blocks-stage">' +
        '<div class="tp-blocks-list">' +
          (entries.length ? (blocksHtml + freeBlockHtml) : '<div class="tp-empty">Henüz zaman bloğu yok</div>') +
        '</div>' +
        '<div class="tp-blocks-now-line" style="top:' + nowPct.toFixed(2) + '%" title="Şu an: ' + nowInfo.hh + ":" + nowInfo.mm + '">' +
          '<span class="tp-blocks-now-tag">' + nowInfo.hh + ":" + nowInfo.mm + '</span>' +
        '</div>' +
      '</div>';

    const rangeOpen = !!w._rangeRowOpen;
    return (
      '<div class="timepie-content tp-mode-blocks" data-day-start="' + dayStartMins + '">' +
        topBarHtml +
        bodyHtml +
        '<div class="tp-add-row">' +
          '<input type="text" class="tp-label-input" placeholder="Ör: Uyku" maxlength="20">' +
          '<div class="tp-hours-wrap">' +
            '<input type="number" class="tp-hours-input" placeholder="Saat" min="0.5" max="24" step="0.5">' +
            '<div class="tp-hours-steppers">' +
              '<button type="button" class="tp-step-btn tp-step-up" tabindex="-1" title="+0.5 saat">▲</button>' +
              '<button type="button" class="tp-step-btn tp-step-down" tabindex="-1" title="-0.5 saat">▼</button>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="tp-range-toggle' + (rangeOpen ? " active" : "") + '" title="Özel saat aralığı (örn. 09:30–11:45)">' + ICON.clock + '</button>' +
          '<button class="tp-add-btn">Ekle</button>' +
        "</div>" +
        '<div class="tp-range-row"' + (rangeOpen ? "" : " hidden") + '>' +
          '<input type="time" class="tp-start-input" title="Başlangıç saati">' +
          '<span class="tp-range-dash">–</span>' +
          '<input type="time" class="tp-end-input" title="Bitiş saati">' +
          '<span class="tp-range-calc"></span>' +
        '</div>' +
        '<div class="tp-warning">24 saati aşıyor — daha düşük bir saat gir ya da mevcut bir kategoriyi sil.</div>' +
      "</div>"
    );
  }

  function updateTimePieLiveIndicator(el) {
    const info = getTimePieNowInfo();
    const wrap = el.querySelector(".timepie-content");
    const dayStartMins = wrap ? (parseInt(wrap.dataset.dayStart, 10) || 0) : 0;
    const nowRel = (info.curHours * 60 - dayStartMins + 1440) % 1440;
    const nowLine = el.querySelector(".tp-blocks-now-line");
    if (nowLine) {
      const nowPct = Math.min(100, Math.max(0, (nowRel / 1440) * 100));
      nowLine.style.top = nowPct.toFixed(2) + "%";
      const tag = nowLine.querySelector(".tp-blocks-now-tag");
      if (tag) tag.textContent = info.hh + ":" + info.mm;
    }
    el.querySelectorAll(".tp-block-card").forEach((card) => {
      const sRel = parseFloat(card.dataset.startRel);
      const eRel = parseFloat(card.dataset.endRel);
      if (isNaN(sRel) || isNaN(eRel)) return;
      const isActive = nowRel >= sRel && nowRel < eRel;
      card.classList.toggle("is-active-now", isActive);
      const prog = card.querySelector(".tp-block-prog");
      if (prog) {
        const pct = isActive ? Math.min(100, Math.max(0, ((nowRel - sRel) / Math.max(1, eRel - sRel)) * 100)) : 0;
        prog.style.width = pct.toFixed(1) + "%";
      }
      const leftEl = card.querySelector(".tp-now-left");
      if (leftEl) {
        if (isActive) {
          leftEl.textContent = formatRemainingMins(eRel - nowRel);
          leftEl.hidden = false;
        } else {
          leftEl.hidden = true;
        }
      }
    });
  }

  function wireTimePieWidget(el, w) {
    if (w._lastAnimUsed === undefined) {
      w._lastAnimUsed = (w.timeEntries || []).reduce((s, e) => s + e.hours, 0);
    }
    function wireInner() {
      const wrap = el.querySelector(".timepie-content");
      wrap.addEventListener("pointerdown", (e) => e.stopPropagation());

      // Güne başlama saati seçici
      const dayStartInp = wrap.querySelector(".tp-daystart-input");
      if (dayStartInp) {
        dayStartInp.addEventListener("change", (e) => {
          e.stopPropagation();
          const mins = parseTimeStrToMins(dayStartInp.value);
          w.timeDayStart = mins !== null ? formatMinsClock(mins === 1440 ? 0 : mins) : "00:00";
          scheduleSave();
          rerender(false);
        });
      }

      // Blok (.tp-block-card) sürükle-bırak sıralama
      let dragEntryId = null;
      const draggables = wrap.querySelectorAll(".tp-block-card[draggable='true']");
      draggables.forEach((row) => {
        row.addEventListener("dragstart", (e) => {
          dragEntryId = row.dataset.id;
          row.classList.add("tp-dragging");
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", dragEntryId || "");
          }
        });
        row.addEventListener("dragend", () => {
          dragEntryId = null;
          row.classList.remove("tp-dragging");
          wrap.querySelectorAll(".tp-drop-before, .tp-drop-after").forEach((x) => x.classList.remove("tp-drop-before", "tp-drop-after"));
        });
        row.addEventListener("dragover", (e) => {
          if (!dragEntryId || dragEntryId === row.dataset.id) return;
          e.preventDefault();
          const r = row.getBoundingClientRect();
          const after = e.clientY > (r.top + r.height / 2);
          row.classList.toggle("tp-drop-before", !after);
          row.classList.toggle("tp-drop-after", after);
        });
        row.addEventListener("dragleave", () => {
          row.classList.remove("tp-drop-before", "tp-drop-after");
        });
        row.addEventListener("drop", (e) => {
          if (!dragEntryId || dragEntryId === row.dataset.id) return;
          e.preventDefault();
          e.stopPropagation();
          const r = row.getBoundingClientRect();
          const after = e.clientY > (r.top + r.height / 2);
          const fromId = dragEntryId;
          dragEntryId = null;
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          if (reorderTimePieEntries(w, fromId, row.dataset.id, after)) {
            scheduleSave();
            rerender(false);
          }
        });
      });

      wrap.querySelectorAll(".tp-del").forEach((btn) => {
        btn.addEventListener("click", () => {
          const prevUsed = (w.timeEntries || []).reduce((s, e) => s + e.hours, 0);
          w.timeEntries = w.timeEntries.filter((e) => e.id !== btn.dataset.id);
          scheduleSave();
          rerender(true, prevUsed);
        });
      });
      wrap.querySelectorAll(".tp-color-input").forEach((inp) => {
        inp.addEventListener("input", (e) => {
          const entry = w.timeEntries.find((x) => x.id === inp.dataset.id);
          if (!entry) return;
          entry.color = e.target.value;
          const swatch = inp.parentElement && inp.parentElement.querySelector(".fm-color-swatch-visual");
          if (swatch) swatch.style.background = entry.color;
          const slice = wrap.querySelector('.tp-slice[data-id="' + entry.id + '"]');
          if (slice) slice.setAttribute("stroke", entry.color);
          const blk = wrap.querySelector('.tp-block-card[data-id="' + entry.id + '"]');
          if (blk) blk.style.setProperty("--blk-color", entry.color);
          scheduleSave();
        });
      });
      wrap.querySelectorAll(".tp-label, .tp-hours").forEach((elPart) => {
        elPart.style.cursor = "pointer";
        elPart.title = "Düzenlemek için tıkla";
        elPart.addEventListener("click", async (e) => {
          e.stopPropagation();
          const itemEl = elPart.closest(".tp-item, .tp-block-card");
          const entry = itemEl ? (w.timeEntries || []).find((x) => x.id === itemEl.dataset.id) : null;
          if (!entry) return;
          const newLabel = await nhPrompt({ title: "Dilimi Düzenle", message: "Etiket:", defaultValue: entry.label, confirmText: "İleri" });
          if (newLabel === null) return;
          const newHoursStr = await nhPrompt({ title: "Dilimi Düzenle", message: "Saat (0.1 - 24):", defaultValue: String(entry.hours), confirmText: "Kaydet" });
          if (newHoursStr === null) return;
          const nh = parseFloat(String(newHoursStr).replace(",", "."));
          if (!nh || nh <= 0) { showToast("Geçerli bir saat değeri girin"); return; }
          const otherUsed = (w.timeEntries || []).filter((x) => x.id !== entry.id).reduce((s, x) => s + x.hours, 0);
          if (otherUsed + nh > 24 + 1e-6) { showToast("Toplam 24 saati aşıyor"); return; }
          const prevUsed = (w.timeEntries || []).reduce((s, x) => s + x.hours, 0);
          const roundedNh = Math.max(0.1, Math.round(nh * 10) / 10);
          entry.label = newLabel.trim() || entry.label;
          if (Math.abs(roundedNh - entry.hours) > 1e-6) {
            delete entry.startTime;
            delete entry.endTime;
          }
          entry.hours = roundedNh;
          scheduleSave();
          rerender(true, prevUsed);
        });
      });
      wrap.querySelectorAll(".tp-block-range").forEach((rEl) => {
        rEl.style.cursor = "pointer";
        rEl.addEventListener("click", async (e) => {
          e.stopPropagation();
          const itemEl = rEl.closest(".tp-block-card");
          const entry = itemEl ? (w.timeEntries || []).find((x) => x.id === itemEl.dataset.id) : null;
          if (!entry) return;
          const defRange = (entry.startTime && entry.endTime) ? (entry.startTime + "-" + entry.endTime) : "";
          const inp = await nhPrompt({
            title: "Özel Saat Aralığı",
            message: "Örn: 09:30-11:45 (otomatik sıralamaya dönmek için boş bırak):",
            defaultValue: defRange,
            allowEmpty: true,
            confirmText: "Kaydet",
          });
          if (inp === null) return;
          const clean = inp.trim();
          const prevUsed = (w.timeEntries || []).reduce((s, x) => s + x.hours, 0);
          if (!clean) {
            delete entry.startTime;
            delete entry.endTime;
            scheduleSave();
            rerender(false, prevUsed);
            return;
          }
          const parts = clean.split(/[-–]/).map((x) => x.trim());
          if (parts.length !== 2) { showToast("Biçim: 09:30-11:45"); return; }
          const rh = calcTimeRangeHours(parts[0], parts[1]);
          if (!rh || rh <= 0) { showToast("Geçerli bir saat aralığı girin"); return; }
          const otherUsed = (w.timeEntries || []).filter((x) => x.id !== entry.id).reduce((s, x) => s + x.hours, 0);
          if (otherUsed + rh > 24 + 1e-6) { showToast("Toplam 24 saati aşıyor"); return; }
          entry.startTime = formatMinsClock(parseTimeStrToMins(parts[0]));
          entry.endTime = formatMinsClock(parseTimeStrToMins(parts[1]));
          entry.hours = Math.max(0.1, Math.round(rh * 10) / 10);
          scheduleSave();
          rerender(true, prevUsed);
        });
      });

      const addBtn = wrap.querySelector(".tp-add-btn");
      const labelInput = wrap.querySelector(".tp-label-input");
      const hoursInput = wrap.querySelector(".tp-hours-input");
      const stepUpBtn = wrap.querySelector(".tp-step-up");
      const stepDownBtn = wrap.querySelector(".tp-step-down");
      const adjustHours = (delta) => {
        if (!hoursInput) return;
        const cur = parseFloat(String(hoursInput.value || "").replace(",", "."));
        const base = Number.isFinite(cur) ? cur : 0;
        const next = Math.min(24, Math.max(0.5, Math.round((base + delta) * 2) / 2));
        hoursInput.value = String(next);
        hoursInput.focus();
      };
      if (stepUpBtn) stepUpBtn.addEventListener("click", (e) => { e.stopPropagation(); adjustHours(0.5); });
      if (stepDownBtn) stepDownBtn.addEventListener("click", (e) => { e.stopPropagation(); adjustHours(-0.5); });
      const rangeToggleBtn = wrap.querySelector(".tp-range-toggle");
      const rangeRowEl = wrap.querySelector(".tp-range-row");
      const startInput = wrap.querySelector(".tp-start-input");
      const endInput = wrap.querySelector(".tp-end-input");
      const rangeCalcEl = wrap.querySelector(".tp-range-calc");
      const warningEl = wrap.querySelector(".tp-warning");

      function updateRangeCalc() {
        if (!startInput || !endInput) return;
        const rh = calcTimeRangeHours(startInput.value, endInput.value);
        if (rh && rh > 0) {
          hoursInput.value = String(Math.round(rh * 10) / 10);
          if (rangeCalcEl) rangeCalcEl.textContent = (Math.round(rh * 10) / 10) + " sa";
        } else if (rangeCalcEl) {
          rangeCalcEl.textContent = "";
        }
      }
      if (rangeToggleBtn && rangeRowEl) {
        rangeToggleBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          w._rangeRowOpen = !w._rangeRowOpen;
          rangeRowEl.hidden = !w._rangeRowOpen;
          rangeToggleBtn.classList.toggle("active", !!w._rangeRowOpen);
          if (w._rangeRowOpen && startInput) startInput.focus();
        });
      }
      if (startInput) startInput.addEventListener("input", updateRangeCalc);
      if (endInput) endInput.addEventListener("input", updateRangeCalc);

      addBtn.addEventListener("click", () => {
        const useRange = !!(rangeRowEl && !rangeRowEl.hidden && startInput && endInput && startInput.value && endInput.value);
        const res = addTimePieEntry(w, {
          label: labelInput.value,
          hours: parseFloat(hoursInput.value),
          startTime: useRange ? startInput.value : "",
          endTime: useRange ? endInput.value : "",
        });
        if (!res.ok) {
          if (res.reason === "overflow") warningEl.style.display = "block";
          return;
        }
        warningEl.style.display = "none";
        labelInput.value = "";
        hoursInput.value = "";
        if (startInput) startInput.value = "";
        if (endInput) endInput.value = "";
        if (rangeCalcEl) rangeCalcEl.textContent = "";
        scheduleSave();
        rerender(true, res.prevUsed, res.entry.id);
        const nextLabel = el.querySelector(".tp-label-input");
        if (nextLabel) nextLabel.focus();
      });
      labelInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (!hoursInput.value) hoursInput.focus();
          else addBtn.click();
        }
      });
      hoursInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addBtn.click();
        }
      });
    }
    function rerender(animate, fromUsed, newItemId) {
      const prevList = el.querySelector(".tp-list, .tp-blocks-stage");
      const prevScroll = prevList ? prevList.scrollTop : 0;
      el.querySelector(".timepie-content").outerHTML = buildTimePieHtml(w, !!animate);
      wireInner();
      const nextList = el.querySelector(".tp-list, .tp-blocks-stage");
      if (nextList && prevScroll > 0) nextList.scrollTop = prevScroll;
      if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
      const newUsed = (w.timeEntries || []).reduce((s, e) => s + e.hours, 0);
      if (animate) {
        const numEl = el.querySelector(".tp-total-text");
        const startVal = fromUsed !== undefined ? fromUsed : (w._lastAnimUsed || 0);
        animateNumberTicker(numEl, startVal, newUsed, 460, (v) => {
          const rounded = Math.round(v * 10) / 10;
          return (Number.isInteger(rounded) ? rounded : rounded.toFixed(1)) + "/24";
        });
      }
      w._lastAnimUsed = newUsed;
      if (newItemId) {
        const rowEl = el.querySelector('.tp-item[data-id="' + newItemId + '"]');
        if (rowEl) rowEl.classList.add("tp-item-enter");
      }
    }
    wireInner();
  }


if (window.NHWidgets) NHWidgets.register("timepie", { buildHtml: buildTimePieHtml, wire: wireTimePieWidget });
