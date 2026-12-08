"use strict";
/* js/widgets/note-reminders.js — Not widget'ları için hatırlatıcı / alarm sistemi */

  /* ================= Not Widget'ları İçin Alarm / Hatırlatıcı Sistemi ================= */
  function getActiveNoteReminders(w) {
    if (!w || !Array.isArray(w.noteReminders)) return [];
    return w.noteReminders.filter((r) => r && r.enabled && !r.fired);
  }

  function formatNoteReminderShort(r) {
    if (!r) return "";
    if (r.targetAt) {
      const d = new Date(r.targetAt);
      if (!isNaN(d.getTime())) {
        const now = new Date();
        const isToday = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
        const hh = String(d.getHours()).padStart(2, "0");
        const mm = String(d.getMinutes()).padStart(2, "0");
        if (isToday) return hh + ":" + mm;
        const day = String(d.getDate()).padStart(2, "0");
        const mon = String(d.getMonth() + 1).padStart(2, "0");
        return day + "/" + mon + " " + hh + ":" + mm;
      }
    }
    return r.time || "";
  }

  function getNoteReminderButtonHtml(w) {
    const active = getActiveNoteReminders(w);
    active.sort((a, b) => (a.targetAt || 0) - (b.targetAt || 0));
    const next = active[0];
    const badge = next ? '<span class="nrb-time">' + escapeHtml(formatNoteReminderShort(next)) + '</span>' : '';
    return (
      '<button type="button" class="tb-icon-btn note-reminder-btn' + (active.length ? " has-reminder" : "") + '" title="' + (active.length ? "Not Hatırlatıcısı (" + active.length + " aktif)" : "Nota Hatırlatıcı / Alarm Kur") + '">' +
        (ICON.bell || "🔔") +
        badge +
      '</button>'
    );
  }

  function refreshNoteReminderBtn(el, w) {
    if (!el || !w) return;
    const btn = el.querySelector(".note-reminder-btn");
    if (!btn) return;
    const active = getActiveNoteReminders(w);
    active.sort((a, b) => (a.targetAt || 0) - (b.targetAt || 0));
    const next = active[0];
    btn.classList.toggle("has-reminder", active.length > 0);
    btn.title = active.length ? "Not Hatırlatıcısı (" + active.length + " aktif)" : "Nota Hatırlatıcı / Alarm Kur";
    btn.innerHTML = (ICON.bell || "🔔") + (next ? '<span class="nrb-time">' + escapeHtml(formatNoteReminderShort(next)) + '</span>' : '');
  }

  function getNoteSummarySnippet(w) {
    if (!w) return "";
    if (w.password && isNoteLocked(w)) return "🔒 Şifreli Not";
    if (w.type === "text" && Array.isArray(w.blocks) && w.blocks.length) {
      for (let i = 0; i < w.blocks.length; i++) {
        const b = w.blocks[i];
        const txt = typeof stripHtmlToPlainText === "function" ? stripHtmlToPlainText(b.html || "") : (b.html || "").replace(/<[^>]*>/g, "").trim();
        if (txt) return txt.length > 70 ? txt.slice(0, 70) + "…" : txt;
      }
    }
    const raw = typeof stripHtmlToPlainText === "function" ? stripHtmlToPlainText(w.content || "") : (w.content || "").replace(/<[^>]*>/g, "").trim();
    return raw.length > 70 ? raw.slice(0, 70) + "…" : raw;
  }

  function triggerNoteReminderAlarm(w, reminder, fromQueue) {
    if (!fromQueue && document.getElementById("alarm-active-banner")) {
      pendingAlarmQueue.push({ kind: "note", w, item: reminder });
      return;
    }
    stopActiveAlarmNotification();

    // 1. Yenilenen ritmik çevre ışık efekti & haptik ekran vurgusu
    ensureAlarmFlashOverlay();

    const widgetEl = getWidgetEl(w.id);
    if (widgetEl) widgetEl.classList.add("alarm-ringing");

    // 2. Üst bildirim banner'ı (Nota Git / Çoklu Erteleme / Sustur)
    const banner = document.createElement("div");
    banner.id = "alarm-active-banner";
    banner.className = "alarm-active-banner has-snooze-bar";
    const noteTitle = w.title || "Not Hatırlatıcısı";
    const customLabel = (reminder && reminder.label) ? reminder.label : "";
    const snippet = getNoteSummarySnippet(w);
    const subText = customLabel ? (customLabel + (snippet ? " · " + snippet : "")) : (snippet || "Hatırlatıcı zamanı geldi");
    const timeText = formatNoteReminderShort(reminder);

    banner.innerHTML =
      '<div class="aab-top">' +
        '<div class="aab-icon">' + (ICON.bell || "🔔") + '</div>' +
        '<div class="aab-body">' +
          '<div class="aab-title">NOT HATIRLATICISI · ' + escapeHtml(noteTitle) + (timeText ? ' (' + escapeHtml(timeText) + ')' : '') + '</div>' +
          '<div class="aab-sub">' + escapeHtml(subText) + '</div>' +
        '</div>' +
        '<div class="aab-actions">' +
          '<button type="button" class="aab-goto-btn">Nota Git</button>' +
          '<button type="button" class="aab-dismiss-btn">Sustur</button>' +
        '</div>' +
      '</div>' +
      (typeof buildSnoozeRowHtml === "function" ? buildSnoozeRowHtml() : '');
    ["pointerdown", "mousedown", "click"].forEach((ev) => banner.addEventListener(ev, (e) => e.stopPropagation()));
    document.body.appendChild(banner);
    if (typeof sendNativeReminderNotification === "function") {
      sendNativeReminderNotification(noteTitle, subText);
    }

    banner.querySelector(".aab-goto-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      stopActiveAlarmNotification();
      if (document.body.classList.contains("mobile-ui-active") && w && w.type === "calendar" && window.NHMobile && typeof window.NHMobile.setTab === "function") {
        window.NHMobile.setTab("today");
      } else if (typeof bringNoteToFront === "function") {
        bringNoteToFront(w.id);
      }
      flushNextQueuedAlarm();
    });

    banner.querySelector(".aab-dismiss-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      stopActiveAlarmNotification();
      flushNextQueuedAlarm();
    });

    banner.querySelectorAll(".aab-snooze-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        stopActiveAlarmNotification();
        const preset = btn.dataset.snooze || "5m";
        const snoozeTarget = typeof computeSnoozeTargetMs === "function"
          ? computeSnoozeTargetMs(preset, Date.now())
          : (Date.now() + 5 * 60000);
        const sd = new Date(snoozeTarget);
        const sHH = String(sd.getHours()).padStart(2, "0");
        const sMM = String(sd.getMinutes()).padStart(2, "0");
        if (!Array.isArray(w.noteReminders)) w.noteReminders = [];
        w.noteReminders.unshift({
          id: uid("nrem"),
          targetAt: snoozeTarget,
          time: sHH + ":" + sMM,
          label: (reminder && reminder.label ? reminder.label.replace(/ \(Ertelendi\)$/, "") + " (Ertelendi)" : "Ertelenen Hatırlatıcı"),
          enabled: true,
          fired: false,
        });
        scheduleSave();
        const el = getWidgetEl(w.id);
        if (el) refreshNoteReminderBtn(el, w);
        if (typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
        showToast("Hatırlatıcı ertelendi (" + btn.textContent + " · " + sHH + ":" + sMM + ")");
        flushNextQueuedAlarm();
      });
    });

    // 3. Sesli bildirim
    const soundCfg = (window.NHSounds && window.NHSounds.getConfig()) || null;
    const nhAlarmEv = soundCfg && soundCfg.events && soundCfg.events.alarm;
    const nhAlarmCustom = nhAlarmEv && nhAlarmEv.customAudio;
    const alarmVol = nhAlarmEv && nhAlarmEv.volume != null ? Math.max(0, Math.min(1, Number(nhAlarmEv.volume))) : 0.85;
    const tone = getEffectiveClockTone(w);
    const hasExplicitSynthTone = !!(w && w.clockAlarmTone && w.clockAlarmTone !== "custom");
    const customData = (w && w.clockCustomSoundData) || (state && state.clockCustomSoundData) || (!hasExplicitSynthTone ? nhAlarmCustom : null) || null;
    if ((tone === "custom" || (!hasExplicitSynthTone && nhAlarmCustom)) && customData) {
      try {
        const thisAudio = new Audio(customData);
        activeCustomAlarmAudio = thisAudio;
        thisAudio.loop = true;
        thisAudio.volume = alarmVol;
        thisAudio.play().catch((err) => {
          if (activeCustomAlarmAudio !== thisAudio || (err && err.name === "AbortError")) return;
          playAlarmChimeBurst("cyber");
          activeAlarmLoopTimer = setInterval(() => playAlarmChimeBurst("cyber"), 2200);
        });
      } catch (err) {
        playAlarmChimeBurst("cyber");
        activeAlarmLoopTimer = setInterval(() => playAlarmChimeBurst("cyber"), 2200);
      }
    } else if (alarmVol > 0.001) {
      playAlarmChimeBurst(tone);
      activeAlarmLoopTimer = setInterval(() => playAlarmChimeBurst(tone), 2200);
    }
    activeAlarmAutoStopTimer = setTimeout(() => {
      stopActiveAlarmNotification();
      flushNextQueuedAlarm();
    }, 35000);
  }

  function openNoteReminderPopover(w, el, anchorBtn) {
    closeAnyPopover();
    if (!Array.isArray(w.noteReminders)) w.noteReminders = [];
    const pop = document.createElement("div");
    pop.className = "popover clock-alarm-popover note-reminder-popover";

    function toLocalDatetimeInputVal(d) {
      const yr = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, "0");
      const da = String(d.getDate()).padStart(2, "0");
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      return yr + "-" + mo + "-" + da + "T" + hh + ":" + mm;
    }

    function renderPopContent() {
      const defDate = new Date(Date.now() + 15 * 60000);
      const defDtStr = toLocalDatetimeInputVal(defDate);
      const listHtml = w.noteReminders.length
        ? w.noteReminders.map((r) =>
            '<div class="ca-list-item' + (r.enabled && !r.fired ? " is-on" : " is-off") + '" data-id="' + r.id + '">' +
              '<input type="checkbox" class="ca-item-toggle" data-id="' + r.id + '"' + (r.enabled && !r.fired ? " checked" : "") + ' title="Aç / Kapat">' +
              '<span class="ca-item-time">' + escapeHtml(formatNoteReminderShort(r)) + '</span>' +
              '<span class="ca-item-label">' + escapeHtml(r.label || w.title || "Not Hatırlatıcısı") + (r.fired ? " (Çaldı)" : "") + '</span>' +
              '<button type="button" class="ca-item-del" data-id="' + r.id + '" title="Sil">' + ICON.close + '</button>' +
            '</div>'
          ).join("")
        : '<div class="tp-empty">Bu not için kurulu hatırlatıcı yok</div>';

      const customData = w.clockCustomSoundData || state.clockCustomSoundData || null;
      const customName = w.clockCustomSoundName || state.clockCustomSoundName || "Özel Ses";
      const curTone = getEffectiveClockTone(w);

      pop.innerHTML =
        '<div class="panel-header"><span>' + (ICON.bell || "🔔") + ' Not Hatırlatıcısı — ' + escapeHtml(w.title || "Not") + '</span><button class="panel-close-btn">' + ICON.close + '</button></div>' +
        '<div class="ca-quick-row">' +
          '<button type="button" class="ca-quick-btn" data-add-min="5">+5 dk</button>' +
          '<button type="button" class="ca-quick-btn" data-add-min="15">+15 dk</button>' +
          '<button type="button" class="ca-quick-btn" data-add-min="30">+30 dk</button>' +
          '<button type="button" class="ca-quick-btn" data-add-min="60">+1 sa</button>' +
          '<button type="button" class="ca-quick-btn" data-tomorrow-9="1">Yarın 09:00</button>' +
        '</div>' +
        '<div class="ca-add-form nr-add-form">' +
          '<input type="datetime-local" class="ca-dt-input" value="' + defDtStr + '">' +
          '<input type="text" class="ca-label-input" placeholder="Hatırlatma notu (opsiyonel)..." maxlength="42">' +
          '<button type="button" class="ca-add-btn">Kur</button>' +
        '</div>' +
        '<div class="ca-list">' + listHtml + '</div>' +
        '<div class="ca-sound-section">' +
          '<div class="ca-sound-header">' +
            '<span>Bildirim Sesi</span>' +
            '<label class="ca-upload-sound-btn" title="Bilgisayardan özel ses dosyası yükle">' +
              ICON.upload + ' <span>Özel Ses</span>' +
              '<input type="file" class="ca-sound-file-input" accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac" style="display:none;">' +
            '</label>' +
          '</div>' +
          '<div class="ca-tone-chips">' +
            '<button type="button" class="ca-tone-chip' + (curTone === "cyber" ? " active" : "") + '" data-tone="cyber">Siber</button>' +
            '<button type="button" class="ca-tone-chip' + (curTone === "radar" ? " active" : "") + '" data-tone="radar">Radar</button>' +
            '<button type="button" class="ca-tone-chip' + (curTone === "bell" ? " active" : "") + '" data-tone="bell">Çan</button>' +
            (customData
              ? '<button type="button" class="ca-tone-chip ca-tone-custom' + (curTone === "custom" ? " active" : "") + '" data-tone="custom" title="' + escapeHtml(customName) + '">' +
                  '<span>🎵 ' + escapeHtml(customName.length > 14 ? customName.slice(0, 14) + "…" : customName) + '</span>' +
                  '<span class="ca-custom-sound-del" title="Özel sesi kaldır">×</span>' +
                '</button>'
              : '') +
          '</div>' +
        '</div>' +
        '<div class="ca-footer">' +
          '<button type="button" class="ca-test-btn">' + (ICON.bell || "🔔") + ' Not Hatırlatıcısını Test Et</button>' +
        '</div>';

      pop.querySelector(".panel-close-btn").addEventListener("click", () => pop.remove());

      const dtInp = pop.querySelector(".ca-dt-input");
      const labelInp = pop.querySelector(".ca-label-input");
      const addBtn = pop.querySelector(".ca-add-btn");

      function addReminderAt(targetMs, labelStr) {
        if (!targetMs || isNaN(targetMs)) return;
        const d = new Date(targetMs);
        const tStr = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
        w.noteReminders.push({
          id: uid("nrem"),
          targetAt: targetMs,
          time: tStr,
          label: (labelStr || "").trim(),
          enabled: true,
          fired: false,
        });
        scheduleSave();
        refreshNoteReminderBtn(el, w);
        renderPopContent();
        showToast("Not hatırlatıcısı kuruldu: " + formatNoteReminderShort({ targetAt: targetMs, time: tStr }));
      }

      addBtn.addEventListener("click", () => {
        const parsed = new Date(dtInp.value).getTime();
        if (isNaN(parsed)) {
          showToast("Geçerli bir tarih ve saat seçin");
          return;
        }
        if (parsed <= Date.now()) {
          showToast("Geçmiş bir tarih seçilemez");
          return;
        }
        addReminderAt(parsed, labelInp.value);
      });

      labelInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          addBtn.click();
        }
      });

      pop.querySelectorAll(".ca-quick-btn").forEach((qBtn) => {
        qBtn.addEventListener("click", () => {
          if (qBtn.dataset.tomorrow9) {
            const tm = new Date();
            tm.setDate(tm.getDate() + 1);
            tm.setHours(9, 0, 0, 0);
            addReminderAt(tm.getTime(), labelInp.value.trim() || "Sabah Hatırlatıcısı");
            return;
          }
          const mins = parseInt(qBtn.dataset.addMin, 10) || 15;
          addReminderAt(Date.now() + mins * 60000, labelInp.value.trim() || ("+" + mins + " dk hatırlatıcı"));
        });
      });

      pop.querySelectorAll(".ca-item-toggle").forEach((chk) => {
        chk.addEventListener("change", () => {
          const item = w.noteReminders.find((x) => x.id === chk.dataset.id);
          if (item) {
            item.enabled = chk.checked;
            if (chk.checked) {
              item.fired = false;
              if (item.targetAt && item.targetAt <= Date.now()) {
                item.targetAt = Date.now() + 60 * 1000;
                const nd = new Date(item.targetAt);
                item.time = String(nd.getHours()).padStart(2, "0") + ":" + String(nd.getMinutes()).padStart(2, "0");
                showToast("Hatırlatıcı +1 dk sonraya ayarlandı (" + item.time + ")");
              }
            }
            scheduleSave();
            refreshNoteReminderBtn(el, w);
            renderPopContent();
          }
        });
      });

      pop.querySelectorAll(".ca-item-del").forEach((delBtn) => {
        delBtn.addEventListener("click", () => {
          w.noteReminders = w.noteReminders.filter((x) => x.id !== delBtn.dataset.id);
          scheduleSave();
          refreshNoteReminderBtn(el, w);
          renderPopContent();
        });
      });

      pop.querySelectorAll(".ca-tone-chip").forEach((tBtn) => {
        tBtn.addEventListener("click", (e) => {
          if (e.target.closest(".ca-custom-sound-del")) return;
          const chosenTone = tBtn.dataset.tone;
          w.clockAlarmTone = chosenTone;
          scheduleSave();
          pop.querySelectorAll(".ca-tone-chip").forEach((c) => c.classList.toggle("active", c === tBtn));
          if (chosenTone === "custom") {
            const cData = w.clockCustomSoundData || state.clockCustomSoundData;
            if (cData) {
              try {
                const previewAudio = new Audio(cData);
                previewAudio.volume = 0.8;
                previewAudio.play();
                setTimeout(() => { previewAudio.pause(); }, 1800);
              } catch (err) { /* yoksay */ }
            }
          } else {
            playAlarmChimeBurst(chosenTone);
          }
        });
      });

      const delCustomSoundBtn = pop.querySelector(".ca-custom-sound-del");
      if (delCustomSoundBtn) {
        delCustomSoundBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const hadWidgetSound = !!w.clockCustomSoundData;
          w.clockCustomSoundData = null;
          w.clockCustomSoundName = null;
          if (!hadWidgetSound) {
            state.clockCustomSoundData = null;
            state.clockCustomSoundName = null;
          }
          if (w.clockAlarmTone === "custom") w.clockAlarmTone = "cyber";
          scheduleSave();
          renderPopContent();
          showToast("Özel bildirim sesi kaldırıldı");
        });
      }

      const soundFileInput = pop.querySelector(".ca-sound-file-input");
      if (soundFileInput) {
        soundFileInput.addEventListener("change", async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          if (file.size > 3 * 1024 * 1024) {
            showToast("Ses dosyası 3 MB'dan küçük olmalıdır");
            return;
          }
          const dataUrl = await fileToDataURL(file);
          const cleanName = file.name.replace(/\.[^/.]+$/, "");
          w.clockCustomSoundData = null;
          w.clockCustomSoundName = null;
          w.clockAlarmTone = "custom";
          state.clockCustomSoundData = dataUrl;
          state.clockCustomSoundName = cleanName;
          scheduleSave();
          renderPopContent();
          showToast("Özel ses yüklendi: " + cleanName);
        });
      }

      pop.querySelector(".ca-test-btn").addEventListener("click", () => {
        triggerNoteReminderAlarm(w, {
          targetAt: Date.now(),
          label: labelInp.value.trim() || "Not Hatırlatıcısı Testi",
        });
      });
    }

    renderPopContent();
    positionPopoverNear(pop, anchorBtn);
  }

  function showMissedRemindersPanel(missedList) {
    if (!Array.isArray(missedList) || !missedList.length) return;
    let panel = document.getElementById("missed-reminders-panel");
    if (panel) panel.remove();
    panel = document.createElement("div");
    panel.id = "missed-reminders-panel";
    panel.className = "missed-reminders-panel";

    const itemsHtml = missedList.map((entry, idx) => {
      const w = entry.w;
      const rem = entry.rem;
      const title = (w && w.title) || "Not";
      const lbl = (rem && rem.label) ? (" · " + rem.label) : "";
      const when = formatNoteReminderShort(rem);
      return (
        '<div class="mrp-item" data-idx="' + idx + '">' +
          '<div class="mrp-info">' +
            '<span class="mrp-title">' + escapeHtml(title + lbl) + '</span>' +
            '<span class="mrp-time">' + escapeHtml(when) + '</span>' +
          '</div>' +
          '<div class="mrp-acts">' +
            '<button type="button" class="mrp-btn mrp-snz" data-idx="' + idx + '" data-snooze="15m">+15 dk</button>' +
            '<button type="button" class="mrp-btn mrp-snz" data-idx="' + idx + '" data-snooze="tomorrow9">Yarın 09:00</button>' +
            '<button type="button" class="mrp-btn mrp-go" data-idx="' + idx + '">Aç</button>' +
          '</div>' +
        '</div>'
      );
    }).join("");

    panel.innerHTML =
      '<div class="mrp-head">' +
        '<span>Kaçırılan Hatırlatıcılar (' + missedList.length + ')</span>' +
        '<div class="mrp-head-acts">' +
          '<button type="button" class="mrp-clear-all" title="Tümünü temizle">Tümünü Temizle</button>' +
          '<button type="button" class="mrp-close" title="Kapat">' + ICON.close + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="mrp-list">' + itemsHtml + '</div>';

    ["pointerdown", "mousedown", "click"].forEach((ev) => panel.addEventListener(ev, (e) => e.stopPropagation()));
    document.body.appendChild(panel);

    panel.querySelector(".mrp-close").addEventListener("click", () => panel.remove());
    const clearAllBtn = panel.querySelector(".mrp-clear-all");
    if (clearAllBtn) {
      clearAllBtn.addEventListener("click", () => {
        let dirty = false;
        missedList.forEach((entry) => {
          if (entry && entry.rem) {
            entry.rem.fired = true;
            entry.rem.enabled = false;
            dirty = true;
          }
          if (entry && entry.w && typeof refreshNoteReminderBtn === "function") {
            const wEl = getWidgetEl(entry.w.id);
            if (wEl) refreshNoteReminderBtn(wEl, entry.w);
          }
        });
        if (dirty && typeof scheduleSave === "function") scheduleSave();
        panel.remove();
        if (typeof showToast === "function") showToast("Kaçırılan hatırlatıcılar temizlendi");
      });
    }
    panel.querySelectorAll(".mrp-go").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entry = missedList[parseInt(btn.dataset.idx, 10)];
        if (entry && entry.w && typeof bringNoteToFront === "function") bringNoteToFront(entry.w.id);
        panel.remove();
      });
    });
    panel.querySelectorAll(".mrp-snz").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = parseInt(btn.dataset.idx, 10);
        const entry = missedList[idx];
        if (!entry || !entry.w) return;
        const preset = btn.dataset.snooze || "15m";
        const target = typeof computeSnoozeTargetMs === "function" ? computeSnoozeTargetMs(preset, Date.now()) : (Date.now() + 15 * 60000);
        const sd = new Date(target);
        const sHH = String(sd.getHours()).padStart(2, "0");
        const sMM = String(sd.getMinutes()).padStart(2, "0");
        if (!Array.isArray(entry.w.noteReminders)) entry.w.noteReminders = [];
        entry.w.noteReminders.unshift({
          id: uid("nrem"),
          targetAt: target,
          time: sHH + ":" + sMM,
          label: (entry.rem && entry.rem.label) || "Ertelenen Hatırlatıcı",
          enabled: true,
          fired: false,
        });
        scheduleSave();
        const el = getWidgetEl(entry.w.id);
        if (el) refreshNoteReminderBtn(el, entry.w);
        if (typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
        const row = panel.querySelector('.mrp-item[data-idx="' + idx + '"]');
        if (row) row.remove();
        showToast("Hatırlatıcı ertelendi (" + btn.textContent + ")");
        if (!panel.querySelector(".mrp-item")) panel.remove();
      });
    });
  }

  function checkNoteRemindersTick() {
    const nowMs = Date.now();
    const missedBatch = [];
    (state.widgets || []).forEach((w) => {
      if (!Array.isArray(w.noteReminders) || !w.noteReminders.length) return;
      let changed = false;
      w.noteReminders.forEach((rem) => {
        if (rem && rem.enabled && !rem.fired && rem.targetAt && nowMs >= rem.targetAt) {
          rem.fired = true;
          rem.enabled = false;
          changed = true;
          if ((nowMs - rem.targetAt) > 2 * 60 * 1000) {
            missedBatch.push({ w, rem });
          } else {
            triggerNoteReminderAlarm(w, rem);
          }
        }
      });
      if (changed) {
        scheduleSave();
        const el = getWidgetEl(w.id);
        if (el) refreshNoteReminderBtn(el, w);
      }
    });
    if (missedBatch.length) {
      showMissedRemindersPanel(missedBatch);
    }
  }

