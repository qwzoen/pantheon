"use strict";
/* js/widgets/00-registry.js — Widget Kayıt Defteri (NHWidgets) ve ortak widget yardımcıları.
   Yeni bir widget eklemek için js/widgets/<tip>.js oluşturup NHWidgets.register(...) ile kaydedin. */

  window.NHWidgets = (function () {
    const map = new Map();
    return {
      register(type, def) {
        if (!type || !def) return;
        map.set(type, Object.assign({ type }, def));
      },
      get(type) {
        return map.get(type) || null;
      },
      has(type) {
        return map.has(type);
      },
      list() {
        return Array.from(map.values());
      },
    };
  })();

  /* ================= Canlı Sayaç (Number Ticker) Yardımcısı ================= */
  function animateNumberTicker(el, fromVal, toVal, duration, formatFn) {
    if (!el) return;
    if (el._tickerRaf) cancelAnimationFrame(el._tickerRaf);
    const start = Number.isFinite(Number(fromVal)) ? Number(fromVal) : 0;
    const end = Number.isFinite(Number(toVal)) ? Number(toVal) : 0;
    const dur = Math.max(80, Number(duration) || 450);
    if (Math.abs(end - start) < 0.0001) {
      el.textContent = typeof formatFn === "function" ? formatFn(end) : String(end);
      return;
    }
    const t0 = performance.now();
    function step(now) {
      if (!el.isConnected) { el._tickerRaf = null; return; }
      const p = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      const cur = start + (end - start) * ease;
      el.textContent = typeof formatFn === "function" ? formatFn(cur) : String(cur);
      if (p < 1) {
        el._tickerRaf = requestAnimationFrame(step);
      } else {
        el.textContent = typeof formatFn === "function" ? formatFn(end) : String(end);
        el._tickerRaf = null;
      }
    }
    el._tickerRaf = requestAnimationFrame(step);
  }
