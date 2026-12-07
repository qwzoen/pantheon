"use strict";
/* 11-undo-davranis.js — Undo, widget davranışları, kopyala/yapıştır
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Undo / Redo sistemi ================= */
  let undoStack = [];
  let redoStack = [];
  let lastGlobalUndoStamp = 0;
  const UNDO_LIMIT = 25;

  function stripRuntimeWidgetProps(w) {
    if (!w || typeof w !== "object") return w;
    const clean = {};
    Object.keys(w).forEach((k) => {
      if (k.startsWith("_")) return;
      clean[k] = w[k];
    });
    return clean;
  }

  function makeUndoSnapshotString() {
    return JSON.stringify({
      widgets: (state.widgets || []).map(stripRuntimeWidgetProps),
      strokes: state.strokes || [],
      trash: (state.trash || []).map(stripRuntimeWidgetProps),
      connections: state.connections || [],
    });
  }

  function pushUndoSnapshot() {
    try {
      undoStack.push(makeUndoSnapshotString());
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
      redoStack = [];
      lastGlobalUndoStamp = Date.now();
    } catch (e) { /* yoksay */ }
  }
  function applyUndoRedoSnap(snap) {
    state.widgets = snap.widgets || [];
    state.strokes = snap.strokes || [];
    state.trash = snap.trash || [];
    state.connections = snap.connections || [];
    if (typeof closeAnyPopover === "function") closeAnyPopover();
    if (typeof closeExtraPanel === "function") closeExtraPanel();
    if (typeof clearMultiBlockSelection === "function") clearMultiBlockSelection();
    if (typeof selectedStrokeIds !== "undefined" && selectedStrokeIds && typeof selectedStrokeIds.clear === "function") {
      selectedStrokeIds.clear();
    }
    if (typeof closeNoteFindBar === "function") closeNoteFindBar(false);
    if (typeof hideFloatingFormatBar === "function") hideFloatingFormatBar();
    document.body.classList.remove("has-focus-widget");
    renderAll();
    redrawStrokes();
    renderAllNotesList();
    if (typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    if (typeof currentActivePage !== "undefined" && currentActivePage === "calendar") {
      if (typeof renderFullCalendar === "function") renderFullCalendar();
      if (typeof renderCfpTodayNotes === "function") renderCfpTodayNotes();
    }
    if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
    scheduleSave();
  }
  function undo() {
    if (undoStack.length === 0) return;
    try {
      redoStack.push(makeUndoSnapshotString());
      if (redoStack.length > UNDO_LIMIT) redoStack.shift();
      const snap = JSON.parse(undoStack.pop());
      applyUndoRedoSnap(snap);
      showToast("Geri alındı");
    } catch (e) { /* yoksay */ }
  }
  function redo() {
    if (redoStack.length === 0) return;
    try {
      undoStack.push(makeUndoSnapshotString());
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
      const snap = JSON.parse(redoStack.pop());
      applyUndoRedoSnap(snap);
      showToast("Yinelendi");
    } catch (e) { /* yoksay */ }
  }
  function isEditableTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!el.isContentEditable;
  }
  let hoveredAnpWidgetId = null;
  let hoveredCanvasWidgetId = null;

  function getHoveredTargetWidgetId() {
    const anpHoverEl = document.querySelector("#all-notes-panel .anp-item:hover");
    if (anpHoverEl && anpHoverEl.dataset.id) return anpHoverEl.dataset.id;
    if (hoveredAnpWidgetId) return hoveredAnpWidgetId;
    const canvasHoverEl = document.querySelector("#canvas-inner .widget:hover");
    if (canvasHoverEl && canvasHoverEl.dataset.id) return canvasHoverEl.dataset.id;
    if (hoveredCanvasWidgetId) return hoveredCanvasWidgetId;
    return null;
  }

  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    if (document.body.classList.contains("invisible-mode")) return;

    if (e.key === "Escape") {
      if (typeof hideFloatingFormatBar === "function") hideFloatingFormatBar();
      if (document.querySelector(".note-find-bar") && typeof closeNoteFindBar === "function") {
        closeNoteFindBar(true);
        return;
      }
      const openSelectMenus = document.querySelectorAll(".nh-select-menu");
      if (openSelectMenus.length) {
        openSelectMenus.forEach((m) => { if (typeof m._cleanup === "function") m._cleanup(); else m.remove(); });
        document.querySelectorAll(".nh-select.open").forEach((w) => w.classList.remove("open"));
        return;
      }
      if (document.querySelector(".popover")) {
        closeAnyPopover();
        return;
      }
      const cfpExtra = document.getElementById("cfp-extra-panel");
      if (cfpExtra && cfpExtra.classList.contains("open")) {
        if (typeof closeExtraPanel === "function") closeExtraPanel();
        else cfpExtra.classList.remove("open");
        const extraTa = document.getElementById("cfp-extra-textarea");
        if (extraTa && document.activeElement === extraTa) extraTa.blur();
        return;
      }
      if (typeof pendingLinkSource !== "undefined" && pendingLinkSource && typeof clearPendingLinkMode === "function") {
        clearPendingLinkMode();
        showToast("İp bağlama iptal edildi");
        return;
      }
      if (typeof detectiveMode !== "undefined" && detectiveMode && typeof setDetectiveMode === "function") {
        setDetectiveMode(false);
        return;
      }
      if (state && state.drawingMode && typeof setDrawingMode === "function") {
        setDrawingMode(false);
        const drawBtn = document.getElementById("cp-draw");
        if (drawBtn) drawBtn.classList.remove("active");
        scheduleSave();
        return;
      }
      const focusedWidgetEl = document.querySelector(".widget.focus-mode");
      if (focusedWidgetEl) {
        if (typeof exitFocusMode === "function") {
          exitFocusMode(focusedWidgetEl);
        } else {
          focusedWidgetEl.classList.remove("focus-mode");
          document.body.classList.remove("has-focus-widget");
        }
        return;
      }
      return;
    }

    // Takvim sayfası açıkken genel Ctrl+Z / Ctrl+Y çalışsın, diğer tuval kısayolları engellensin
    if (document.body.classList.contains("page-calendar-active")) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !isEditableTarget(e.target)) {
        const ck = e.key.toLowerCase();
        if (ck === "z" || ck === "y") {
          e.preventDefault();
          if (ck === "y" || (ck === "z" && e.shiftKey)) redo();
          else undo();
        }
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "f" && typeof openNoteFindBar === "function") {
        let targetEl = e.target && e.target.closest ? e.target.closest(".widget[data-id]") : null;
        if (!targetEl) targetEl = document.querySelector(".widget.focus-mode[data-id]");
        if (!targetEl) {
          const candId = getHoveredTargetWidgetId() || activeWidgetId;
          if (candId) targetEl = getWidgetEl(candId);
        }
        const targetW = targetEl ? getWidgetById(targetEl.dataset.id) : null;
        if (targetEl && targetW && targetW.type === "text" && !(typeof isNoteLocked === "function" && isNoteLocked(targetW))) {
          e.preventDefault();
          openNoteFindBar(targetEl);
          return;
        }
      }
      if (k === "z" || k === "y") {
        const insideWidgetEl = e.target && e.target.closest ? e.target.closest(".widget") : null;
        const insideRootEl = insideWidgetEl ? insideWidgetEl.querySelector(".block-editor-root") : null;
        const insideW = insideWidgetEl ? getWidgetById(insideWidgetEl.dataset.id) : null;

        if (insideW && insideW.type === "text" && insideRootEl && insideRootEl.contains(e.target)) {
          e.preventDefault();
          if (k === "y" || (k === "z" && e.shiftKey)) {
            if (typeof redoNoteBlocks === "function") redoNoteBlocks(insideW, insideRootEl);
          } else {
            if (typeof undoNoteBlocks === "function") undoNoteBlocks(insideW, insideRootEl);
          }
          return;
        }

        // Eğer odak not dışındaysa: çizim modunda veya son yapılan işlem genel tuval işlemiyse (ör. not içine gömme) genel undo çalışsın
        if (!isEditableTarget(e.target)) {
          const activeWs = (state && state.activeWorkspaceId) || "home";
          const candId = getHoveredTargetWidgetId() || activeWidgetId;
          const candW = candId ? getWidgetById(candId) : null;
          const candInActiveWs = !!(candW && (candW.workspaceId || "home") === activeWs);
          const candUnlocked = !(candW && typeof isNoteLocked === "function" && isNoteLocked(candW));
          const preferNoteUndo = !(state && state.drawingMode) && candInActiveWs && candUnlocked && candW.type === "text" &&
            ((candW._lastBlockHistoryStamp || 0) >= lastGlobalUndoStamp);
          if (preferNoteUndo) {
            const candEl = getWidgetEl(candW.id);
            const candRoot = candEl ? candEl.querySelector(".block-editor-root") : null;
            if (candRoot) {
              if (k === "y" || (k === "z" && e.shiftKey)) {
                if (candW._blockRedoStack && candW._blockRedoStack.length > 0 && typeof redoNoteBlocks === "function") {
                  e.preventDefault();
                  redoNoteBlocks(candW, candRoot);
                  return;
                }
              } else if (candW._blockUndoStack && candW._blockUndoStack.length > 0 && typeof undoNoteBlocks === "function") {
                e.preventDefault();
                undoNoteBlocks(candW, candRoot);
                return;
              }
            }
          }
          e.preventDefault();
          if (k === "y" || (k === "z" && e.shiftKey)) redo();
          else undo();
          return;
        }
      }
    }

    // Herhangi bir metin alanında yazarken tuval kısayollarını (Delete/Backspace/Oklar/Ctrl+C) tetikleme
    if (isEditableTarget(e.target)) return;

    const activeWsNow = (state && state.activeWorkspaceId) || "home";
    const rawTargetId = getHoveredTargetWidgetId() || activeWidgetId;
    const rawTargetW = rawTargetId ? getWidgetById(rawTargetId) : null;
    const targetWidgetId = (rawTargetW && (rawTargetW.workspaceId || "home") === activeWsNow) ? rawTargetId : null;

    if (e.ctrlKey || e.metaKey) {
      const key = e.key.toLowerCase();
      if (key === "c") {
        if (!targetWidgetId) return;
        activeWidgetId = targetWidgetId;
        e.preventDefault();
        copyActiveWidget();
      } else if (key === "d") {
        if (!targetWidgetId) return;
        e.preventDefault();
        const w = getWidgetById(targetWidgetId);
        if (w) duplicateWidget(w);
      }
      return;
    }

    if (state && state.drawingMode) return;

    if (e.key === "Delete" || e.key === "Backspace") {
      if (!targetWidgetId) return;
      const w = getWidgetById(targetWidgetId);
      if (!w || w.locked || (typeof isNoteLocked === "function" && isNoteLocked(w))) {
        if (w && (w.locked || (typeof isNoteLocked === "function" && isNoteLocked(w)))) {
          showToast("Kilitli widget klavyeden silinemez");
        }
        return;
      }
      e.preventDefault();
      hoveredAnpWidgetId = null;
      hoveredCanvasWidgetId = null;
      if (activeWidgetId === w.id) activeWidgetId = null;
      deleteWidget(w.id);
      return;
    }

    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (!activeWidgetId) return;
      const w = getWidgetById(activeWidgetId);
      if (!w || w.locked || (w.workspaceId || "home") !== activeWsNow) return;
      const el = getWidgetEl(w.id);
      if (!el || el.classList.contains("focus-mode")) return;
      e.preventDefault();
      const now = Date.now();
      if (!w._lastNudgeUndoAt || now - w._lastNudgeUndoAt > 800) {
        pushUndoSnapshot();
      }
      w._lastNudgeUndoAt = now;
      const step = e.shiftKey ? 10 : 1;
      let nextX = w.x, nextY = w.y;
      if (e.key === "ArrowLeft") nextX -= step;
      else if (e.key === "ArrowRight") nextX += step;
      else if (e.key === "ArrowUp") nextY -= step;
      else nextY += step;
      const rect = canvasEl.getBoundingClientRect();
      const wH = typeof getEffectiveWidgetH === "function" ? getEffectiveWidgetH(w) : w.h;
      const minX = -camera.x - WIDGET_DRAG_MARGIN;
      const minY = -camera.y;
      const maxX = -camera.x + rect.width + WIDGET_DRAG_MARGIN - w.w;
      const maxY = -camera.y + rect.height + WIDGET_DRAG_MARGIN - wH;
      w.x = Math.min(maxX, Math.max(minX, nextX));
      w.y = Math.min(maxY, Math.max(minY, nextY));
      el.style.left = w.x + "px";
      el.style.top = w.y + "px";
      redrawStrokes();
      if (typeof renderConnections === "function") renderConnections();
      scheduleSave();
    }
  });

  /* ================= Widget davranışları ================= */
  let activeWidgetId = null;
  function bringToFront(w) {
    w.z = ++state.nextZ;
    const el = getWidgetEl(w.id);
    if (el) el.style.zIndex = w.z;
    activeWidgetId = w.id;
    updateAnpActiveHighlight();
    scheduleSave();
  }
  function updateAnpActiveHighlight() {
    const listEl = document.querySelector("#all-notes-panel .anp-list");
    if (!listEl) return;
    listEl.querySelectorAll(".anp-item").forEach((item) => {
      item.classList.toggle("active", item.dataset.id === activeWidgetId);
    });
  }

  function regenerateClonedWidgetIds(clone) {
    if (!clone) return clone;
    clone.hidden = false;
    const regenBlocks = (arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((b) => {
        if (!b || typeof b !== "object") return;
        b.id = uid("b");
        if (Array.isArray(b.children)) regenBlocks(b.children);
        if (Array.isArray(b.columns)) b.columns.forEach((col) => regenBlocks(col));
      });
    };
    if (Array.isArray(clone.blocks)) regenBlocks(clone.blocks);
    if (Array.isArray(clone.clockAlarms)) {
      clone.clockAlarms = clone.clockAlarms.map((a) => Object.assign({}, a, { id: uid("alm"), enabled: false, lastFiredKey: null }));
    }
    if (Array.isArray(clone.noteReminders)) {
      clone.noteReminders = clone.noteReminders.map((r) => Object.assign({}, r, { id: uid("rem"), enabled: false, fired: false }));
    }
    if (Array.isArray(clone.imageOverlays)) {
      clone.imageOverlays = clone.imageOverlays.map((ov) => Object.assign({}, ov, { id: uid("ov") }));
    }
    return clone;
  }

  function deleteWidget(id) {
    pushUndoSnapshot();
    let removedTitle = "Widget";
    let removedType = "";
    const idx = state.widgets.findIndex((w) => w.id === id);
    if (idx > -1) {
      const removed = state.widgets.splice(idx, 1)[0];
      removedTitle = removed.title || "Widget";
      removedType = removed.type || "";
      if (!state.trash) state.trash = [];
      removed.deletedAt = Date.now();
      state.trash.push(removed);
      if (state.trash.length > 50) state.trash.shift();
    }
    const el = getWidgetEl(id);
    if (el) {
      if (typeof activeNoteFind !== "undefined" && activeNoteFind && activeNoteFind.widgetEl === el && typeof closeNoteFindBar === "function") {
        closeNoteFindBar(false);
      }
      if (el.classList.contains("focus-mode")) document.body.classList.remove("has-focus-widget");
      if (el._ro) el._ro.disconnect();
      el.classList.add("widget-dissolve");
      setTimeout(() => el.remove(), 140);
    }
    const tip = document.getElementById("custom-tooltip");
    if (tip) tip.classList.remove("visible");
    if (typeof hideTooltip === "function") hideTooltip();
    // Bu widget'ı referans gösteren ana notları güncelle (silinmiş not rozeti anında görünsün)
    (state.widgets || []).forEach((host) => {
      if (host.type === "text" && host.blocks) {
        const hostEl = getWidgetEl(host.id);
        const rootEl = hostEl && hostEl.querySelector(".block-editor-root");
        if (rootEl && JSON.stringify(host.blocks).includes(id)) {
          rerenderBlockEditor(host, rootEl);
        }
      }
    });
    scheduleSave();
    renderAllNotesList();
    if (typeof redrawStrokes === "function") redrawStrokes();
    if (typeof renderConnections === "function") renderConnections();
    if ((removedType === "habit" || removedType === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    if (typeof updateCanvasEmptyHint === "function") {
      const activeWs = (state && state.activeWorkspaceId) || "home";
      const hasVisible = state.widgets.some((x) => !x.hidden && (x.workspaceId || "home") === activeWs);
      updateCanvasEmptyHint(!hasVisible);
    }
    showToast("\"" + removedTitle + "\" çöp kutusuna taşındı (Geri al: Ctrl+Z)");
  }

  function restoreFromTrash(id) {
    if (!state.trash) return;
    const idx = state.trash.findIndex((w) => w.id === id);
    if (idx === -1) return;
    const restored = state.trash.splice(idx, 1)[0];
    delete restored.deletedAt;
    restored.hidden = false;
    restored.workspaceId = state.activeWorkspaceId || "home";
    restored.z = ++state.nextZ;
    state.widgets.push(restored);
    const restoredEl = buildWidgetEl(restored);
    restoredEl.classList.add("widget-boot");
    canvasInner.appendChild(restoredEl);
    scheduleSave();
    renderAllNotesList();
    if (typeof redrawStrokes === "function") redrawStrokes();
    if (typeof renderConnections === "function") renderConnections();
    if ((restored.type === "habit" || restored.type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    if (typeof updateCanvasEmptyHint === "function") {
      const activeWs = (state && state.activeWorkspaceId) || "home";
      const hasVisible = state.widgets.some((x) => !x.hidden && (x.workspaceId || "home") === activeWs);
      updateCanvasEmptyHint(!hasVisible);
    }
  }

  function purgeFromTrash(id) {
    if (!state.trash) return;
    state.trash = state.trash.filter((w) => w.id !== id);
    if (Array.isArray(state.connections)) {
      state.connections = state.connections.filter((c) => c.fromId !== id && c.toId !== id);
    }
    if (Array.isArray(state.strokes)) {
      state.strokes = state.strokes.filter((s) => s.widgetId !== id);
    }
    scheduleSave();
  }

  // Not widget'ları "kapat" tuşuyla silinmez, sadece ekrandan kaldırılır —
  // verisi kalır ve Tüm Notlar panelinden geri getirilebilir.
  function hideWidget(id) {
    const w = getWidgetById(id);
    if (!w) return;
    closeAnyPopover();
    pushUndoSnapshot();
    w.hidden = true;
    w.groupId = null;
    w.magnet = false;
    const el = getWidgetEl(id);
    if (el) {
      if (typeof activeNoteFind !== "undefined" && activeNoteFind && activeNoteFind.widgetEl === el && typeof closeNoteFindBar === "function") {
        closeNoteFindBar(false);
      }
      if (el.classList.contains("focus-mode")) document.body.classList.remove("has-focus-widget");
      if (el._ro) el._ro.disconnect();
      el.classList.add("widget-dissolve");
      setTimeout(() => el.remove(), 140);
    }
    const tip = document.getElementById("custom-tooltip");
    if (tip) tip.classList.remove("visible");
    if (typeof hideTooltip === "function") hideTooltip();
    scheduleSave();
    renderAllNotesList();
    if (typeof redrawStrokes === "function") redrawStrokes();
    if (typeof renderConnections === "function") renderConnections();
    if ((w.type === "habit" || w.type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    if (typeof updateCanvasEmptyHint === "function") {
      const activeWs = (state && state.activeWorkspaceId) || "home";
      const hasVisible = state.widgets.some((x) => !x.hidden && (x.workspaceId || "home") === activeWs);
      updateCanvasEmptyHint(!hasVisible);
    }
  }

  function duplicateWidget(w) {
    pushUndoSnapshot();
    const base = JSON.parse(JSON.stringify(stripRuntimeWidgetProps(w)));
    const clone = regenerateClonedWidgetIds(Object.assign(base, {
      id: uid("w"),
      x: w.x + 24,
      y: w.y + 24,
      groupId: null,
      workspaceId: state.activeWorkspaceId || w.workspaceId || "home",
      z: ++state.nextZ,
    }));
    state.widgets.push(clone);
    const cloneEl = buildWidgetEl(clone);
    cloneEl.classList.add("widget-boot");
    canvasInner.appendChild(cloneEl);
    scheduleSave();
    renderAllNotesList();
    if ((clone.type === "habit" || clone.type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    return clone;
  }

  /* ================= Kopyala / Yapıştır (Widget + Panodan Ekran Görüntüsü/Resim Yapıştırma) ================= */
  window.addEventListener("paste", (e) => {
    if (e.defaultPrevented) return;
    if (document.body.classList.contains("invisible-mode") || document.body.classList.contains("page-calendar-active")) return;
    const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
    const imgItem = items.find((it) => it.kind === "file" && it.type && it.type.startsWith("image/"));
    if (!imgItem) {
      if (!isEditableTarget(e.target) && widgetClipboard) {
        e.preventDefault();
        pasteWidgetFromClipboard();
      }
      return;
    }
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    const hoverId = getHoveredTargetWidgetId();
    const hoverW = hoverId ? getWidgetById(hoverId) : null;
    const hoverEl = hoverId ? getWidgetEl(hoverId) : null;
    const hoverLocked = !!(hoverW && (hoverW.locked || (typeof isNoteLocked === "function" && isNoteLocked(hoverW))));
    if (hoverW && hoverW.type === "image" && hoverEl && !hoverLocked) {
      fileToDataURL(file).then((dataUrl) => {
        pushUndoSnapshot();
        hoverW.imageSrc = dataUrl;
        const imgEl = hoverEl.querySelector(".image-card-img");
        const emptyEl = hoverEl.querySelector(".image-card-empty");
        const chBtn = hoverEl.querySelector(".image-card-change-btn");
        const rmBtn = hoverEl.querySelector(".image-card-remove-btn");
        if (imgEl) { imgEl.src = dataUrl; imgEl.style.display = "block"; }
        if (emptyEl) emptyEl.style.display = "none";
        if (chBtn) chBtn.style.display = "flex";
        if (rmBtn) rmBtn.style.display = "flex";
        if (typeof fitImageCardToNaturalSize === "function") fitImageCardToNaturalSize(hoverW, hoverEl, dataUrl);
        scheduleSave();
      });
    } else if (hoverW && hoverEl && !hoverLocked && hoverW.type !== "spotify" && !isEditableTarget(e.target) && typeof addImageOverlayToWidget === "function") {
      addImageOverlayToWidget(hoverW, hoverEl, file).then(() => {
        showToast("Panodaki görsel widget'a yapıştırıldı");
      });
    } else if (typeof createImageCardWidget === "function") {
      fileToDataURL(file).then((dataUrl) => {
        createImageCardWidget(dataUrl, "Ekran Görüntüsü");
      });
    }
  });

  let widgetClipboard = null;
  function copyActiveWidget() {
    const w = activeWidgetId && getWidgetById(activeWidgetId);
    if (!w) return;
    try {
      widgetClipboard = JSON.parse(JSON.stringify(stripRuntimeWidgetProps(w)));
      showToast("Widget kopyalandı");
    } catch (e) { /* yoksay */ }
  }
  function pasteWidgetFromClipboard() {
    if (!widgetClipboard) return;
    pushUndoSnapshot();
    const base = JSON.parse(JSON.stringify(widgetClipboard));
    const clone = regenerateClonedWidgetIds(Object.assign(base, {
      id: uid("w"),
      x: widgetClipboard.x + 24,
      y: widgetClipboard.y + 24,
      groupId: null,
      workspaceId: state.activeWorkspaceId || "home",
      z: ++state.nextZ,
    }));
    widgetClipboard.x = clone.x;
    widgetClipboard.y = clone.y;
    state.widgets.push(clone);
    const cloneEl = buildWidgetEl(clone);
    cloneEl.classList.add("widget-boot");
    canvasInner.appendChild(cloneEl);
    scheduleSave();
    renderAllNotesList();
    if ((clone.type === "habit" || clone.type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    bringToFront(clone);
  }

  function mergeGroups(oldGid, newGid) {
    if (!oldGid || oldGid === newGid) return;
    state.widgets.forEach((x) => {
      if (x.groupId === oldGid) x.groupId = newGid;
    });
  }

  // Bir widget başka bir NOT widget'ının üzerine bırakılırsa, o notun içine
  // bırakılan tam satıra kalın bir referans olarak gömülür ve kendisi canvas'tan kalkar.
  let activeNestIndicator = null;
  let activeNestTargetEl = null;

  function findNestBlockSlot(targetEl, clientX, clientY) {
    const rootEl = targetEl ? targetEl.querySelector(".block-editor-root") : null;
    if (!rootEl) return { blockId: null, zone: "after", anchorEl: null };
    const items = Array.from(rootEl.querySelectorAll(".block-item[data-id]"));
    if (!items.length || typeof clientY !== "number") {
      return { blockId: null, zone: "after", anchorEl: null };
    }

    // Önce imlecin doğrudan içinde bulunduğu en derin (en küçük) bloğu ara
    let hitItem = null;
    let hitArea = Infinity;
    for (const item of items) {
      const r = item.getBoundingClientRect();
      if (r.height <= 0 || r.width <= 0) continue;
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        const area = r.width * r.height;
        if (area < hitArea) {
          hitArea = area;
          hitItem = item;
        }
      }
    }

    if (hitItem) {
      const r = hitItem.getBoundingClientRect();
      const zone = clientY < r.top + r.height / 2 ? "before" : "after";
      return { blockId: hitItem.dataset.id, zone, anchorEl: hitItem };
    }

    // İmleç bloklar arasındaki boşlukta, en üstte veya en altta ise dikey olarak en yakın bloğu seç
    let closest = null;
    let minDist = Infinity;
    for (const item of items) {
      const r = item.getBoundingClientRect();
      if (r.height <= 0) continue;
      const midY = r.top + r.height / 2;
      const dist = Math.abs(clientY - midY);
      if (dist < minDist) {
        minDist = dist;
        closest = item;
      }
    }
    if (!closest) return { blockId: null, zone: "after", anchorEl: null };
    const cr = closest.getBoundingClientRect();
    const zone = clientY < cr.top + cr.height / 2 ? "before" : "after";
    return { blockId: closest.dataset.id, zone, anchorEl: closest };
  }

  function findNestDropTarget(dragged, clientX, clientY) {
    const dragH = typeof getEffectiveWidgetH === "function" ? getEffectiveWidgetH(dragged) : dragged.h;
    let px = dragged.x + dragged.w / 2;
    let py = dragged.y + dragH / 2;
    if (typeof clientX === "number" && typeof clientY === "number" && typeof canvasEl !== "undefined" && canvasEl) {
      const cRect = canvasEl.getBoundingClientRect();
      px = clientX - cRect.left - camera.x;
      py = clientY - cRect.top - camera.y;
    }
    const dragWs = dragged.workspaceId || "home";
    let bestTarget = null;
    let bestZ = -Infinity;
    for (const other of state.widgets) {
      if (other.id === dragged.id || other.hidden || other.collapsed) continue;
      if ((other.workspaceId || "home") !== dragWs) continue;
      if (other.type !== "text") continue;
      if (typeof isNoteLocked === "function" && isNoteLocked(other)) continue;
      if (px >= other.x && px <= other.x + other.w && py >= other.y && py <= other.y + other.h) {
        const z = other.z || 0;
        if (z >= bestZ) {
          bestZ = z;
          bestTarget = other;
        }
      }
    }
    if (!bestTarget) return null;
    const targetEl = getWidgetEl(bestTarget.id);
    const slot = findNestBlockSlot(targetEl, clientX, clientY);
    return { target: bestTarget, targetEl, blockId: slot.blockId, zone: slot.zone, anchorEl: slot.anchorEl };
  }

  function checkNestDrop(dragged, clientX, clientY) {
    const res = findNestDropTarget(dragged, clientX, clientY);
    return res ? res.target : null;
  }

  function clearNestDropPreview(dragEl) {
    if (activeNestIndicator && activeNestIndicator.parentNode) {
      activeNestIndicator.remove();
    }
    activeNestIndicator = null;
    if (activeNestTargetEl) {
      activeNestTargetEl.classList.remove("nest-drop-target");
      activeNestTargetEl = null;
    }
    if (dragEl) dragEl.classList.remove("nest-hovering");
  }

  function updateNestDropPreview(dragged, dragEl, clientX, clientY) {
    const info = findNestDropTarget(dragged, clientX, clientY);
    if (!info || !info.targetEl) {
      clearNestDropPreview(dragEl);
      return null;
    }

    if (activeNestTargetEl && activeNestTargetEl !== info.targetEl) {
      activeNestTargetEl.classList.remove("nest-drop-target");
    }
    activeNestTargetEl = info.targetEl;
    activeNestTargetEl.classList.add("nest-drop-target");
    if (dragEl) dragEl.classList.add("nest-hovering");

    const rootEl = info.targetEl.querySelector(".block-editor-root");
    if (rootEl) {
      if (!activeNestIndicator) {
        activeNestIndicator = document.createElement("div");
        activeNestIndicator.className = "nest-drop-indicator";
        activeNestIndicator.contentEditable = "false";
        const iconHtml = typeof getWidgetIconHtml === "function" ? getWidgetIconHtml(dragged.emoji, dragged.type) : "";
        const label = escapeHtml(dragged.title || "Not");
        activeNestIndicator.innerHTML =
          '<span class="nest-drop-line"></span>' +
          '<span class="nest-drop-pill">+ ' + iconHtml + ' <span>' + label + '</span></span>';
      }

      if (info.anchorEl && info.anchorEl.parentNode) {
        const parent = info.anchorEl.parentNode;
        if (info.zone === "before") {
          if (info.anchorEl.previousSibling !== activeNestIndicator) {
            parent.insertBefore(activeNestIndicator, info.anchorEl);
          }
        } else {
          if (info.anchorEl.nextSibling !== activeNestIndicator) {
            parent.insertBefore(activeNestIndicator, info.anchorEl.nextSibling);
          }
        }
      } else if (rootEl.lastChild !== activeNestIndicator) {
        rootEl.appendChild(activeNestIndicator);
      }
    }

    return info;
  }

  function nestWidgetInto(dragged, target, slot) {
    pushUndoSnapshot();
    dragged.hidden = true;
    dragged.groupId = null;
    dragged.magnet = false;
    if (!target.blocks) target.blocks = migrateContentToBlocks(target.content);
    const refBlock = makeBlock("noteref", { refId: dragged.id });
    if (slot && slot.blockId) {
      const info = findBlockAndParent(target.blocks, slot.blockId);
      if (info) {
        const idx = slot.zone === "before" ? info.index : info.index + 1;
        info.parent.splice(idx, 0, refBlock);
      } else {
        target.blocks.push(refBlock);
      }
    } else {
      target.blocks.push(refBlock);
    }
    const targetEl = getWidgetEl(target.id);
    if (targetEl) {
      const rootEl = targetEl.querySelector(".block-editor-root");
      if (rootEl) {
        rerenderBlockEditor(target, rootEl);
        const insertedEl = rootEl.querySelector('.block-item[data-id="' + refBlock.id + '"]');
        if (insertedEl) {
          insertedEl.classList.add("nest-just-inserted");
          setTimeout(() => insertedEl.classList.remove("nest-just-inserted"), 750);
        }
      }
    }
    const draggedEl = getWidgetEl(dragged.id);
    if (draggedEl) {
      if (draggedEl._ro) draggedEl._ro.disconnect();
      draggedEl.remove();
    }
    if (typeof redrawStrokes === "function") redrawStrokes();
    if (typeof renderConnections === "function") renderConnections();
    if ((dragged.type === "habit" || dragged.type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    renderAllNotesList();
    showToast("\"" + (target.title || "Not") + "\" içine eklendi (Geri al: Ctrl+Z)");
  }

  function restoreNestedWidgetBlock(refBlock, hostW, hostRootEl) {
    const restored = getWidgetById(refBlock.refId);
    if (!restored) return;
    pushUndoSnapshot();
    const targetWs = hostW.workspaceId || state.activeWorkspaceId || "home";
    restored.hidden = false;
    restored.workspaceId = targetWs;
    restored.z = ++state.nextZ;
    if (!getWidgetEl(restored.id)) {
      const restoredEl = buildWidgetEl(restored);
      restoredEl.classList.add("widget-boot");
      canvasInner.appendChild(restoredEl);
    }
    const info = findBlockAndParent(hostW.blocks, refBlock.id);
    if (info) info.parent.splice(info.index, 1);
    if (typeof cleanupRows === "function") cleanupRows(hostW.blocks);
    if (!hostW.blocks.length) hostW.blocks.push(makeBlock("paragraph", { html: "" }));
    rerenderBlockEditor(hostW, hostRootEl);
    if (typeof redrawStrokes === "function") redrawStrokes();
    if (typeof renderConnections === "function") renderConnections();
    if ((restored.type === "habit" || restored.type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    const focusedHost = document.querySelector(".widget.focus-mode");
    if (focusedHost && typeof exitFocusMode === "function") {
      exitFocusMode(focusedHost);
    }
    scheduleSave();
    renderAllNotesList();
    showToast("\"" + (restored.title || "Not") + "\" ekrana çıkarıldı");
  }
