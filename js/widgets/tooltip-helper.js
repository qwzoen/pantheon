"use strict";
/* js/widgets/tooltip-helper.js — Özel hover tooltip yardımcısı */

  /* ================= Özel tooltip ================= */
  const tooltipEl = document.getElementById("custom-tooltip");
  function showTooltip(text, x, y) {
    if (!tooltipEl) return;
    tooltipEl.textContent = text;
    tooltipEl.style.display = "block";
    const r = tooltipEl.getBoundingClientRect();
    let left = x + 14;
    let top = y + 14;
    if (left + r.width > window.innerWidth - 8) left = Math.max(8, x - r.width - 12);
    if (top + r.height > window.innerHeight - 8) top = Math.max(8, y - r.height - 12);
    tooltipEl.style.left = left + "px";
    tooltipEl.style.top = top + "px";
  }
  function hideTooltip() { if (tooltipEl) tooltipEl.style.display = "none"; }

