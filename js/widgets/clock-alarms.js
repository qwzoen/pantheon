"use strict";
/* js/widgets/clock-alarms.js — Saat / Timezone & Alarm-Hatırlatıcı widget'ı */

  /* ================= Saat / Timezone & Alarm-Hatırlatıcı widget'ı ================= */
  function getClockShiftedDate(w) {
    const now = new Date();
    return new Date(now.getTime() + (w.clockOffset || 0) * 3600000);
  }

  function getClockAlarmSummaryHtml(w) {
    const alarms = Array.isArray(w.clockAlarms) ? w.clockAlarms : [];
    const activeAlarms = alarms.filter((a) => a && a.enabled && a.time);
    if (activeAlarms.length === 0) {
      return '<span class="ca-pill-ico">' + (ICON.bell || "🔔") + '</span><span>Alarm Kur</span>';
    }
    const shifted = getClockShiftedDate(w);
    const nowMins = shifted.getHours() * 60 + shifted.getMinutes();
    const minsUntil = (tStr) => {
      const p = String(tStr || "0:0").split(":");
      const m = (parseInt(p[0], 10) || 0) * 60 + (parseInt(p[1], 10) || 0);
      return (m - nowMins + 1440) % 1440 || 1440;
    };
    const sorted = activeAlarms.slice().sort((a, b) => minsUntil(a.time) - minsUntil(b.time));
    const next = sorted[0];
    const extraCount = activeAlarms.length > 1 ? " +" + (activeAlarms.length - 1) : "";
    const lbl = next.label ? " · " + escapeHtml(next.label) : "";
    return '<span class="ca-pill-ico is-active">' + (ICON.bell || "🔔") + '</span><span>' + escapeHtml(next.time) + lbl + extraCount + '</span>';
  }

  function buildClockHtml(w) {
    if (!Array.isArray(w.clockAlarms)) w.clockAlarms = [];
    const hasActive = w.clockAlarms.some((a) => a && a.enabled);
    const tzLabelHtml = w.clockLabel ? '<div class="clock-tz-label">' + escapeHtml(w.clockLabel) + '</div>' : "";
    return (
      '<div class="clock-content">' +
        tzLabelHtml +
        '<div class="clock-time">--:--:--</div>' +
        '<div class="clock-alarm-bar">' +
          '<button type="button" class="clock-alarm-pill' + (hasActive ? " has-active" : "") + '" title="Alarm & Hatırlatıcı Kur">' +
            getClockAlarmSummaryHtml(w) +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function refreshClockAlarmPill(el, w) {
    if (!el) return;
    const pill = el.querySelector(".clock-alarm-pill");
    if (!pill) return;
    const hasActive = Array.isArray(w.clockAlarms) && w.clockAlarms.some((a) => a && a.enabled);
    pill.classList.toggle("has-active", hasActive);
    pill.innerHTML = getClockAlarmSummaryHtml(w);
  }

  /* --- Alarm Ses Sentezleyici (Web Audio API + Özel Ses Dosyası) & Gelişmiş Işık Efekti --- */
  let alarmAudioCtx = null;
  let activeAlarmLoopTimer = null;
  let activeAlarmAutoStopTimer = null;
  let activeCustomAlarmAudio = null;

  function getEffectiveClockTone(w) {
    const customData = (w && w.clockCustomSoundData) || (state && state.clockCustomSoundData) || null;
    if (w && w.clockAlarmTone === "custom" && customData) return "custom";
    if (w && w.clockAlarmTone && w.clockAlarmTone !== "custom") return w.clockAlarmTone;
    if (customData) return "custom";
    return "cyber";
  }

  function playAlarmChimeBurst(tone) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!alarmAudioCtx) alarmAudioCtx = new AudioCtx();
      if (alarmAudioCtx.state === "suspended") alarmAudioCtx.resume();
      const now = alarmAudioCtx.currentTime;

      if (tone === "radar") {
        // Taktiksel çift darbeli radar sinyali
        [0, 0.14, 0.55, 0.69].forEach((offset) => {
          const osc = alarmAudioCtx.createOscillator();
          const gain = alarmAudioCtx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(1320, now + offset);
          osc.frequency.exponentialRampToValueAtTime(980, now + offset + 0.09);
          gain.gain.setValueAtTime(0.0001, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.24, now + offset + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.11);
          osc.connect(gain);
          gain.connect(alarmAudioCtx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.12);
        });
        return;
      }

      if (tone === "bell") {
        // Yumuşak harmonik kristal çan akoru
        const bellNotes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
        bellNotes.forEach((freq, idx) => {
          const osc = alarmAudioCtx.createOscillator();
          const gain = alarmAudioCtx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + idx * 0.12);
          gain.gain.setValueAtTime(0.0001, now + idx * 0.12);
          gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.12 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.75);
          osc.connect(gain);
          gain.connect(alarmAudioCtx.destination);
          osc.start(now + idx * 0.12);
          osc.stop(now + idx * 0.12 + 0.78);
        });
        return;
      }

      // Varsayılan: "cyber" (Siber Melodi)
      const notes = [587.33, 880, 1174.66, 880]; // D5 - A5 - D6 - A5
      notes.forEach((freq, idx) => {
        const osc = alarmAudioCtx.createOscillator();
        const gain = alarmAudioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.16);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.16 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.16 + 0.28);
        osc.connect(gain);
        gain.connect(alarmAudioCtx.destination);
        osc.start(now + idx * 0.16);
        osc.stop(now + idx * 0.16 + 0.3);
      });
    } catch (e) { /* ses izni yoksa sessiz geç */ }
  }

  function ensureAlarmFlashOverlay() {
    let flashEl = document.getElementById("alarm-flash-overlay");
    if (!flashEl) {
      flashEl = document.createElement("div");
      flashEl.id = "alarm-flash-overlay";
      flashEl.className = "alarm-flash-overlay";
      flashEl.innerHTML =
        '<div class="afo-frame-glow"></div>' +
        '<div class="afo-conic-border"></div>' +
        '<div class="afo-aurora-top"></div>' +
        '<div class="afo-pulse-wave"></div>' +
        '<div class="afo-hud-corners" aria-hidden="true">' +
          '<span class="afo-c afo-c-tl"></span>' +
          '<span class="afo-c afo-c-tr"></span>' +
          '<span class="afo-c afo-c-bl"></span>' +
          '<span class="afo-c afo-c-br"></span>' +
        '</div>';
      document.body.appendChild(flashEl);
    }
    void flashEl.offsetWidth;
    flashEl.classList.add("active");
    document.body.classList.add("alarm-ringing-screen");
    return flashEl;
  }

  function stopActiveAlarmNotification() {
    if (activeAlarmLoopTimer) { clearInterval(activeAlarmLoopTimer); activeAlarmLoopTimer = null; }
    if (activeAlarmAutoStopTimer) { clearTimeout(activeAlarmAutoStopTimer); activeAlarmAutoStopTimer = null; }
    if (activeCustomAlarmAudio) {
      try {
        activeCustomAlarmAudio.pause();
        activeCustomAlarmAudio.currentTime = 0;
      } catch (e) { /* yoksay */ }
      activeCustomAlarmAudio = null;
    }
    const flashEl = document.getElementById("alarm-flash-overlay");
    if (flashEl) flashEl.classList.remove("active");
    document.body.classList.remove("alarm-ringing-screen");
    const bannerEl = document.getElementById("alarm-active-banner");
    if (bannerEl) bannerEl.remove();
    document.querySelectorAll(".widget.alarm-ringing").forEach((el) => el.classList.remove("alarm-ringing"));
  }

  const pendingAlarmQueue = [];
  function flushNextQueuedAlarm() {
    if (document.getElementById("alarm-active-banner") || !pendingAlarmQueue.length) return;
    const next = pendingAlarmQueue.shift();
    if (!next) return;
    if (next.kind === "clock") triggerClockAlarm(next.w, next.item, true);
    else if (next.kind === "note") triggerNoteReminderAlarm(next.w, next.item, true);
  }

  function computeSnoozeTargetMs(preset, baseMs) {
    const now = baseMs != null ? baseMs : Date.now();
    if (preset === "5m") return now + 5 * 60000;
    if (preset === "15m") return now + 15 * 60000;
    if (preset === "60m") return now + 60 * 60000;
    if (preset === "tomorrow9") {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d.getTime();
    }
    return now + 5 * 60000;
  }

  function buildSnoozeRowHtml() {
    return (
      '<div class="aab-snooze-row">' +
        '<span class="aab-snooze-lbl">Ertele:</span>' +
        '<button type="button" class="aab-snooze-btn" data-snooze="5m">+5 dk</button>' +
        '<button type="button" class="aab-snooze-btn" data-snooze="15m">+15 dk</button>' +
        '<button type="button" class="aab-snooze-btn" data-snooze="60m">+1 sa</button>' +
        '<button type="button" class="aab-snooze-btn" data-snooze="tomorrow9">Yarın 09:00</button>' +
      '</div>'
    );
  }

  function sendNativeReminderNotification(title, body, opts) {
    try {
      const cfg = opts && typeof opts === "object" ? opts : {};
      const nh = window.NHNative;
      const prefs = (nh && typeof nh.getNotificationPrefs === "function")
        ? nh.getNotificationPrefs()
        : { sound: false, vibrate: true };
      const quietNow = cfg.ignoreDnd !== true && !!(nh && typeof nh.isInQuietHours === "function" && nh.isInQuietHours(Date.now(), prefs));
      const wantSound = quietNow ? false : (cfg.sound !== undefined ? !!cfg.sound : !!prefs.sound);
      const wantVibrate = quietNow ? false : (cfg.vibrate !== undefined ? !!cfg.vibrate : (prefs.vibrate !== false));

      const isTauri = !!(nh && typeof nh.isTauri === "function" && nh.isTauri());
      const isCap = !!(nh && typeof nh.isCapacitor === "function" && nh.isCapacitor());
      const pageHidden = typeof document !== "undefined" && !!document.hidden;

      if (isCap) {
        if (!pageHidden && cfg.skipOsWhenVisible !== false) {
          if (cfg.dedupeKey && nh && typeof nh.markReminderHandled === "function") {
            nh.markReminderHandled(cfg.dedupeKey);
          }
          if (nh && typeof nh.triggerAlert === "function") {
            nh.triggerAlert({ sound: wantSound, vibrate: wantVibrate, ignoreDnd: !!cfg.ignoreDnd });
          }
          return;
        }
        if (nh && typeof nh.notify === "function") {
          nh.notify(title || "Pantheon", body || "", {
            sound: wantSound,
            vibrate: wantVibrate,
            dedupeKey: cfg.dedupeKey || "",
            playWebChime: cfg.playWebChime,
            ignoreDnd: !!cfg.ignoreDnd,
          });
        }
        return;
      }

      if (cfg.dedupeKey && nh && typeof nh.markReminderHandled === "function") {
        nh.markReminderHandled(cfg.dedupeKey);
      }

      if (isTauri) {
        if (nh && typeof nh.notify === "function") {
          nh.notify(title || "Pantheon", body || "", {
            sound: wantSound,
            vibrate: wantVibrate,
            dedupeKey: cfg.dedupeKey || "",
            playWebChime: cfg.playWebChime,
            ignoreDnd: !!cfg.ignoreDnd,
          }).then((sent) => {
            if (!sent && wantSound && cfg.playWebChime !== false && typeof nh.triggerAlert === "function") {
              nh.triggerAlert({ sound: wantSound, vibrate: false, ignoreDnd: !!cfg.ignoreDnd });
            }
          });
        }
        return;
      }

      if (!pageHidden) {
        if (nh && typeof nh.triggerAlert === "function") {
          nh.triggerAlert({
            sound: cfg.playWebChime === false ? false : wantSound,
            vibrate: wantVibrate,
            ignoreDnd: !!cfg.ignoreDnd,
          });
        }
        return;
      }

      if (nh && typeof nh.notify === "function") {
        nh.notify(title || "Pantheon", body || "", {
          sound: wantSound,
          vibrate: wantVibrate,
          playWebChime: cfg.playWebChime,
          ignoreDnd: !!cfg.ignoreDnd,
        });
      }
    } catch (_) {}
  }

  function triggerClockAlarm(w, alarm, fromQueue) {
    if (!fromQueue && document.getElementById("alarm-active-banner")) {
      pendingAlarmQueue.push({ kind: "clock", w, item: alarm });
      return;
    }
    stopActiveAlarmNotification();

    // 1. Yenilenen ritmik çevre ışık efekti & haptik ekran vurgusu
    ensureAlarmFlashOverlay();

    // Saat widget'ının kendisini de ritmik olarak vurgula
    const widgetEl = getWidgetEl(w.id);
    if (widgetEl) widgetEl.classList.add("alarm-ringing");

    // 2. Üst bildirim & çoklu erteleme kartı
    const banner = document.createElement("div");
    banner.id = "alarm-active-banner";
    banner.className = "alarm-active-banner has-snooze-bar";
    const titleText = (alarm && alarm.label) ? alarm.label : (w.title || "Saat Alarmı");
    const timeText = (alarm && alarm.time) ? alarm.time : "";
    banner.innerHTML =
      '<div class="aab-top">' +
        '<div class="aab-icon">' + (ICON.bell || "🔔") + '</div>' +
        '<div class="aab-body">' +
          '<div class="aab-title">ALARM · ' + escapeHtml(timeText) + '</div>' +
          '<div class="aab-sub">' + escapeHtml(titleText) + '</div>' +
        '</div>' +
        '<div class="aab-actions">' +
          '<button type="button" class="aab-dismiss-btn">Sustur</button>' +
        '</div>' +
      '</div>' +
      buildSnoozeRowHtml();
    ["pointerdown", "mousedown", "click"].forEach((ev) => banner.addEventListener(ev, (e) => e.stopPropagation()));
    document.body.appendChild(banner);
    sendNativeReminderNotification("Alarm (" + (timeText || "--:--") + ")", titleText, {
      sound: true,
      vibrate: true,
      dedupeKey: "clk_" + w.id + "_" + ((alarm && (alarm.id || alarm.time)) || ""),
      skipOsWhenVisible: true,
      playWebChime: false,
      ignoreDnd: true,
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
        const shifted = getClockShiftedDate(w);
        const snoozedMs = computeSnoozeTargetMs(preset, shifted.getTime());
        const snoozed = new Date(snoozedMs);
        const sHH = String(snoozed.getHours()).padStart(2, "0");
        const sMM = String(snoozed.getMinutes()).padStart(2, "0");
        if (!Array.isArray(w.clockAlarms)) w.clockAlarms = [];
        w.clockAlarms.unshift({
          id: uid("alm"),
          time: sHH + ":" + sMM,
          targetAt: snoozedMs,
          label: (alarm && alarm.label ? alarm.label.replace(/ \(Ertelendi\)$/, "") + " (Ertelendi)" : "Ertelenen Alarm"),
          enabled: true,
          oneShot: true,
          lastFiredKey: null,
        });
        scheduleSave();
        const el = getWidgetEl(w.id);
        if (el) refreshClockAlarmPill(el, w);
        if (typeof updateLockNextAlarmUI === "function") updateLockNextAlarmUI();
        showToast("Alarm ertelendi (" + btn.textContent + " · " + sHH + ":" + sMM + ")");
        flushNextQueuedAlarm();
      });
    });

    // 3. Sesli bildirim döngüsü (Özel ses dosyası veya yerleşik sentezleyici)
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

  function openClockAlarmPopover(w, el, anchorBtn) {
    closeAnyPopover();
    if (!Array.isArray(w.clockAlarms)) w.clockAlarms = [];
    const pop = document.createElement("div");
    pop.className = "popover clock-alarm-popover";

    function renderPopContent() {
      const nextMinDate = new Date(getClockShiftedDate(w).getTime() + 60000);
      const defTime = String(nextMinDate.getHours()).padStart(2, "0") + ":" + String(nextMinDate.getMinutes()).padStart(2, "0");
      const listHtml = w.clockAlarms.length
        ? w.clockAlarms.map((a) =>
            '<div class="ca-list-item' + (a.enabled ? " is-on" : " is-off") + '" data-id="' + a.id + '">' +
              '<input type="checkbox" class="ca-item-toggle" data-id="' + a.id + '"' + (a.enabled ? " checked" : "") + ' title="Aç / Kapat">' +
              '<span class="ca-item-time" title="Düzenlemek için tıkla">' + escapeHtml(a.time) + '</span>' +
              '<span class="ca-item-label" title="Düzenlemek için tıkla">' + escapeHtml(a.label || "Hatırlatıcı") + '</span>' +
              '<button type="button" class="ca-item-mode" data-id="' + a.id + '" title="Tek seferlik / Her gün değiştir">' + (a.oneShot ? "Tek" : "Günlük") + '</button>' +
              '<button type="button" class="ca-item-del" data-id="' + a.id + '" title="Sil">' + ICON.close + '</button>' +
            '</div>'
          ).join("")
        : '<div class="tp-empty">Kurulu alarm yok</div>';

      const customData = w.clockCustomSoundData || state.clockCustomSoundData || null;
      const customName = w.clockCustomSoundName || state.clockCustomSoundName || "Özel Ses";
      const curTone = getEffectiveClockTone(w);

      pop.innerHTML =
        '<div class="panel-header"><span>' + (ICON.bell || "🔔") + ' Alarm & Hatırlatıcı</span><button class="panel-close-btn">' + ICON.close + '</button></div>' +
        '<div class="ca-quick-row">' +
          '<button type="button" class="ca-quick-btn" data-add-min="1">+1 dk</button>' +
          '<button type="button" class="ca-quick-btn" data-add-min="5">+5 dk</button>' +
          '<button type="button" class="ca-quick-btn" data-add-min="15">+15 dk</button>' +
          '<button type="button" class="ca-quick-btn" data-add-min="30">+30 dk</button>' +
          '<button type="button" class="ca-quick-btn" data-add-min="60">+1 sa</button>' +
        '</div>' +
        '<div class="ca-add-form">' +
          '<input type="time" class="ca-time-input" value="' + defTime + '">' +
          '<input type="text" class="ca-label-input" placeholder="Hatırlatıcı notu..." maxlength="36">' +
          '<button type="button" class="ca-add-btn">Kur</button>' +
        '</div>' +
        '<div class="ca-list">' + listHtml + '</div>' +
        '<div class="ca-sound-section">' +
          '<div class="ca-sound-header">' +
            '<span>Alarm Sesi</span>' +
            '<label class="ca-upload-sound-btn" title="Bilgisayardan özel ses dosyası (.mp3, .wav, .ogg) yükle">' +
              ICON.upload + ' <span>Özel Ses Seç</span>' +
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
          '<button type="button" class="ca-test-btn">' + (ICON.bell || "🔔") + ' Işık Efektini & Sesi Test Et</button>' +
        '</div>';

      pop.querySelector(".panel-close-btn").addEventListener("click", () => pop.remove());

      const timeInp = pop.querySelector(".ca-time-input");
      const labelInp = pop.querySelector(".ca-label-input");
      const addBtn = pop.querySelector(".ca-add-btn");

      function addAlarmEntry(timeStr, labelStr, isOneShot, exactTargetAt) {
        if (!timeStr) return;
        w.clockAlarms.push({
          id: uid("alm"),
          time: timeStr,
          targetAt: exactTargetAt || null,
          label: (labelStr || "").trim(),
          enabled: true,
          oneShot: !!isOneShot,
          lastFiredKey: null,
        });
        scheduleSave();
        refreshClockAlarmPill(el, w);
        renderPopContent();
        showToast("Alarm kuruldu: " + timeStr);
      }

      addBtn.addEventListener("click", () => {
        addAlarmEntry(timeInp.value, labelInp.value, false, null);
      });
      labelInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); addAlarmEntry(timeInp.value, labelInp.value, false, null); }
      });

      pop.querySelectorAll(".ca-quick-btn").forEach((qBtn) => {
        qBtn.addEventListener("click", () => {
          const mins = parseInt(qBtn.dataset.addMin, 10) || 5;
          const targetMs = getClockShiftedDate(w).getTime() + mins * 60000;
          const target = new Date(targetMs);
          const tStr = String(target.getHours()).padStart(2, "0") + ":" + String(target.getMinutes()).padStart(2, "0");
          addAlarmEntry(tStr, labelInp.value.trim() || (mins + " dk hatırlatıcı"), true, targetMs);
        });
      });

      pop.querySelectorAll(".ca-item-toggle").forEach((chk) => {
        chk.addEventListener("change", () => {
          const item = w.clockAlarms.find((x) => x.id === chk.dataset.id);
          if (item) {
            item.enabled = chk.checked;
            const shifted = getClockShiftedDate(w);
            const curKey = shifted.getFullYear() + "-" + shifted.getMonth() + "-" + shifted.getDate() + "-" +
              String(shifted.getHours()).padStart(2, "0") + ":" + String(shifted.getMinutes()).padStart(2, "0");
            if (item.lastFiredKey !== curKey) item.lastFiredKey = null;
            if (item.targetAt && item.targetAt <= shifted.getTime()) item.targetAt = null;
            scheduleSave();
            refreshClockAlarmPill(el, w);
            renderPopContent();
          }
        });
      });

      pop.querySelectorAll(".ca-item-mode").forEach((mBtn) => {
        mBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const item = w.clockAlarms.find((x) => x.id === mBtn.dataset.id);
          if (!item) return;
          item.oneShot = !item.oneShot;
          if (!item.oneShot) item.targetAt = null;
          scheduleSave();
          refreshClockAlarmPill(el, w);
          renderPopContent();
        });
      });

      pop.querySelectorAll(".ca-item-time, .ca-item-label").forEach((part) => {
        part.style.cursor = "pointer";
        part.addEventListener("click", async (e) => {
          e.stopPropagation();
          const row = part.closest(".ca-list-item");
          const item = row ? w.clockAlarms.find((x) => x.id === row.dataset.id) : null;
          if (!item) return;
          const newTime = await nhPrompt({ title: "Alarmı Düzenle", message: "Saat (SS:DD):", defaultValue: item.time, confirmText: "İleri" });
          if (newTime === null) return;
          const cleanT = newTime.trim();
          const tMatch = /^(\d{2}):(\d{2})$/.exec(cleanT);
          const hhV = tMatch ? parseInt(tMatch[1], 10) : -1;
          const mmV = tMatch ? parseInt(tMatch[2], 10) : -1;
          if (!tMatch || hhV < 0 || hhV > 23 || mmV < 0 || mmV > 59) { showToast("Geçerli bir saat girin (00:00-23:59)"); return; }
          const newLbl = await nhPrompt({ title: "Alarmı Düzenle", message: "Etiket:", defaultValue: item.label || "", allowEmpty: true, confirmText: "Kaydet" });
          if (newLbl === null) return;
          item.time = cleanT;
          item.label = newLbl.trim();
          item.targetAt = null;
          item.lastFiredKey = null;
          scheduleSave();
          refreshClockAlarmPill(el, w);
          renderPopContent();
        });
      });

      pop.querySelectorAll(".ca-item-del").forEach((delBtn) => {
        delBtn.addEventListener("click", () => {
          w.clockAlarms = w.clockAlarms.filter((x) => x.id !== delBtn.dataset.id);
          scheduleSave();
          refreshClockAlarmPill(el, w);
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
          // Kısa ses önizlemesi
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
          showToast("Özel alarm sesi kaldırıldı");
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
          showToast("Özel alarm sesi yüklendi: " + cleanName);
        });
      }

      pop.querySelector(".ca-test-btn").addEventListener("click", () => {
        const shiftedNow = getClockShiftedDate(w);
        const nowStr = String(shiftedNow.getHours()).padStart(2, "0") + ":" + String(shiftedNow.getMinutes()).padStart(2, "0");
        triggerClockAlarm(w, {
          time: timeInp.value || nowStr,
          label: labelInp.value.trim() || "Alarm & Işık Efekti Testi",
        });
      });
    }

    renderPopContent();
    positionPopoverNear(pop, anchorBtn);
  }

  function updateClockDisplay(el, w) {
    const shifted = getClockShiftedDate(w);
    const hh = String(shifted.getHours()).padStart(2, "0");
    const mm = String(shifted.getMinutes()).padStart(2, "0");
    const ss = String(shifted.getSeconds()).padStart(2, "0");
    if (el) {
      const timeEl = el.querySelector(".clock-time");
      if (timeEl) timeEl.textContent = hh + ":" + mm + ":" + ss;
      let tzEl = el.querySelector(".clock-tz-label");
      if (w.clockLabel) {
        if (!tzEl) {
          tzEl = document.createElement("div");
          tzEl.className = "clock-tz-label";
          const contentEl = el.querySelector(".clock-content");
          if (contentEl) contentEl.insertBefore(tzEl, contentEl.firstChild);
        }
        if (tzEl.textContent !== w.clockLabel) tzEl.textContent = w.clockLabel;
      } else if (tzEl) {
        tzEl.remove();
      }
    }

    // Kurulu alarmları kontrol et
    if (Array.isArray(w.clockAlarms) && w.clockAlarms.length > 0) {
      const curTimeStr = hh + ":" + mm;
      const nowMs = shifted.getTime();
      const fireKey = shifted.getFullYear() + "-" + shifted.getMonth() + "-" + shifted.getDate() + "-" + curTimeStr;
      w.clockAlarms.forEach((alarm) => {
        if (!alarm || !alarm.enabled) return;
        const dueByTimestamp = alarm.targetAt ? (nowMs >= alarm.targetAt) : (alarm.time === curTimeStr);
        if (dueByTimestamp && alarm.lastFiredKey !== fireKey) {
          alarm.lastFiredKey = fireKey;
          if (alarm.oneShot) {
            alarm.enabled = false;
            alarm.targetAt = null;
          }
          if (el) refreshClockAlarmPill(el, w);
          scheduleSave();
          triggerClockAlarm(w, alarm);
        }
      });
    }
  }

  function wireClockWidget(el, w) {
    const wrap = el.querySelector(".clock-content");
    if (wrap) {
      wrap.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".clock-alarm-pill")) e.stopPropagation();
      });
      const alarmPill = wrap.querySelector(".clock-alarm-pill");
      if (alarmPill) {
        alarmPill.addEventListener("click", (e) => {
          e.stopPropagation();
          openClockAlarmPopover(w, el, alarmPill);
        });
      }
    }
    updateClockDisplay(el, w);
  }


if (window.NHWidgets) NHWidgets.register("clock", { buildHtml: buildClockHtml, wire: wireClockWidget });
