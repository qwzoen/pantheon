"use strict";
/* js/23-liquid-glass.js — Saf Optik Apple Liquid Glass Motoru v4 (Yüksek Kırılma + RGB Prizma + Temiz Kenar)
   - Pikselli/çift kenarlık yaratan SVG iç parlama (specUrl) tamamen kaldırıldı; kenar ışığı CSS'te
     tek parça 1px vektör olarak çizilir (her boyutta jilet gibi pürüzsüz).
   - Yüksek çözünürlüklü (320px) dışbükey Squircle SDF + Snell Yasası (n=1.58) güçlü cam merceği
   - Kenarlarda gerçek, canlı RGB dalga boyu prizma renk ayrışması (Chromatic Dispersion)
   - Varsayılan 1px (haplarda 0px) kristal berraklık -> arka plan kırılması cam gibi keskin görünür */

(function initLiquidGlassEngine() {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const FILTER_CACHE = new Map();
  const MAX_DYNAMIC_FILTERS = 48;
  const DEFAULT_LG_BLUR = 1;
  let dynCounter = 0;

  let svgRoot = null;
  let defsEl = null;

  /**
   * 1:1 en/boy ve köşe yarıçapına tam oturan saf Snell kırılma haritası (R=dX, G=dY).
   * Pikselli kenar bozulmasını önlemek için yüksek çözünürlükte (maks 320px eksen) üretilir.
   */
  function generateSnellMap(opts) {
    const cssW = Math.max(24, Math.round(opts.width || 256));
    const cssH = Math.max(20, Math.round(opts.height || 256));
    const cssR = Math.max(4, Math.min(opts.radius != null ? opts.radius : 26, cssW * 0.5, cssH * 0.5));
    const cssBezel = Math.max(12, Math.min(opts.bezel != null ? opts.bezel : 32, Math.min(cssW, cssH) * 0.48));
    const ior = opts.ior || 1.58;

    const maxAxis = Math.max(cssW, cssH);
    const scaleRes = maxAxis > 320 ? 320 / maxAxis : (maxAxis > 180 ? 0.85 : 1);
    const w = Math.max(48, Math.round(cssW * scaleRes));
    const h = Math.max(32, Math.round(cssH * scaleRes));
    const sx = w / cssW;
    const sy = h / cssH;
    const r = Math.min(cssR * sx, cssR * sy);
    const avgScale = (sx + sy) * 0.5;
    const bezel = Math.max(6, cssBezel * avgScale);

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    const imgData = ctx.createImageData(w, h);
    const d = imgData.data;

    const hx = w * 0.5;
    const hy = h * 0.5;
    const ix = Math.max(0, hx - r);
    const iy = Math.max(0, hy - r);

    const vecX = new Float32Array(w * h);
    const vecY = new Float32Array(w * h);
    let maxMag = 0.0001;

    for (let y = 0; y < h; y++) {
      const py = y + 0.5 - hy;
      const qy = Math.abs(py) - iy;
      for (let x = 0; x < w; x++) {
        const px = x + 0.5 - hx;
        const qx = Math.abs(px) - ix;
        const mx = Math.max(qx, 0);
        const my = Math.max(qy, 0);
        const outLen = Math.hypot(mx, my);
        const sdf = outLen + Math.min(Math.max(qx, qy), 0) - r;
        const distIn = -sdf;

        if (distIn <= 0 || distIn >= bezel) continue;

        let nx = 0;
        let ny = 0;
        if (outLen > 0.0001) {
          nx = (px >= 0 ? 1 : -1) * (mx / outLen);
          ny = (py >= 0 ? 1 : -1) * (my / outLen);
        } else if (qx > qy) {
          nx = px >= 0 ? 1 : -1;
        } else {
          ny = py >= 0 ? 1 : -1;
        }

        // Apple Convex Squircle eğrisi: h(t) = (1 - (1 - t)^4)^(1/4)
        const t = Math.max(0.015, Math.min(1, distIn / bezel));
        const omt = 1 - t;
        const denom = Math.pow(Math.max(0.0005, 1 - Math.pow(omt, 4)), 0.75);
        const slope = Math.min(4.2, Math.pow(omt, 3) / denom);

        // Saf Snell yasası: dışbükey cam kenarından içeri derin kırılma
        const theta1 = Math.atan(slope);
        const theta2 = Math.asin(Math.max(-0.99, Math.min(0.99, Math.sin(theta1) / ior)));
        const mag = Math.tan(theta1 - theta2);

        const idx = y * w + x;
        const dx = -nx * mag;
        const dy = -ny * mag;
        vecX[idx] = dx;
        vecY[idx] = dy;
        const m = Math.hypot(dx, dy);
        if (m > maxMag) maxMag = m;
      }
    }

    const inv = 126 / maxMag;
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      d[o]     = Math.max(0, Math.min(255, Math.round(128 + vecX[i] * inv)));
      d[o + 1] = Math.max(0, Math.min(255, Math.round(128 + vecY[i] * inv)));
      d[o + 2] = 128;
      d[o + 3] = 255;
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL("image/png");
  }

  function buildFilterNode(opts) {
    const { id, dispUrl, width, height, scaleBase, chromaSpread } = opts;
    const refW = Math.max(24, width || 256);
    const refH = Math.max(20, height || 256);
    const refDiag = Math.sqrt((refW * refW + refH * refH) * 0.5);

    const sR = ((scaleBase + chromaSpread) / refDiag).toFixed(5);
    const sG = (scaleBase / refDiag).toFixed(5);
    const sB = (Math.max(1, scaleBase - chromaSpread) / refDiag).toFixed(5);

    const xml =
      '<filter id="' + id + '" filterUnits="objectBoundingBox" primitiveUnits="objectBoundingBox" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">' +
        '<feImage href="' + dispUrl + '" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="dispMap"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="dispMap" scale="' + sR + '" xChannelSelector="R" yChannelSelector="G" result="dispR"/>' +
        '<feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chR"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="dispMap" scale="' + sG + '" xChannelSelector="R" yChannelSelector="G" result="dispG"/>' +
        '<feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chG"/>' +
        '<feDisplacementMap in="SourceGraphic" in2="dispMap" scale="' + sB + '" xChannelSelector="R" yChannelSelector="G" result="dispB"/>' +
        '<feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="chB"/>' +
        '<feBlend in="chR" in2="chG" mode="screen" result="chRG"/>' +
        '<feBlend in="chRG" in2="chB" mode="screen"/>' +
      '</filter>';

    const tmp = document.createElementNS(SVG_NS, "svg");
    tmp.innerHTML = xml;
    return tmp.firstElementChild;
  }

  function ensureSvgContainer() {
    if (svgRoot && defsEl && document.body.contains(svgRoot)) return defsEl;
    const existing = document.getElementById("lg-optical-svg");
    if (existing) existing.remove();

    svgRoot = document.createElementNS(SVG_NS, "svg");
    svgRoot.id = "lg-optical-svg";
    svgRoot.setAttribute("width", "1");
    svgRoot.setAttribute("height", "1");
    svgRoot.setAttribute("aria-hidden", "true");
    svgRoot.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;overflow:hidden;pointer-events:none;";

    defsEl = document.createElementNS(SVG_NS, "defs");
    svgRoot.appendChild(defsEl);

    const cardMap = generateSnellMap({ width: 256, height: 220, radius: 26, bezel: 34, ior: 1.56 });
    const pillMap = generateSnellMap({ width: 320, height: 84, radius: 28, bezel: 30, ior: 1.60 });

    defsEl.appendChild(buildFilterNode({
      id: "lg-refract-card",
      dispUrl: cardMap,
      width: 256,
      height: 220,
      scaleBase: 54,
      chromaSpread: 7.5,
    }));
    defsEl.appendChild(buildFilterNode({
      id: "lg-refract-pill",
      dispUrl: pillMap,
      width: 320,
      height: 84,
      scaleBase: 58,
      chromaSpread: 8.5,
    }));

    document.body.insertBefore(svgRoot, document.body.firstChild);
    return defsEl;
  }

  function getTierProfile(tier, w, h) {
    const minDim = Math.min(w, h);
    if (tier === "pill") {
      const bezel = Math.max(15, Math.min(34, Math.round(minDim * 0.46)));
      const scaleBase = Math.max(28, Math.min(62, Math.round(bezel * 1.92)));
      return {
        bezel,
        scaleBase,
        chromaSpread: Math.max(4.5, Math.min(9.5, scaleBase * 0.155)),
        ior: 1.60,
      };
    }
    if (tier === "popover") {
      const bezel = Math.max(18, Math.min(32, Math.round(minDim * 0.22)));
      const scaleBase = Math.max(30, Math.min(46, Math.round(bezel * 1.50)));
      return {
        bezel,
        scaleBase,
        chromaSpread: 5.5,
        ior: 1.54,
      };
    }
    // tier === "card" (normal widget'lar ve #all-notes-panel): derin, net, belirgin cam kırılması + RGB prizma
    const bezel = Math.max(22, Math.min(38, Math.round(minDim * 0.26)));
    const scaleBase = Math.max(40, Math.min(60, Math.round(bezel * 1.72)));
    return {
      bezel,
      scaleBase,
      chromaSpread: Math.max(5.0, Math.min(9.0, scaleBase * 0.15)),
      ior: 1.56,
    };
  }

  function getOrCreateDynamicFilter(w, h, radius, tier) {
    const defs = ensureSvgContainer();
    const qw = Math.max(24, Math.round(w / 8) * 8);
    const qh = Math.max(20, Math.round(h / 8) * 8);
    const qr = Math.max(6, Math.min(Math.round(radius / 2) * 2, Math.floor(Math.min(qw, qh) * 0.5)));
    const key = tier + ":" + qw + "x" + qh + "r" + qr;

    const cached = FILTER_CACHE.get(key);
    if (cached) {
      FILTER_CACHE.delete(key);
      FILTER_CACHE.set(key, cached);
      return cached.id;
    }

    if (FILTER_CACHE.size >= MAX_DYNAMIC_FILTERS) {
      // Canlı olarak referans edilen filtreleri silme (yalnızca kullanılmayan en eski filtreyi at)
      const inUseIds = new Set();
      document.querySelectorAll(SURFACE_SELECTOR + ", .widget-bg-layer").forEach((n) => {
        const fv = n.style && n.style.getPropertyValue("--lg-filter");
        const m = fv && /url\(#([^)]+)\)/.exec(fv);
        if (m) inUseIds.add(m[1]);
      });
      for (const [k, entry] of FILTER_CACHE) {
        if (!inUseIds.has(entry.id)) {
          if (entry && entry.el && entry.el.parentNode) entry.el.remove();
          FILTER_CACHE.delete(k);
          if (FILTER_CACHE.size < MAX_DYNAMIC_FILTERS) break;
        }
      }
    }

    const prof = getTierProfile(tier, qw, qh);
    const dispUrl = generateSnellMap({
      width: qw,
      height: qh,
      radius: qr,
      bezel: prof.bezel,
      ior: prof.ior,
    });

    const id = "lg-dyn-" + (++dynCounter);
    const filterEl = buildFilterNode({
      id,
      dispUrl,
      width: qw,
      height: qh,
      scaleBase: prof.scaleBase,
      chromaSpread: prof.chromaSpread,
    });
    defs.appendChild(filterEl);
    FILTER_CACHE.set(key, { id, el: filterEl });
    return id;
  }

  function applyLiquidGlassBlur(rawVal) {
    const num = Number(rawVal);
    const cardBlur = Number.isFinite(num) ? Math.max(0, Math.min(28, num)) : DEFAULT_LG_BLUR;
    const pillBlur = cardBlur <= 1 ? 0 : Math.round(cardBlur * 0.35 * 10) / 10;
    const popBlur = Math.min(28, Math.max(cardBlur + 4, 5));
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--lg-blur-card", cardBlur + "px");
    rootStyle.setProperty("--lg-blur-pill", pillBlur + "px");
    rootStyle.setProperty("--lg-blur-popover", popBlur + "px");
    return cardBlur;
  }

  function classifySurface(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.id === "page-switcher" || el.id === "control-panel") return { target: el, tier: "pill" };
    if (el.id === "all-notes-panel") return { target: el, tier: "card" };
    if (el.classList.contains("al-weather") || el.classList.contains("al-next-alarm")) return { target: el, tier: "pill" };
    if (el.classList.contains("lsp-shell") && el.getAttribute("data-sp-theme") === "pill") return { target: el, tier: "pill" };
    if (el.classList.contains("popover") || el.classList.contains("global-settings-panel")) return { target: el, tier: "popover" };
    if (el.classList.contains("widget")) {
      const spTheme = el.getAttribute("data-sp-theme");
      if (spTheme === "pill") return { target: el, tier: "pill" };
      if (spTheme === "poster") return null;
      const bg = el.querySelector(":scope > .widget-bg-layer");
      return bg ? { target: bg, measureEl: el, tier: "card" } : { target: el, tier: "card" };
    }
    return null;
  }

  function applyExactFilterToSurface(el) {
    if (!el || !el.isConnected) return;
    if (document.documentElement.dataset.stylePack !== "apple-glass") return;
    if (el.classList && (el.classList.contains("is-resizing") || el.classList.contains("dragging"))) return;
    const info = classifySurface(el);
    if (!info) {
      if (el.style) el.style.removeProperty("--lg-filter");
      const bg = el.querySelector && el.querySelector(":scope > .widget-bg-layer");
      if (bg && bg.style) bg.style.removeProperty("--lg-filter");
      return;
    }
    if (el.classList && el.classList.contains("widget")) {
      const bg = el.querySelector(":scope > .widget-bg-layer");
      if (info.target === el && bg && bg.style) bg.style.removeProperty("--lg-filter");
      if (info.target === bg && el.style) el.style.removeProperty("--lg-filter");
    }
    const measure = info.measureEl || info.target;
    const w = measure.offsetWidth;
    const h = measure.offsetHeight;
    if (w < 24 || h < 20) return;

    const cs = getComputedStyle(measure);
    const parsedR = parseFloat(cs.borderTopLeftRadius) || (info.tier === "pill" ? 999 : 26);
    const r = Math.min(parsedR, w * 0.5, h * 0.5);
    const filterId = getOrCreateDynamicFilter(w, h, r, info.tier);
    info.target.style.setProperty("--lg-filter", "url(#" + filterId + ")");
  }

  const SURFACE_SELECTOR =
    "#page-switcher, #control-panel, #all-notes-panel, .widget, .popover, .global-settings-panel, .al-weather, .al-next-alarm, #lock-spotify-player .lsp-shell";

  const observedSet = new WeakSet();
  const pendingTimers = new WeakMap();
  let resizeObs = null;

  function scheduleSurfaceUpdate(el, immediate) {
    const prev = pendingTimers.get(el);
    if (prev) clearTimeout(prev);
    if (immediate) {
      pendingTimers.delete(el);
      applyExactFilterToSurface(el);
      return;
    }
    const tid = setTimeout(() => {
      pendingTimers.delete(el);
      applyExactFilterToSurface(el);
    }, 65);
    pendingTimers.set(el, tid);
  }

  function observeSurface(el) {
    if (!el || el.nodeType !== 1) return;
    if (!observedSet.has(el)) {
      observedSet.add(el);
      if (resizeObs) resizeObs.observe(el);
    }
    if (document.documentElement.dataset.stylePack === "apple-glass") {
      applyExactFilterToSurface(el);
    }
  }

  function unobserveSurfaceTree(node) {
    if (!node || node.nodeType !== 1) return;
    const cleanOne = (el) => {
      const tid = pendingTimers.get(el);
      if (tid) { clearTimeout(tid); pendingTimers.delete(el); }
      if (resizeObs && observedSet.has(el)) {
        try { resizeObs.unobserve(el); } catch (_) {}
        observedSet.delete(el);
      }
    };
    if (node.matches && node.matches(SURFACE_SELECTOR)) cleanOne(node);
    if (node.querySelectorAll) node.querySelectorAll(SURFACE_SELECTOR).forEach(cleanOne);
  }

  function syncAllGlassSurfaces() {
    if (typeof state !== "undefined" && state && state.liquidGlassBlur != null) {
      applyLiquidGlassBlur(state.liquidGlassBlur);
    } else {
      applyLiquidGlassBlur(DEFAULT_LG_BLUR);
    }
    if (document.documentElement.dataset.stylePack !== "apple-glass") return;
    ensureSvgContainer();
    document.querySelectorAll(SURFACE_SELECTOR).forEach((el) => observeSurface(el));
  }

  function wireObservers() {
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver((entries) => {
        if (document.documentElement.dataset.stylePack !== "apple-glass") return;
        for (const entry of entries) {
          if (entry.target && entry.target.isConnected) {
            scheduleSurfaceUpdate(entry.target, false);
          }
        }
      });
    }

    const domObs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList" && m.removedNodes && m.removedNodes.length) {
          for (const rn of m.removedNodes) unobserveSurfaceTree(rn);
        }
        if (document.documentElement.dataset.stylePack !== "apple-glass") continue;
        if (m.type === "attributes" && m.target && m.target.matches && m.target.matches(SURFACE_SELECTOR)) {
          if (m.attributeName === "class" && m.target.classList && (m.target.classList.contains("dragging") || m.target.classList.contains("is-resizing"))) continue;
          const isImmediate = m.attributeName === "data-sp-theme";
          scheduleSurfaceUpdate(m.target, isImmediate);
        } else if (m.type === "childList") {
          for (const node of m.addedNodes) {
            if (!node || node.nodeType !== 1) continue;
            if (node.matches && node.matches(SURFACE_SELECTOR)) observeSurface(node);
            if (node.querySelectorAll) {
              node.querySelectorAll(SURFACE_SELECTOR).forEach((sub) => observeSurface(sub));
            }
          }
        }
      }
    });
    domObs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-sp-theme", "class"],
    });

    const themeObs = new MutationObserver(() => {
      if (document.documentElement.dataset.stylePack === "apple-glass") {
        requestAnimationFrame(syncAllGlassSurfaces);
      }
    });
    themeObs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-style-pack"],
    });

    let winResizeTimer = 0;
    window.addEventListener("resize", () => {
      if (document.documentElement.dataset.stylePack !== "apple-glass") return;
      if (winResizeTimer) clearTimeout(winResizeTimer);
      winResizeTimer = setTimeout(() => {
        winResizeTimer = 0;
        syncAllGlassSurfaces();
      }, 60);
    }, { passive: true });
  }

  function wireLiquidGlassPointerPhysics() {
    const GLASS_SELECTOR = ".widget, #page-switcher, #control-panel, #all-notes-panel, .popover, .global-settings-panel";
    let rafId = 0;
    let lastEv = null;
    let lastEl = null;
    let lastRect = null;
    let lastRectAt = 0;
    let lastMx = -9999;
    let lastMy = -9999;

    const invalidateRect = () => { lastRect = null; lastRectAt = 0; };
    window.addEventListener("resize", invalidateRect, { passive: true });
    window.addEventListener("scroll", invalidateRect, { passive: true, capture: true });

    document.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      if (document.documentElement.dataset.stylePack !== "apple-glass") return;
      if (document.body.classList.contains("is-widget-dragging") || document.body.classList.contains("is-widget-resizing")) return;
      lastEv = e;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const ev = lastEv;
        if (lastEl && !lastEl.isConnected) { lastEl = null; lastRect = null; }
        if (!ev || !ev.target || !ev.target.closest) return;
        const el = ev.target.closest(GLASS_SELECTOR);
        if (lastEl !== el) {
          if (lastEl) lastEl.removeAttribute("data-lg-hover");
          lastEl = el;
          lastRect = null;
          lastRectAt = 0;
          lastMx = -9999;
          lastMy = -9999;
        }
        if (!el) return;
        const nowTs = performance.now();
        if (!lastRect || (nowTs - lastRectAt) > 300) {
          lastRect = el.getBoundingClientRect();
          lastRectAt = nowTs;
        }
        const r = lastRect;
        if (r.width < 1 || r.height < 1) return;
        const lx = ev.clientX - r.left;
        const ly = ev.clientY - r.top;
        if (Math.abs(lx - lastMx) < 1.5 && Math.abs(ly - lastMy) < 1.5) return;
        lastMx = lx;
        lastMy = ly;
        if (el.getAttribute("data-lg-hover") !== "1") el.setAttribute("data-lg-hover", "1");
        el.style.setProperty("--mx", lx.toFixed(1) + "px");
        el.style.setProperty("--my", ly.toFixed(1) + "px");
      });
    }, { passive: true });

    document.addEventListener("pointerleave", () => {
      if (lastEl) {
        lastEl.removeAttribute("data-lg-hover");
        lastEl = null;
      }
      lastRect = null;
      lastRectAt = 0;
    });
  }

  function bootLiquidGlass() {
    applyLiquidGlassBlur(typeof state !== "undefined" && state && state.liquidGlassBlur != null ? state.liquidGlassBlur : DEFAULT_LG_BLUR);
    wireObservers();
    wireLiquidGlassPointerPhysics();
    syncAllGlassSurfaces();
    setTimeout(syncAllGlassSurfaces, 180);
    setTimeout(syncAllGlassSurfaces, 650);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootLiquidGlass);
  } else {
    bootLiquidGlass();
  }

  window.NHLiquidGlass = {
    DEFAULT_BLUR: DEFAULT_LG_BLUR,
    generateMap: generateSnellMap,
    setBlur: applyLiquidGlassBlur,
    syncAll: syncAllGlassSurfaces,
    remount: () => {
      FILTER_CACHE.clear();
      if (svgRoot) svgRoot.remove();
      svgRoot = null;
      defsEl = null;
      ensureSvgContainer();
      syncAllGlassSurfaces();
    },
  };
})();
