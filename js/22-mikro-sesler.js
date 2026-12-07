"use strict";
/* js/22-mikro-sesler.js — Offline Web Audio API Mikro-Ses Motoru (window.NHSounds)
   Genel aç/kapa + olay bazlı ses seviyesi + özel ses dosyası yükleme & sıfırlama. */

  const SOUND_EVENTS = [
    { id: "check", label: "Görev / Alışkanlık Tikleme", defVol: 0.55 },
    { id: "drop",  label: "Kart / Blok Bırakma",         defVol: 0.45 },
    { id: "alarm", label: "Bildirim / Alarm Zili",       defVol: 0.75 },
    { id: "tab",   label: "Sekme Geçişi",                defVol: 0.35 },
  ];

  let _nhAudioCtx = null;
  function getMicroAudioCtx() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!_nhAudioCtx || _nhAudioCtx.state === "closed") {
      try { _nhAudioCtx = new Ctx(); } catch (_) { return null; }
    }
    return _nhAudioCtx;
  }

  function defaultSoundSettings() {
    const events = {};
    SOUND_EVENTS.forEach((ev) => {
      events[ev.id] = { volume: ev.defVol, customAudio: null, customName: "" };
    });
    return { enabled: false, events: events };
  }

  function getSoundConfig() {
    if (typeof state === "undefined" || !state) return defaultSoundSettings();
    if (!state.soundSettings || typeof state.soundSettings !== "object") {
      state.soundSettings = defaultSoundSettings();
    }
    if (!state.soundSettings.events || typeof state.soundSettings.events !== "object") {
      state.soundSettings.events = {};
    }
    SOUND_EVENTS.forEach((ev) => {
      if (!state.soundSettings.events[ev.id]) {
        state.soundSettings.events[ev.id] = { volume: ev.defVol, customAudio: null, customName: "" };
      }
    });
    return state.soundSettings;
  }

  const SOUND_EVENT_ALIASES = { create: "check", task: "check" };

  function playSynthMicroSound(eventId, volume) {
    const ctx = getMicroAudioCtx();
    if (!ctx) return false;
    const vol = Math.max(0, Math.min(1, Number(volume) || 0));
    if (vol <= 0.001) return false;

    const schedule = () => {
      try {
        const now = ctx.currentTime;
        const tone = (freq, startOff, dur, type, peakGain, endFreq) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = type || "sine";
          osc.frequency.setValueAtTime(freq, now + startOff);
          if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + startOff + dur);
          gain.gain.setValueAtTime(0.0001, now + startOff);
          gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peakGain * vol), now + startOff + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + startOff + dur);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (_) {} };
          osc.start(now + startOff);
          osc.stop(now + startOff + dur + 0.02);
        };
        if (eventId === "check") {
          tone(660, 0, 0.09, "sine", 0.16, 880);
          tone(990, 0.055, 0.11, "triangle", 0.12);
        } else if (eventId === "drop") {
          tone(220, 0, 0.075, "sine", 0.18, 120);
        } else if (eventId === "tab") {
          tone(520, 0, 0.05, "sine", 0.09, 640);
        } else if (eventId === "alarm") {
          tone(784, 0, 0.22, "sine", 0.22);
          tone(1046.5, 0.14, 0.34, "sine", 0.2);
        }
      } catch (_) {}
    };

    if (ctx.state === "suspended") {
      ctx.resume().then(schedule).catch(() => {});
    } else {
      schedule();
    }
    return true;
  }

  function playMicroSound(eventId, opts) {
    const resolvedId = SOUND_EVENT_ALIASES[eventId] || eventId;
    const cfg = getSoundConfig();
    const forcePreview = !!(opts && opts.forcePreview);
    if (!forcePreview && !cfg.enabled) return false;
    const evCfg = cfg.events[resolvedId];
    if (!evCfg) return false;
    const vol = Math.max(0, Math.min(1, evCfg.volume != null ? Number(evCfg.volume) : 0.5));
    if (vol <= 0.001) return false;

    if (evCfg.customAudio && typeof Audio !== "undefined") {
      try {
        const a = new Audio(evCfg.customAudio);
        a.volume = vol;
        const p = a.play();
        if (p && typeof p.catch === "function") {
          p.catch(() => { playSynthMicroSound(resolvedId, vol); });
        }
        return true;
      } catch (_) {
        // Özel ses çalmazsa sentetik sese düş
      }
    }
    return playSynthMicroSound(resolvedId, vol);
  }

  function resetSoundEvent(eventId) {
    const cfg = getSoundConfig();
    const meta = SOUND_EVENTS.find((e) => e.id === eventId);
    if (!meta) return;
    cfg.events[eventId] = { volume: meta.defVol, customAudio: null, customName: "" };
  }

  window.NHSounds = {
    EVENTS: SOUND_EVENTS,
    getConfig: getSoundConfig,
    play: playMicroSound,
    resetEvent: resetSoundEvent,
  };
