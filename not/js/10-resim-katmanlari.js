"use strict";
/* 10-resim-katmanlari.js — Resim katmanları (PNG overlay)
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Resim katmanları (PNG overlay) ================= */
  function renderImageOverlays(el, w) {
    const container = el.querySelector(".widget-image-overlays");
    if (!container) return;
    container.innerHTML = "";
    (w.imageOverlays || []).forEach((ov) => {
      container.appendChild(buildImageOverlayEl(w, el, ov));
    });
  }

  // Not: sadece <img> döndürülüp aynalanıyor; .img-overlay kutusunun kendisi
  // eksen hizalı kalıyor ki tutamaçlar (resize/rotate/araç çubuğu) her zaman
  // öngörülebilir, tıklanabilir bir konumda dursun.
  function applyOverlayTransform(item, ov) {
    const img = item.querySelector("img");
    if (img) img.style.transform = "rotate(" + (ov.rot || 0) + "deg) scaleX(" + (ov.flipX ? -1 : 1) + ") scaleY(" + (ov.flipY ? -1 : 1) + ")";
  }

  function updateOverlayEdgeClasses(item, ov, widgetEl, w) {
    const container = widgetEl ? widgetEl.querySelector(".widget-image-overlays") : null;
    const maxW = (container && container.clientWidth) ? container.clientWidth : Math.max(60, (w && w.w) || 200);
    const maxH = (container && container.clientHeight) ? container.clientHeight : Math.max(40, ((w && w.h) || 150) - 36);
    item.classList.toggle("near-top", (ov.y || 0) < 30);
    item.classList.toggle("near-bottom", (ov.y || 0) + (ov.h || 0) > maxH - 20);
    item.classList.toggle("near-left", (ov.x || 0) < 12);
    item.classList.toggle("near-right", (ov.x || 0) + (ov.w || 0) > maxW - 16);
  }

  function isOverlayEditLocked(w) {
    if (!w) return true;
    if (w.locked) return true;
    if (w.type === "text" && typeof isNoteLocked === "function" && isNoteLocked(w)) return true;
    return false;
  }

  function selectImageOverlay(widgetEl, id) {
    deselectAllImageOverlays();
    const target = widgetEl.querySelector('.img-overlay[data-id="' + id + '"]');
    if (target) target.classList.add("selected");
  }

  function deselectAllImageOverlays(exceptWidgetEl) {
    document.querySelectorAll(".img-overlay.selected").forEach((x) => {
      if (exceptWidgetEl && exceptWidgetEl.contains(x)) return;
      x.classList.remove("selected");
    });
  }

  document.addEventListener("keydown", (e) => {
    const sel = document.querySelector(".img-overlay.selected");
    if (!sel) return;
    const ae = document.activeElement;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable)) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      deselectAllImageOverlays();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      const wEl = sel.closest(".widget[data-id]");
      const w = wEl && typeof getWidgetById === "function" ? getWidgetById(wEl.dataset.id) : null;
      if (w && !isOverlayEditLocked(w)) {
        e.preventDefault();
        e.stopPropagation();
        deleteImageOverlay(w, wEl, sel.dataset.id);
      }
    }
  });

  function buildImageOverlayEl(w, widgetEl, ov) {
    const item = document.createElement("div");
    item.className = "img-overlay";
    item.dataset.id = ov.id;
    item.style.left = ov.x + "px";
    item.style.top = ov.y + "px";
    item.style.width = ov.w + "px";
    item.style.height = ov.h + "px";
    item.style.zIndex = ov.z || 1;
    item.innerHTML =
      '<img src="' + ov.src + '" draggable="false">' +
      '<div class="img-overlay-toolbar">' +
        '<button class="iov-flipx" title="Yatay Aynala">⇋</button>' +
        '<button class="iov-flipy" title="Dikey Aynala">⇅</button>' +
        '<button class="iov-delete" title="Sil">' + ICON.close + '</button>' +
      "</div>" +
      '<div class="img-overlay-rotate" title="Döndür"></div>' +
      '<div class="img-overlay-resize" title="Boyutlandır (Shift: serbest oran)"></div>';
    applyOverlayTransform(item, ov);
    updateOverlayEdgeClasses(item, ov, widgetEl, w);

    item.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      bringToFront(w);
      if (isOverlayEditLocked(w)) return;
      selectImageOverlay(widgetEl, ov.id);
      if (e.target.closest(".img-overlay-resize") || e.target.closest(".img-overlay-rotate") || e.target.closest("button")) return;
      e.preventDefault();
      const startX = e.clientX, startY = e.clientY;
      const originX = ov.x, originY = ov.y;
      const container = widgetEl.querySelector(".widget-image-overlays");
      const maxW = (container && container.clientWidth) ? container.clientWidth : Math.max(60, w.w);
      const maxH = (container && container.clientHeight) ? container.clientHeight : Math.max(40, w.h - 36);
      let pushedUndo = false;
      item.setPointerCapture(e.pointerId);
      function onMove(ev) {
        if (!pushedUndo && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 2) {
          pushedUndo = true;
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        }
        const rawX = originX + (ev.clientX - startX);
        const rawY = originY + (ev.clientY - startY);
        const minX = ov.w > maxW ? -(ov.w - maxW) : 0;
        const maxX = Math.max(0, maxW - Math.min(ov.w, maxW));
        const minY = 0;
        const maxY = Math.max(0, maxH - Math.min(ov.h, maxH));
        ov.x = Math.round(Math.min(maxX, Math.max(minX, rawX)));
        ov.y = Math.round(Math.min(maxY, Math.max(minY, rawY)));
        item.style.left = ov.x + "px";
        item.style.top = ov.y + "px";
        updateOverlayEdgeClasses(item, ov, widgetEl, w);
      }
      function onUp() {
        item.removeEventListener("pointermove", onMove);
        item.removeEventListener("pointerup", onUp);
        item.removeEventListener("pointercancel", onUp);
        if (pushedUndo) scheduleSave();
      }
      item.addEventListener("pointermove", onMove);
      item.addEventListener("pointerup", onUp);
      item.addEventListener("pointercancel", onUp);
    });

    item.querySelector(".img-overlay-resize").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isOverlayEditLocked(w)) return;
      const handle = e.currentTarget;
      const startX = e.clientX, startY = e.clientY;
      const originW = ov.w, originH = ov.h;
      const ratio = (originW > 0 && originH > 0) ? originW / originH : 1;
      let pushedUndo = false;
      handle.setPointerCapture(e.pointerId);
      function onMove(ev) {
        if (!pushedUndo && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 2) {
          pushedUndo = true;
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        }
        const rawW = Math.max(20, originW + (ev.clientX - startX));
        const rawH = Math.max(20, originH + (ev.clientY - startY));
        if (ev.shiftKey) {
          ov.w = Math.round(rawW);
          ov.h = Math.round(rawH);
        } else {
          // Varsayılan: en-boy oranını koru (Shift ile serbest)
          const dw = Math.abs(ev.clientX - startX);
          const dh = Math.abs(ev.clientY - startY);
          if (dw >= dh) {
            ov.w = Math.round(rawW);
            ov.h = Math.max(20, Math.round(ov.w / ratio));
          } else {
            ov.h = Math.round(rawH);
            ov.w = Math.max(20, Math.round(ov.h * ratio));
          }
        }
        item.style.width = ov.w + "px";
        item.style.height = ov.h + "px";
        updateOverlayEdgeClasses(item, ov, widgetEl, w);
      }
      function onUp() {
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onUp);
        if (pushedUndo) scheduleSave();
      }
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
    });

    item.querySelector(".img-overlay-rotate").addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isOverlayEditLocked(w)) return;
      const handle = e.currentTarget;
      let pushedUndo = false;
      handle.setPointerCapture(e.pointerId);
      function onMove(ev) {
        if (!pushedUndo) {
          pushedUndo = true;
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        }
        const rect = item.getBoundingClientRect();
        const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
        const angle = Math.atan2(ev.clientY - cy, ev.clientX - cx) * (180 / Math.PI) + 90;
        ov.rot = Math.round(angle);
        applyOverlayTransform(item, ov);
      }
      function onUp() {
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onUp);
        if (pushedUndo) scheduleSave();
      }
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
    });

    item.querySelector(".iov-flipx").addEventListener("click", (e) => {
      e.stopPropagation();
      if (isOverlayEditLocked(w)) return;
      if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      ov.flipX = !ov.flipX;
      applyOverlayTransform(item, ov);
      scheduleSave();
    });
    item.querySelector(".iov-flipy").addEventListener("click", (e) => {
      e.stopPropagation();
      if (isOverlayEditLocked(w)) return;
      if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      ov.flipY = !ov.flipY;
      applyOverlayTransform(item, ov);
      scheduleSave();
    });
    item.querySelector(".iov-delete").addEventListener("click", (e) => {
      e.stopPropagation();
      if (isOverlayEditLocked(w)) return;
      deleteImageOverlay(w, widgetEl, ov.id);
    });

    return item;
  }

  function addImageOverlayToWidget(w, el, file, dropLocalPos) {
    if (isOverlayEditLocked(w)) {
      if (typeof showToast === "function") showToast("Kart kilitli");
      return Promise.resolve(null);
    }
    return fileToDataURL(file).then((dataUrl) => {
      return new Promise((resolve) => {
        const contentW = Math.max(60, w.w);
        const contentH = Math.max(40, w.h - 36);
        const maxSize = Math.max(44, Math.min(160, Math.min(contentW, contentH) * 0.65));

        const probe = new Image();
        probe.onload = () => {
          const natW = probe.naturalWidth || maxSize;
          const natH = probe.naturalHeight || maxSize;
          const scale = Math.min(maxSize / natW, maxSize / natH, 1);
          const ovW = Math.max(32, Math.round(natW * scale));
          const ovH = Math.max(32, Math.round(natH * scale));
          const x = dropLocalPos
            ? Math.max(0, Math.min(contentW - ovW, Math.round(dropLocalPos.x - ovW / 2)))
            : Math.max(0, Math.round((contentW - ovW) / 2));
          const y = dropLocalPos
            ? Math.max(0, Math.min(contentH - ovH, Math.round(dropLocalPos.y - ovH / 2)))
            : Math.max(0, Math.round((contentH - ovH) / 2));

          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          const ov = {
            id: uid("ov"),
            src: dataUrl,
            x: x,
            y: y,
            w: ovW,
            h: ovH,
            rot: 0,
            flipX: false,
            flipY: false,
            z: (w.imageOverlays || []).length + 1,
          };
          if (!w.imageOverlays) w.imageOverlays = [];
          w.imageOverlays.push(ov);
          renderImageOverlays(el, w);
          scheduleSave();
          resolve(ov);
        };
        probe.onerror = () => {
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          const ov = {
            id: uid("ov"),
            src: dataUrl,
            x: Math.max(0, Math.round((contentW - maxSize) / 2)),
            y: Math.max(0, Math.round((contentH - maxSize) / 2)),
            w: maxSize,
            h: maxSize,
            rot: 0,
            flipX: false,
            flipY: false,
            z: (w.imageOverlays || []).length + 1,
          };
          if (!w.imageOverlays) w.imageOverlays = [];
          w.imageOverlays.push(ov);
          renderImageOverlays(el, w);
          scheduleSave();
          resolve(ov);
        };
        probe.src = dataUrl;
      });
    });
  }

  function syncImageOverlaysOnResize(w, el, prevW, prevH) {
    if (!w || !Array.isArray(w.imageOverlays) || !w.imageOverlays.length) return;
    const newContentW = Math.max(40, w.w);
    const newContentH = Math.max(40, w.h - 36);

    w.imageOverlays.forEach((ov) => {
      // Widget yeniden boyutlandırıldığında görsel boyutunu kalıcı olarak küçültmeden sadece sınır içinde tut
      ov.x = Math.max(0, Math.min(Math.max(0, newContentW - Math.min(ov.w, newContentW)), ov.x));
      ov.y = Math.max(0, Math.min(Math.max(0, newContentH - Math.min(ov.h, newContentH)), ov.y));
      const itemEl = el ? el.querySelector('.img-overlay[data-id="' + ov.id + '"]') : null;
      if (itemEl) {
        itemEl.style.left = ov.x + "px";
        itemEl.style.top = ov.y + "px";
        updateOverlayEdgeClasses(itemEl, ov, el, w);
      }
    });
  }

  function deleteImageOverlay(w, el, id) {
    if (isOverlayEditLocked(w)) return;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    w.imageOverlays = (w.imageOverlays || []).filter((o) => o.id !== id);
    renderImageOverlays(el, w);
    scheduleSave();
  }

  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".img-overlay")) deselectAllImageOverlays();
  });
