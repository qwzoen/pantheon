"use strict";
/* 08-cizim.js — Çizim (kalem + şekil araçları + katman kontrolü) sistemi
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Çizim (kalem) sistemi ================= */
  const drawLayerEl = document.getElementById("draw-layer");
  let drawCanvas = null, drawCtx = null, currentStroke = null;

  function initDrawCanvas() {
    drawCanvas = document.createElement("canvas");
    drawLayerEl.appendChild(drawCanvas);
    drawCtx = drawCanvas.getContext("2d");
    resizeDrawCanvas();
    applyDrawLayerOrder();
    window.addEventListener("resize", resizeDrawCanvas);
  }

  function resizeDrawCanvas() {
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    drawCanvas.width = Math.floor(w * dpr);
    drawCanvas.height = Math.floor(h * dpr);
    drawCanvas.style.width = w + "px";
    drawCanvas.style.height = h + "px";
    drawCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redrawStrokes();
  }

  function applyDrawLayerOrder() {
    if (!drawLayerEl) return;
    const order = (state && state.penSettings && state.penSettings.layerOrder) || "above";
    drawLayerEl.classList.toggle("layer-below", order === "below");
  }

  function isCalendarDrawActive() {
    return typeof currentActivePage !== "undefined" && currentActivePage === "calendar";
  }

  function getCurrentDrawScope() {
    if (isCalendarDrawActive()) {
      const calW = typeof getActiveCalendarWidget === "function"
        ? getActiveCalendarWidget()
        : (typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null);
      if (calW && calW.calYear != null && calW.calMonth != null) {
        return "calendar:" + calW.calYear + "-" + calW.calMonth;
      }
      return "calendar";
    }
    return (state && state.activeWorkspaceId) || "home";
  }

  function drawScreenToWorld(cx, cy) {
    if (isCalendarDrawActive()) return { x: cx, y: cy };
    const rect = canvasEl ? canvasEl.getBoundingClientRect() : { left: 0, top: 0 };
    const camX = (typeof camera !== "undefined" && camera) ? (camera.x || 0) : 0;
    const camY = (typeof camera !== "undefined" && camera) ? (camera.y || 0) : 0;
    return { x: cx - rect.left - camX, y: cy - rect.top - camY };
  }

  function drawWorldToScreen(wx, wy) {
    if (isCalendarDrawActive()) return { x: wx, y: wy };
    const rect = canvasEl ? canvasEl.getBoundingClientRect() : { left: 0, top: 0 };
    const camX = (typeof camera !== "undefined" && camera) ? (camera.x || 0) : 0;
    const camY = (typeof camera !== "undefined" && camera) ? (camera.y || 0) : 0;
    return { x: wx + rect.left + camX, y: wy + rect.top + camY };
  }

  function widgetAtPoint(x, y) {
    if (isCalendarDrawActive()) return null;
    const TITLEBAR_H = 36;
    const activeWs = (state && state.activeWorkspaceId) || "home";
    let found = null;
    state.widgets.forEach((w) => {
      if (w.hidden || w.collapsed || (w.workspaceId || "home") !== activeWs) return;
      if (x >= w.x && x <= w.x + w.w && y >= w.y + TITLEBAR_H && y <= w.y + w.h) {
        if (!found || w.z > found.z) found = w;
      }
    });
    return found;
  }

  function smoothPoints(pts) {
    if (pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      out.push({
        x: (pts[i - 1].x + pts[i].x * 2 + pts[i + 1].x) / 4,
        y: (pts[i - 1].y + pts[i].y * 2 + pts[i + 1].y) / 4,
      });
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function drawPolyline(pts, color, width, opacity, mode) {
    if (pts.length < 2) return;
    pts = smoothPoints(pts);
    drawCtx.save();
    drawCtx.globalAlpha = mode === "highlighter" ? Math.min(opacity != null ? opacity : 1, 0.36) : (opacity != null ? opacity : 1);
    drawCtx.globalCompositeOperation = "source-over";
    drawCtx.strokeStyle = color;
    drawCtx.lineWidth = mode === "highlighter" ? width * 3 : width;
    drawCtx.lineCap = "round";
    drawCtx.lineJoin = "round";
    drawCtx.beginPath();
    if (pts.length === 2) {
      drawCtx.moveTo(pts[0].x, pts[0].y);
      drawCtx.lineTo(pts[1].x, pts[1].y);
    } else {
      drawCtx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) / 2;
        const midY = (pts[i].y + pts[i + 1].y) / 2;
        drawCtx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      const last = pts[pts.length - 1];
      drawCtx.lineTo(last.x, last.y);
    }
    drawCtx.stroke();
    drawCtx.restore();
  }

  function drawShapePrimitive(kind, p1, p2, color, width, opacity) {
    if (!p1 || !p2) return;
    drawCtx.save();
    drawCtx.globalAlpha = opacity != null ? opacity : 1;
    drawCtx.strokeStyle = color || "#ffffff";
    drawCtx.fillStyle = color || "#ffffff";
    drawCtx.lineWidth = width || 3;
    drawCtx.lineCap = "round";
    drawCtx.lineJoin = "round";

    if (kind === "line") {
      drawCtx.beginPath();
      drawCtx.moveTo(p1.x, p1.y);
      drawCtx.lineTo(p2.x, p2.y);
      drawCtx.stroke();
    } else if (kind === "arrow") {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const headLen = Math.max(10, Math.min(26, (width || 3) * 3.4 + 6));
      drawCtx.beginPath();
      drawCtx.moveTo(p1.x, p1.y);
      drawCtx.lineTo(p2.x, p2.y);
      drawCtx.stroke();
      if (len > 4) {
        drawCtx.beginPath();
        drawCtx.moveTo(p2.x, p2.y);
        drawCtx.lineTo(p2.x - headLen * Math.cos(angle - Math.PI / 6), p2.y - headLen * Math.sin(angle - Math.PI / 6));
        drawCtx.lineTo(p2.x - headLen * 0.72 * Math.cos(angle), p2.y - headLen * 0.72 * Math.sin(angle));
        drawCtx.lineTo(p2.x - headLen * Math.cos(angle + Math.PI / 6), p2.y - headLen * Math.sin(angle + Math.PI / 6));
        drawCtx.closePath();
        drawCtx.fill();
      }
    } else if (kind === "rect") {
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x);
      const rh = Math.abs(p2.y - p1.y);
      const rad = Math.min(6, rw / 4, rh / 4);
      drawCtx.beginPath();
      if (drawCtx.roundRect) {
        drawCtx.roundRect(rx, ry, rw, rh, rad);
      } else {
        drawCtx.rect(rx, ry, rw, rh);
      }
      drawCtx.stroke();
    }
    drawCtx.restore();
  }

  /* ================= Vektörel Damga / Sembol Kataloğu (24x24 viewBox) ================= */
  const STAMP_CATALOG = [
    // Durum & Vurgu
    { id: "v:check-circle", cat: "Durum", label: "Onay", d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM8 12.5l2.6 2.6L16.5 9.2" },
    { id: "v:x-circle", cat: "Durum", label: "İptal / Çarpı", d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM9 9l6 6M15 9l-6 6" },
    { id: "v:alert", cat: "Durum", label: "Uyarı", d: "M10.3 3.6L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.6a2 2 0 0 0-3.4 0ZM12 9v4.5M12 17.5h.01" },
    { id: "v:question", cat: "Durum", label: "Soru", d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.6M12 17.5h.01" },
    { id: "v:star", cat: "Durum", label: "Yıldız", d: "M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9L12 2.5Z" },
    { id: "v:flag", cat: "Durum", label: "Bayrak", d: "M5 21V4m0 0h11l-2.5 4.5L16 13H5" },
    { id: "v:flame", cat: "Durum", label: "Acil / Önemli", d: "M12 22c4 0 7-3 7-7 0-3.4-2.1-6.4-4.5-8.5-.3 2-1.4 3.2-2.5 3.5.3-3.2-.8-6-3-8-.3 3.2-2.2 5.2-3.4 7.4C4.6 11.2 5 13 5 15c0 4 3 7 7 7Z" },
    { id: "v:heart", cat: "Durum", label: "Kalp", d: "M12 20.5s-7.5-4.7-9.2-9.2C1.6 8 3.8 4.5 7.4 4.5c2 0 3.6 1.1 4.6 2.6 1-1.5 2.6-2.6 4.6-2.6 3.6 0 5.8 3.5 4.6 6.8-1.7 4.5-9.2 9.2-9.2 9.2Z" },
    // Planlama & Fikir
    { id: "v:bulb", cat: "Planlama", label: "Fikir", d: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1.3 1.4 1.3 2.4h5c0-1 .6-1.8 1.3-2.4A6 6 0 0 0 12 3Z" },
    { id: "v:bell", cat: "Planlama", label: "Alarm / Hatırlat", d: "M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" },
    { id: "v:clock", cat: "Planlama", label: "Saat", d: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2" },
    { id: "v:bolt", cat: "Planlama", label: "Hızlı / Enerji", d: "M13 2L4 14h7l-1 8 10-12h-7l0-8Z" },
    { id: "v:pin", cat: "Planlama", label: "Raptiye / Pin", d: "M12 17v5M9 4h6l1 5 2.5 2.5V13h-13v-1.5L8 9l1-5Z" },
    { id: "v:target", cat: "Planlama", label: "Hedef", d: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 12h.01" },
    { id: "v:lock", cat: "Planlama", label: "Kilit", d: "M5 11h14v10H5V11ZM8 11V7a4 4 0 0 1 8 0v4" },
    { id: "v:eye", cat: "Planlama", label: "İncele / Göz", d: "M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7-10-7-10-7ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" },
    // Şekiller
    { id: "v:circle", cat: "Şekiller", label: "Daire", d: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" },
    { id: "v:square", cat: "Şekiller", label: "Kare", d: "M4 4h16v16H4V4Z" },
    { id: "v:diamond", cat: "Şekiller", label: "Elmas", d: "M12 2.5L21.5 12 12 21.5 2.5 12 12 2.5Z" },
    { id: "v:bubble", cat: "Şekiller", label: "Konuşma Balonu", d: "M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.8-.3-4-.9L3 21l1.9-5.5A8.5 8.5 0 1 1 21 11.5Z" },
    { id: "v:crown", cat: "Şekiller", label: "Taç", d: "M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18Z" },
    { id: "v:bookmark", cat: "Şekiller", label: "Yer İmi", d: "M6 3h12v18l-6-4-6 4V3Z" },
    // Adımlar
    { id: "①", cat: "Adımlar", label: "Adım 1" },
    { id: "②", cat: "Adımlar", label: "Adım 2" },
    { id: "③", cat: "Adımlar", label: "Adım 3" },
    { id: "④", cat: "Adımlar", label: "Adım 4" },
    { id: "⑤", cat: "Adımlar", label: "Adım 5" },
    { id: "★", cat: "Adımlar", label: "Dolu Yıldız" },
  ];

  function getStampCatalogItem(iconId) {
    return STAMP_CATALOG.find((x) => x.id === iconId) || null;
  }

  function getStampPreviewHtml(item) {
    if (item && item.d) {
      return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + item.d + '"/></svg>';
    }
    return '<span class="stamp-glyph">' + escapeHtml(item ? item.id : "✕") + '</span>';
  }

  function drawStampAt(ctx, iconId, x, y, size, color, opacity) {
    const item = getStampCatalogItem(iconId);
    ctx.save();
    ctx.globalAlpha = opacity != null ? opacity : 1;
    if (item && item.d && typeof Path2D !== "undefined") {
      const sz = Math.max(18, size || 30);
      const scale = sz / 24;
      ctx.translate(x - sz / 2, y - sz / 2);
      ctx.scale(scale, scale);
      ctx.strokeStyle = color || "#ffffff";
      ctx.lineWidth = 2.1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const path = new Path2D(item.d);
      ctx.stroke(path);
    } else {
      ctx.font = (size || 32) + "px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color || "#ffffff";
      ctx.fillText(iconId || "✕", x, y);
    }
    ctx.restore();
  }

  let _activeStampCat = "Durum";

  function buildStampPickerInto(containerEl, onPicked) {
    if (!containerEl) return;
    const cats = ["Durum", "Planlama", "Şekiller", "Adımlar"];
    const curItem = getStampCatalogItem(state.penSettings && state.penSettings.stampIcon);
    if (curItem && cats.includes(curItem.cat)) _activeStampCat = curItem.cat;

    function render() {
      containerEl.innerHTML = "";
      const tabs = document.createElement("div");
      tabs.className = "stamp-cat-tabs";
      cats.forEach((cat) => {
        const tb = document.createElement("button");
        tb.type = "button";
        tb.className = "stamp-cat-tab" + (cat === _activeStampCat ? " active" : "");
        tb.textContent = cat;
        tb.addEventListener("click", (e) => {
          e.stopPropagation();
          _activeStampCat = cat;
          render();
        });
        tabs.appendChild(tb);
      });
      containerEl.appendChild(tabs);

      const grid = document.createElement("div");
      grid.className = "stamp-icon-grid";
      STAMP_CATALOG.filter((x) => x.cat === _activeStampCat).forEach((item) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ps-stamp-btn" + ((state.penSettings && state.penSettings.stampIcon) === item.id ? " active" : "");
        b.dataset.icon = item.id;
        b.title = item.label;
        b.innerHTML = getStampPreviewHtml(item);
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          state.penSettings.stampIcon = item.id;
          state.penSettings.mode = "stamp";
          scheduleSave();
          updateDrawCursor();
          syncAllPenSettingsUIs();
          render();
          if (typeof onPicked === "function") onPicked(item);
        });
        grid.appendChild(b);
      });
      containerEl.appendChild(grid);
    }
    render();
  }

  function openFloatingStampPopover(anchorBtn) {
    const existing = document.querySelector(".popover.fdt-stamp-popover");
    if (existing) {
      if (typeof existing._cleanup === "function") existing._cleanup();
      existing.remove();
      return;
    }
    closeAnyPopover();
    const pop = document.createElement("div");
    pop.className = "popover fdt-stamp-popover";
    pop.innerHTML = '<div class="fdt-stamp-title">Sembol & Damga Seç (Sağ tık damga siler)</div><div class="fdt-stamp-body"></div>';
    pop.addEventListener("pointerdown", (e) => e.stopPropagation());
    document.body.appendChild(pop);
    let outsideTimer = null;
    const closePop = () => {
      if (outsideTimer) { clearTimeout(outsideTimer); outsideTimer = null; }
      document.removeEventListener("pointerdown", onOutside, true);
      pop.remove();
    };
    const onOutside = (ev) => {
      if (!pop.contains(ev.target) && !anchorBtn.contains(ev.target)) closePop();
    };
    pop._cleanup = () => {
      if (outsideTimer) { clearTimeout(outsideTimer); outsideTimer = null; }
      document.removeEventListener("pointerdown", onOutside, true);
    };
    buildStampPickerInto(pop.querySelector(".fdt-stamp-body"), closePop);
    const r = anchorBtn.getBoundingClientRect();
    const pw = pop.offsetWidth || 260;
    const ph = pop.offsetHeight || 180;
    const left = Math.max(10, Math.min(window.innerWidth - pw - 10, r.left + r.width / 2 - pw / 2));
    const top = Math.max(10, r.top - ph - 10);
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    outsideTimer = setTimeout(() => {
      outsideTimer = null;
      if (!pop.isConnected) return;
      document.addEventListener("pointerdown", onOutside, true);
    }, 0);
  }

  /* ================= Çizim Seçim & Taşıma Aracı (Select / Lasso) ================= */
  let selectedStrokeIds = new Set();
  let drawMarquee = null; // { x1, y1, x2, y2 } in world coords

  function getStrokeWorldPoints(s) {
    if (!s || !Array.isArray(s.points)) return [];
    if (s.widgetId) {
      const w = typeof getWidgetById === "function" ? getWidgetById(s.widgetId) : null;
      if (!w) return [];
      return s.points.map((p) => ({ x: w.x + p.x, y: w.y + p.y }));
    }
    return s.points;
  }

  function getStrokeWorldBBox(s) {
    const pts = getStrokeWorldPoints(s);
    if (!pts.length) return null;
    if (s.kind === "stamp") {
      const half = Math.max(16, (s.size || 30) / 2);
      return { x1: pts[0].x - half, y1: pts[0].y - half, x2: pts[0].x + half, y2: pts[0].y + half };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach((p) => {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    });
    const pad = Math.max(8, (s.width || 3) * 1.5);
    return { x1: minX - pad, y1: minY - pad, x2: maxX + pad, y2: maxY + pad };
  }

  function findStrokeAtPoint(wx, wy) {
    const activeWs = getCurrentDrawScope();
    const list = state.strokes || [];
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      if ((s.workspaceId || "home") !== activeWs) continue;
      if (s.widgetId) {
        const w = typeof getWidgetById === "function" ? getWidgetById(s.widgetId) : null;
        if (!w || w.hidden || w.collapsed || (w.workspaceId || "home") !== activeWs) continue;
      }
      const pts = getStrokeWorldPoints(s);
      if (!pts.length) continue;
      if (s.kind === "stamp") {
        const rad = Math.max(18, (s.size || 30) * 0.6);
        if (Math.hypot(pts[0].x - wx, pts[0].y - wy) <= rad) return s;
      } else if (s.kind === "rect" && pts.length >= 2) {
        const x1 = Math.min(pts[0].x, pts[1].x) - 8, x2 = Math.max(pts[0].x, pts[1].x) + 8;
        const y1 = Math.min(pts[0].y, pts[1].y) - 8, y2 = Math.max(pts[0].y, pts[1].y) + 8;
        if (wx >= x1 && wx <= x2 && wy >= y1 && wy <= y2) return s;
      } else if ((s.kind === "line" || s.kind === "arrow") && pts.length >= 2) {
        if (distPointToSegment(wx, wy, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= 12) return s;
      } else if (pts.length >= 2) {
        for (let k = 0; k < pts.length - 1; k++) {
          if (distPointToSegment(wx, wy, pts[k].x, pts[k].y, pts[k + 1].x, pts[k + 1].y) <= 12) return s;
        }
      }
    }
    return null;
  }

  function moveSelectedStrokesBy(dx, dy) {
    if (!selectedStrokeIds.size || (dx === 0 && dy === 0)) return;
    (state.strokes || []).forEach((s) => {
      if (!selectedStrokeIds.has(s.id) || !Array.isArray(s.points)) return;
      s.points.forEach((p) => {
        p.x += dx;
        p.y += dy;
      });
    });
  }

  function deleteSelectedStrokes() {
    if (!selectedStrokeIds.size) return false;
    const activeWs = getCurrentDrawScope();
    const hasMatch = (state.strokes || []).some((s) => s && selectedStrokeIds.has(s.id) && (s.workspaceId || "home") === activeWs);
    if (!hasMatch) { selectedStrokeIds.clear(); return false; }
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    state.strokes = (state.strokes || []).filter((s) => !(s && selectedStrokeIds.has(s.id) && (s.workspaceId || "home") === activeWs));
    selectedStrokeIds.clear();
    redrawStrokes();
    scheduleSave();
    showToast("Seçili çizimler silindi (Geri al: Ctrl+Z)");
    return true;
  }

  function applyStyleToSelectedStrokes(patch) {
    if (!selectedStrokeIds.size || !patch) return;
    const activeWs = getCurrentDrawScope();
    const targets = (state.strokes || []).filter((s) => s && selectedStrokeIds.has(s.id) && (s.workspaceId || "home") === activeWs);
    if (!targets.length) return;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    let changed = false;
    targets.forEach((s) => {
      if (patch.color !== undefined) { s.color = patch.color; changed = true; }
      if (patch.width !== undefined) {
        s.width = patch.width;
        if (s.kind === "stamp") s.size = patch.width * 5 + 14;
        changed = true;
      }
      if (patch.opacity !== undefined) { s.opacity = patch.opacity; changed = true; }
    });
    if (changed) {
      redrawStrokes();
      scheduleSave();
    }
  }

  let _drawCanvasHasContent = true;

  function redrawStrokes(liveStroke) {
    if (!drawCtx) return;
    const hasStrokes = !!(state && Array.isArray(state.strokes) && state.strokes.length);
    const hasSelBox = !!(state && state.drawingMode && selectedStrokeIds && selectedStrokeIds.size > 0);
    if (!liveStroke && !hasStrokes && !hasSelBox) {
      if (!_drawCanvasHasContent) return;
      drawCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      _drawCanvasHasContent = false;
      return;
    }
    _drawCanvasHasContent = true;
    drawCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const activeWs = getCurrentDrawScope();
    (state.strokes || []).forEach((s) => {
      if (!s || !Array.isArray(s.points) || !s.points.length) return;
      if ((s.workspaceId || "home") !== activeWs) return;
      let pts;
      if (s.widgetId) {
        const w = getWidgetById(s.widgetId);
        if (!w || w.hidden || w.collapsed || (w.workspaceId || "home") !== activeWs) return;
        pts = s.points.map((p) => drawWorldToScreen(w.x + p.x, w.y + p.y));
      } else {
        pts = s.points.map((p) => drawWorldToScreen(p.x, p.y));
      }
      if (s.kind === "stamp") {
        drawStampAt(drawCtx, s.icon, pts[0].x, pts[0].y, s.size || 32, s.color || "#ffffff", s.opacity);
        return;
      }
      if (s.kind === "line" || s.kind === "arrow" || s.kind === "rect") {
        drawShapePrimitive(s.kind, pts[0], pts[1], s.color, s.width, s.opacity);
        return;
      }
      drawPolyline(pts, s.color, s.width, s.opacity, s.mode);
    });
    if (liveStroke) {
      const liveScreenPts = (liveStroke.points || []).map((p) => drawWorldToScreen(p.x, p.y));
      if (liveStroke.kind === "line" || liveStroke.kind === "arrow" || liveStroke.kind === "rect") {
        drawShapePrimitive(
          liveStroke.kind,
          liveScreenPts[0],
          liveScreenPts[1],
          state.penSettings.color,
          state.penSettings.width,
          state.penSettings.opacity
        );
      } else if (liveScreenPts.length) {
        drawPolyline(liveScreenPts, state.penSettings.color, state.penSettings.width, state.penSettings.opacity, state.penSettings.mode);
      }
    }

    // Seçili çizimler için kesikli vurgu çerçevesi ve çoklu seçim (marquee) kutusu
    if (state && state.drawingMode && selectedStrokeIds.size > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      let anyBox = false;
      (state.strokes || []).forEach((s) => {
        if (!selectedStrokeIds.has(s.id) || (s.workspaceId || "home") !== activeWs) return;
        const bb = getStrokeWorldBBox(s);
        if (!bb) return;
        const pA = drawWorldToScreen(bb.x1, bb.y1);
        const pB = drawWorldToScreen(bb.x2, bb.y2);
        minX = Math.min(minX, pA.x, pB.x);
        minY = Math.min(minY, pA.y, pB.y);
        maxX = Math.max(maxX, pA.x, pB.x);
        maxY = Math.max(maxY, pA.y, pB.y);
        anyBox = true;
      });
      if (anyBox) {
        const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#6366F1";
        drawCtx.save();
        drawCtx.strokeStyle = accent;
        drawCtx.lineWidth = 1.5;
        drawCtx.setLineDash([5, 4]);
        drawCtx.strokeRect(minX, minY, Math.max(12, maxX - minX), Math.max(12, maxY - minY));
        drawCtx.setLineDash([]);
        drawCtx.fillStyle = accent;
        [[minX, minY], [maxX, minY], [minX, maxY], [maxX, maxY]].forEach(([cx, cy]) => {
          drawCtx.fillRect(cx - 3, cy - 3, 6, 6);
        });
        drawCtx.restore();
      }
    }
    if (drawMarquee) {
      const p1 = drawWorldToScreen(drawMarquee.x1, drawMarquee.y1);
      const p2 = drawWorldToScreen(drawMarquee.x2, drawMarquee.y2);
      const rx = Math.min(p1.x, p2.x), ry = Math.min(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x), rh = Math.abs(p2.y - p1.y);
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#6366F1";
      drawCtx.save();
      drawCtx.fillStyle = accent;
      drawCtx.globalAlpha = 0.14;
      drawCtx.fillRect(rx, ry, rw, rh);
      drawCtx.globalAlpha = 0.85;
      drawCtx.strokeStyle = accent;
      drawCtx.lineWidth = 1.2;
      drawCtx.setLineDash([4, 3]);
      drawCtx.strokeRect(rx, ry, rw, rh);
      drawCtx.restore();
    }
  }

  function pushStamp(icon, x, y) {
    const widget = widgetAtPoint(x, y);
    const point = widget ? { x: x - widget.x, y: y - widget.y } : { x: x, y: y };
    state.strokes.push({
      id: uid("s"),
      workspaceId: getCurrentDrawScope(),
      kind: "stamp",
      icon: icon,
      color: state.penSettings.color,
      opacity: state.penSettings.opacity != null ? state.penSettings.opacity : 1,
      widgetId: widget ? widget.id : null,
      points: [point],
      size: (state.penSettings.width || 3) * 5 + 14,
    });
    redrawStrokes();
    scheduleSave();
  }

  function pushStrokeSegment(segPts, widget) {
    const ps = state.penSettings;
    state.strokes.push({
      id: uid("s"),
      workspaceId: getCurrentDrawScope(),
      widgetId: widget ? widget.id : null,
      points: widget ? segPts.map((p) => ({ x: p.x - widget.x, y: p.y - widget.y })) : segPts.slice(),
      color: ps.color, width: ps.width, opacity: ps.opacity, mode: ps.mode,
    });
  }

  function finalizeShapeStroke(stroke) {
    const p1 = stroke.points[0], p2 = stroke.points[1];
    if (!p1 || !p2 || Math.hypot(p2.x - p1.x, p2.y - p1.y) < 3) {
      redrawStrokes();
      return;
    }
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    const ps = state.penSettings;
    const w1 = widgetAtPoint(p1.x, p1.y);
    const w2 = widgetAtPoint(p2.x, p2.y);
    const sameW = (w1 && w2 && w1.id === w2.id) ? w1 : null;
    state.strokes.push({
      id: uid("s"),
      workspaceId: getCurrentDrawScope(),
      kind: stroke.kind,
      widgetId: sameW ? sameW.id : null,
      points: sameW
        ? [{ x: p1.x - sameW.x, y: p1.y - sameW.y }, { x: p2.x - sameW.x, y: p2.y - sameW.y }]
        : [{ x: p1.x, y: p1.y }, { x: p2.x, y: p2.y }],
      color: ps.color,
      width: ps.width,
      opacity: ps.opacity,
      mode: stroke.kind,
    });
    redrawStrokes();
    scheduleSave();
  }

  function finalizeStroke(stroke) {
    if (stroke.kind === "line" || stroke.kind === "arrow" || stroke.kind === "rect") {
      finalizeShapeStroke(stroke);
      return;
    }
    const pts = stroke.points;
    if (pts.length < 2) return;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    let segPts = [pts[0]];
    let segWidget = widgetAtPoint(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      const w = widgetAtPoint(pts[i].x, pts[i].y);
      const curId = w ? w.id : null;
      const segId = segWidget ? segWidget.id : null;
      if (curId === segId) {
        segPts.push(pts[i]);
      } else {
        if (segPts.length >= 2) pushStrokeSegment(segPts, segWidget);
        segPts = [pts[i - 1], pts[i]];
        segWidget = w;
      }
    }
    if (segPts.length >= 2) pushStrokeSegment(segPts, segWidget);
    redrawStrokes();
    scheduleSave();
  }

  function distPointToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function eraseNear(x, y, onFirstHit) {
    const threshold = 14;
    const activeWs = getCurrentDrawScope();
    const toRemove = new Set();
    state.strokes.forEach((s) => {
      if (!s || !Array.isArray(s.points) || !s.points.length) return;
      if ((s.workspaceId || "home") !== activeWs) return;
      let pts;
      if (s.widgetId) {
        const w = getWidgetById(s.widgetId);
        if (!w || w.hidden || w.collapsed || (w.workspaceId || "home") !== activeWs) return;
        pts = s.points.map((p) => ({ x: w.x + p.x, y: w.y + p.y }));
      } else {
        pts = s.points;
      }
      let hit = false;
      if ((s.kind === "line" || s.kind === "arrow") && pts.length >= 2) {
        hit = distPointToSegment(x, y, pts[0].x, pts[0].y, pts[1].x, pts[1].y) < threshold;
      } else if (s.kind === "rect" && pts.length >= 2) {
        const x1 = Math.min(pts[0].x, pts[1].x), x2 = Math.max(pts[0].x, pts[1].x);
        const y1 = Math.min(pts[0].y, pts[1].y), y2 = Math.max(pts[0].y, pts[1].y);
        hit =
          distPointToSegment(x, y, x1, y1, x2, y1) < threshold ||
          distPointToSegment(x, y, x2, y1, x2, y2) < threshold ||
          distPointToSegment(x, y, x2, y2, x1, y2) < threshold ||
          distPointToSegment(x, y, x1, y2, x1, y1) < threshold;
      } else if (pts.length >= 2) {
        for (let i = 0; i < pts.length - 1; i++) {
          if (distPointToSegment(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) < threshold) {
            hit = true;
            break;
          }
        }
      } else {
        hit = pts.some((p) => Math.hypot(p.x - x, p.y - y) < threshold);
      }
      if (hit) toRemove.add(s.id);
    });
    if (toRemove.size > 0) {
      if (typeof onFirstHit === "function") onFirstHit();
      state.strokes = state.strokes.filter((s) => !toRemove.has(s.id));
      redrawStrokes();
      scheduleSave();
    }
  }

  function clearWorkspaceStrokes() {
    const activeWs = getCurrentDrawScope();
    const hasAny = (state.strokes || []).some((s) => (s.workspaceId || "home") === activeWs);
    if (!hasAny) return;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    state.strokes = state.strokes.filter((s) => (s.workspaceId || "home") !== activeWs);
    selectedStrokeIds.clear();
    redrawStrokes();
    scheduleSave();
    showToast("Bu sayfadaki çizimler temizlendi (Geri al: Ctrl+Z)");
  }

  function removeStampNear(x, y) {
    const threshold = 20;
    const activeWs = getCurrentDrawScope();
    let hitId = null;
    for (const s of state.strokes) {
      if (!s || !Array.isArray(s.points) || !s.points.length) continue;
      if ((s.workspaceId || "home") !== activeWs) continue;
      if (s.kind !== "stamp") continue;
      let pt = s.points[0];
      if (s.widgetId) {
        const w = getWidgetById(s.widgetId);
        if (!w || w.hidden || w.collapsed || (w.workspaceId || "home") !== activeWs) continue;
        pt = { x: w.x + pt.x, y: w.y + pt.y };
      }
      if (Math.hypot(pt.x - x, pt.y - y) < threshold) {
        hitId = s.id;
        break;
      }
    }
    if (hitId) {
      if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      state.strokes = state.strokes.filter((s) => s.id !== hitId);
      redrawStrokes();
      scheduleSave();
    }
  }

  function updateDrawCursor() {
    drawLayerEl.classList.remove("mode-pen", "mode-highlighter", "mode-eraser", "mode-stamp", "mode-shape", "mode-select");
    if (!state.drawingMode) return;
    const m = state.penSettings.mode;
    if (m === "select") drawLayerEl.classList.add("mode-select");
    else if (m === "eraser") drawLayerEl.classList.add("mode-eraser");
    else if (m === "highlighter") drawLayerEl.classList.add("mode-highlighter");
    else if (m === "stamp") drawLayerEl.classList.add("mode-stamp");
    else if (m === "line" || m === "arrow" || m === "rect") drawLayerEl.classList.add("mode-shape");
    else drawLayerEl.classList.add("mode-pen");
  }

  function snapLineEndpoint(p1, x2, y2, shiftKey) {
    if (!shiftKey) return { x: x2, y: y2 };
    const dx = x2 - p1.x, dy = y2 - p1.y;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    return { x: p1.x + Math.cos(snapped) * dist, y: p1.y + Math.sin(snapped) * dist };
  }

  function wireDrawing() {
    drawLayerEl.addEventListener("contextmenu", (e) => {
      if (state.drawingMode) e.preventDefault();
    });
    drawLayerEl.addEventListener("pointerdown", (e) => {
      if (!state.drawingMode) return;
      if (e.button === 1) return;
      const wp = drawScreenToWorld(e.clientX, e.clientY);
      const mode = state.penSettings.mode;
      if (mode === "select" && e.button === 0) {
        const hit = findStrokeAtPoint(wp.x, wp.y);
        if (hit) {
          if (e.shiftKey) {
            if (selectedStrokeIds.has(hit.id)) selectedStrokeIds.delete(hit.id);
            else selectedStrokeIds.add(hit.id);
          } else if (!selectedStrokeIds.has(hit.id)) {
            selectedStrokeIds = new Set([hit.id]);
          }
          currentStroke = { selectingMove: true, lastX: wp.x, lastY: wp.y, moved: false };
          redrawStrokes();
          drawLayerEl.setPointerCapture(e.pointerId);
        } else {
          if (!e.shiftKey) selectedStrokeIds.clear();
          drawMarquee = { x1: wp.x, y1: wp.y, x2: wp.x, y2: wp.y };
          currentStroke = { selectingMarquee: true };
          redrawStrokes();
          drawLayerEl.setPointerCapture(e.pointerId);
        }
        return;
      }
      if (mode === "stamp") {
        if (e.button === 2) {
          removeStampNear(wp.x, wp.y);
          return;
        }
        pushUndoSnapshot();
        pushStamp(state.penSettings.stampIcon || "✕", wp.x, wp.y);
        return;
      }
      const isEraser = mode === "eraser" || e.button === 2;
      if (isEraser) {
        drawLayerEl.classList.add("mode-eraser");
        currentStroke = { erasing: true, erasedUndoPushed: false };
        eraseNear(wp.x, wp.y, () => {
          if (!currentStroke.erasedUndoPushed) {
            currentStroke.erasedUndoPushed = true;
            if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          }
        });
        drawLayerEl.setPointerCapture(e.pointerId);
        return;
      }
      if (mode === "line" || mode === "arrow" || mode === "rect") {
        currentStroke = {
          kind: mode,
          points: [{ x: wp.x, y: wp.y }, { x: wp.x, y: wp.y }],
        };
      } else {
        currentStroke = { points: [{ x: wp.x, y: wp.y }] };
      }
      drawLayerEl.setPointerCapture(e.pointerId);
    });
    drawLayerEl.addEventListener("pointermove", (e) => {
      if (!currentStroke) return;
      const wp = drawScreenToWorld(e.clientX, e.clientY);
      if (currentStroke.selectingMove) {
        const dx = wp.x - currentStroke.lastX;
        const dy = wp.y - currentStroke.lastY;
        if (!currentStroke.moved && Math.hypot(dx, dy) > 1.5) {
          currentStroke.moved = true;
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        }
        if (currentStroke.moved) {
          moveSelectedStrokesBy(dx, dy);
          currentStroke.lastX = wp.x;
          currentStroke.lastY = wp.y;
          redrawStrokes();
        }
        return;
      }
      if (currentStroke.selectingMarquee && drawMarquee) {
        drawMarquee.x2 = wp.x;
        drawMarquee.y2 = wp.y;
        const mx1 = Math.min(drawMarquee.x1, drawMarquee.x2), mx2 = Math.max(drawMarquee.x1, drawMarquee.x2);
        const my1 = Math.min(drawMarquee.y1, drawMarquee.y2), my2 = Math.max(drawMarquee.y1, drawMarquee.y2);
        const activeWs = getCurrentDrawScope();
        selectedStrokeIds.clear();
        (state.strokes || []).forEach((s) => {
          if ((s.workspaceId || "home") !== activeWs) return;
          const bb = getStrokeWorldBBox(s);
          if (!bb) return;
          if (!(bb.x2 < mx1 || bb.x1 > mx2 || bb.y2 < my1 || bb.y1 > my2)) {
            selectedStrokeIds.add(s.id);
          }
        });
        redrawStrokes();
        return;
      }
      if (currentStroke.erasing) {
        eraseNear(wp.x, wp.y, () => {
          if (currentStroke && !currentStroke.erasedUndoPushed) {
            currentStroke.erasedUndoPushed = true;
            if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          }
        });
        return;
      }
      if (currentStroke.kind === "line" || currentStroke.kind === "arrow") {
        currentStroke.points[1] = snapLineEndpoint(currentStroke.points[0], wp.x, wp.y, e.shiftKey);
      } else if (currentStroke.kind === "rect") {
        currentStroke.points[1] = { x: wp.x, y: wp.y };
      } else {
        currentStroke.points.push({ x: wp.x, y: wp.y });
      }
      redrawStrokes(currentStroke);
    });
    const finishPointer = () => {
      if (!currentStroke) return;
      if (currentStroke.selectingMove) {
        if (currentStroke.moved) scheduleSave();
      } else if (currentStroke.selectingMarquee) {
        drawMarquee = null;
        redrawStrokes();
      } else if (!currentStroke.erasing) {
        finalizeStroke(currentStroke);
      }
      currentStroke = null;
      updateDrawCursor();
    };
    drawLayerEl.addEventListener("pointerup", finishPointer);
    drawLayerEl.addEventListener("pointercancel", () => {
      if (!currentStroke) return;
      currentStroke = null;
      drawMarquee = null;
      redrawStrokes();
      updateDrawCursor();
    });

    // Seçili çizimleri Delete/Backspace ile sil, Escape ile seçimi kaldır
    document.addEventListener("keydown", (e) => {
      if (!state || !state.drawingMode || !selectedStrokeIds.size) return;
      const ae = document.activeElement;
      if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable)) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelectedStrokes();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        selectedStrokeIds.clear();
        redrawStrokes();
      }
    });
  }

  function setDrawingMode(on) {
    state.drawingMode = on;
    if (!on) {
      const sp = document.querySelector(".popover.fdt-stamp-popover");
      if (sp) { if (typeof sp._cleanup === "function") sp._cleanup(); sp.remove(); }
      selectedStrokeIds.clear();
      drawMarquee = null;
      if (currentStroke) currentStroke = null;
      redrawStrokes();
    }
    drawLayerEl.classList.toggle("active", on);
    document.body.classList.toggle("drawing-mode-active", !!on);
    applyDrawLayerOrder();
    updateDrawCursor();
    renderFloatingDrawToolbar();
  }

  function syncAllPenSettingsUIs() {
    renderFloatingDrawToolbar();
    document.querySelectorAll('.widget[data-type="pensettings"]').forEach((el) => {
      if (typeof el._penSettingsSync === "function") el._penSettingsSync();
      if (typeof el._penSettingsRenderRecents === "function") el._penSettingsRenderRecents();
    });
  }

  function renderFloatingDrawToolbar() {
    let bar = document.getElementById("floating-draw-toolbar");
    if (!state || !state.drawingMode) {
      if (bar) bar.remove();
      return;
    }
    const ps = state.penSettings || { color: "#ffffff", width: 3, opacity: 1, mode: "pen", layerOrder: "above" };
    const m = ps.mode || "pen";
    const layer = ps.layerOrder || "above";
    const quickColors = ["#ffffff", "#FF2E4D", "#F4FF1F", "#00F0FF", "#4ADE80", "#A855F7"];

    if (!bar) {
      bar = document.createElement("div");
      bar.id = "floating-draw-toolbar";
      bar.className = "floating-draw-toolbar";
      bar.innerHTML =
        '<div class="fdt-group">' +
          '<button type="button" class="fdt-btn" data-mode="select" title="Seç & Taşı (Çizimleri seç, taşı, renklendir, Del ile sil)"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 9-7 1.5L9.5 21 5 3z"/></svg></button>' +
          '<button type="button" class="fdt-btn" data-mode="pen" title="Serbest Kalem">' + ICON.pencil + '</button>' +
          '<button type="button" class="fdt-btn" data-mode="highlighter" title="Fosforlu Kalem">' + ICON.highlighter + '</button>' +
          '<button type="button" class="fdt-btn" data-mode="line" title="Düz Çizgi (Shift: 45°)"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="20" x2="20" y2="4"/></svg></button>' +
          '<button type="button" class="fdt-btn" data-mode="arrow" title="Ok (Arrow)"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><line x1="5" y1="19" x2="19" y2="5"/><polyline points="11 5 19 5 19 13"/></svg></button>' +
          '<button type="button" class="fdt-btn" data-mode="rect" title="Dikdörtgen"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="2"/></svg></button>' +
          '<button type="button" class="fdt-btn" data-mode="stamp" title="Damga (Sağ tık damga siler)">' + ICON.stamp + '</button>' +
          '<button type="button" class="fdt-btn" data-mode="eraser" title="Silgi (Sağ tık da siler)">' + ICON.eraser + '</button>' +
        '</div>' +
        '<div class="fdt-sep"></div>' +
        '<div class="fdt-group fdt-colors">' +
          quickColors.map((c) =>
            '<button type="button" class="fdt-swatch" data-color="' + c + '" style="background:' + c + '" title="' + c + '"></button>'
          ).join("") +
          '<label class="fdt-color-picker" title="Özel Renk Seç">' +
            '<input type="color" class="fdt-color-input" value="' + (ps.color || "#ffffff") + '">' +
          '</label>' +
        '</div>' +
        '<div class="fdt-sep"></div>' +
        '<div class="fdt-group fdt-sliders">' +
          '<label class="fdt-slider-item" title="Çizgi Kalınlığı">' +
            '<span class="fdt-slider-lbl">Kalınlık <b class="fdt-width-val">' + Math.round(ps.width || 3) + 'px</b></span>' +
            '<input type="range" class="fdt-width-range" min="1" max="20" step="1" value="' + (ps.width || 3) + '">' +
          '</label>' +
          '<label class="fdt-slider-item" title="Şeffaflık / Opaklık">' +
            '<span class="fdt-slider-lbl">Şeffaflık <b class="fdt-opacity-val">%' + Math.round((ps.opacity != null ? ps.opacity : 1) * 100) + '</b></span>' +
            '<input type="range" class="fdt-opacity-range" min="0.15" max="1" step="0.05" value="' + (ps.opacity != null ? ps.opacity : 1) + '">' +
          '</label>' +
        '</div>' +
        '<div class="fdt-sep"></div>' +
        '<div class="fdt-group">' +
          '<button type="button" class="fdt-btn fdt-undo-btn" title="Geri Al (Ctrl+Z)">' + ICON.undo + '</button>' +
          '<button type="button" class="fdt-btn fdt-layer-btn" title="Çizim Katmanı Sırası (Widget Üstünde / Altında)"></button>' +
          '<button type="button" class="fdt-btn fdt-clear-btn" title="Bu sayfadaki çizimleri temizle">' + ICON.trash + '</button>' +
          '<button type="button" class="fdt-btn fdt-close-btn" title="Çizim Modundan Çık (Esc)">' + ICON.close + '</button>' +
        '</div>';
      document.body.appendChild(bar);

      bar.addEventListener("pointerdown", (e) => e.stopPropagation());

      bar.querySelectorAll(".fdt-btn[data-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const prevMode = state.penSettings.mode;
          state.penSettings.mode = btn.dataset.mode;
          if (prevMode === "select" && btn.dataset.mode !== "select" && selectedStrokeIds.size) {
            selectedStrokeIds.clear();
            redrawStrokes();
          }
          updateDrawCursor();
          scheduleSave();
          syncAllPenSettingsUIs();
          if (btn.dataset.mode === "stamp") {
            openFloatingStampPopover(btn);
          } else {
            const sp = document.querySelector(".popover.fdt-stamp-popover");
            if (sp) { if (typeof sp._cleanup === "function") sp._cleanup(); sp.remove(); }
          }
        });
      });

      bar.querySelectorAll(".fdt-swatch").forEach((sw) => {
        sw.addEventListener("click", () => {
          state.penSettings.color = sw.dataset.color;
          if (selectedStrokeIds.size) applyStyleToSelectedStrokes({ color: sw.dataset.color });
          if (typeof pushRecentColor === "function") pushRecentColor(sw.dataset.color);
          scheduleSave();
          syncAllPenSettingsUIs();
        });
      });

      const colorInp = bar.querySelector(".fdt-color-input");
      if (colorInp) {
        colorInp.addEventListener("input", (e) => {
          state.penSettings.color = e.target.value;
          if (selectedStrokeIds.size) applyStyleToSelectedStrokes({ color: e.target.value });
          scheduleSave();
          syncAllPenSettingsUIs();
        });
        colorInp.addEventListener("change", (e) => {
          if (typeof pushRecentColor === "function") pushRecentColor(e.target.value);
          scheduleSave();
          syncAllPenSettingsUIs();
        });
      }

      const widthInp = bar.querySelector(".fdt-width-range");
      if (widthInp) {
        widthInp.addEventListener("input", (e) => {
          const wVal = parseFloat(e.target.value) || 3;
          state.penSettings.width = wVal;
          const wLbl = bar.querySelector(".fdt-width-val");
          if (wLbl) wLbl.textContent = Math.round(wVal) + "px";
          if (selectedStrokeIds.size) applyStyleToSelectedStrokes({ width: wVal });
          scheduleSave();
          document.querySelectorAll('.widget[data-type="pensettings"]').forEach((el) => {
            if (typeof el._penSettingsSync === "function") el._penSettingsSync();
          });
        });
      }

      const opacityInp = bar.querySelector(".fdt-opacity-range");
      if (opacityInp) {
        opacityInp.addEventListener("input", (e) => {
          const oVal = parseFloat(e.target.value) || 1;
          state.penSettings.opacity = oVal;
          const oLbl = bar.querySelector(".fdt-opacity-val");
          if (oLbl) oLbl.textContent = "%" + Math.round(oVal * 100);
          if (selectedStrokeIds.size) applyStyleToSelectedStrokes({ opacity: oVal });
          scheduleSave();
          document.querySelectorAll('.widget[data-type="pensettings"]').forEach((el) => {
            if (typeof el._penSettingsSync === "function") el._penSettingsSync();
          });
        });
      }

      bar.querySelector(".fdt-undo-btn").addEventListener("click", () => {
        if (typeof undo === "function") undo();
      });

      bar.querySelector(".fdt-layer-btn").addEventListener("click", () => {
        state.penSettings.layerOrder = (state.penSettings.layerOrder === "below") ? "above" : "below";
        applyDrawLayerOrder();
        scheduleSave();
        syncAllPenSettingsUIs();
        showToast(state.penSettings.layerOrder === "below" ? "Çizimler widget'ların altında" : "Çizimler widget'ların üstünde");
      });

      bar.querySelector(".fdt-clear-btn").addEventListener("click", () => {
        clearWorkspaceStrokes();
      });

      bar.querySelector(".fdt-close-btn").addEventListener("click", () => {
        setDrawingMode(false);
        const drawBtn = document.getElementById("cp-draw");
        if (drawBtn) drawBtn.classList.remove("active");
        scheduleSave();
      });
    }

    // Mevcut çubuk değerlerini yerinde güncelle (input sürüklemesi bozulmaz)
    bar.querySelectorAll(".fdt-btn[data-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === m);
    });
    bar.querySelectorAll(".fdt-swatch").forEach((sw) => {
      sw.classList.toggle("active", (ps.color || "").toUpperCase() === (sw.dataset.color || "").toUpperCase());
    });
    const cInp = bar.querySelector(".fdt-color-input");
    if (cInp && document.activeElement !== cInp) cInp.value = ps.color || "#ffffff";
    const wInp = bar.querySelector(".fdt-width-range");
    if (wInp && document.activeElement !== wInp) wInp.value = ps.width || 3;
    const wValEl = bar.querySelector(".fdt-width-val");
    if (wValEl) wValEl.textContent = Math.round(ps.width || 3) + "px";
    const oInp = bar.querySelector(".fdt-opacity-range");
    if (oInp && document.activeElement !== oInp) oInp.value = ps.opacity != null ? ps.opacity : 1;
    const oValEl = bar.querySelector(".fdt-opacity-val");
    if (oValEl) oValEl.textContent = "%" + Math.round((ps.opacity != null ? ps.opacity : 1) * 100);
    const lBtn = bar.querySelector(".fdt-layer-btn");
    if (lBtn) lBtn.textContent = layer === "below" ? "Katman: Altta" : "Katman: Üstte";
  }
