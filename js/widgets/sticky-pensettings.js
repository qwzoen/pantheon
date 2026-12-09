"use strict";
/* js/widgets/sticky-pensettings.js — Yapışkan not ve kalem ayarları widget'ı */

  function wireStickyWidget(el, w, contentEl) {
    contentEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    contentEl.addEventListener("paste", (e) => {
      const text = e.clipboardData && e.clipboardData.getData("text/plain");
      if (text != null) {
        e.preventDefault();
        document.execCommand("insertText", false, text);
      }
    });
    contentEl.addEventListener("input", () => {
      const rawHtml = contentEl.innerHTML;
      if (!contentEl.textContent.trim() && !contentEl.querySelector("img")) {
        w.content = "";
        if (rawHtml === "<br>" || rawHtml === "<div><br></div>") contentEl.innerHTML = "";
      } else {
        w.content = rawHtml;
      }
      scheduleSave();
    });
  }

  function pushRecentColor(c) {
    if (!state.recentColors) state.recentColors = [];
    state.recentColors = state.recentColors.filter((x) => x !== c);
    state.recentColors.unshift(c);
    if (state.recentColors.length > 8) state.recentColors.length = 8;
  }

  const STAMP_ICONS = ["✕", "✓", "★", "◆", "▲", "●", "!", "?", "♦", "✦"];

  function wirePenSettingsWidget(el) {
    const content = el.querySelector(".pen-settings-content");
    content.addEventListener("pointerdown", (e) => e.stopPropagation());
    const swatchVisual = content.querySelector(".fm-color-swatch-visual");
    const colorHidden = content.querySelector(".ps-color-hidden");
    const hexInput = content.querySelector(".ps-hex-input");
    const widthInput = content.querySelector(".ps-width");
    const opacityInput = content.querySelector(".ps-opacity");
    const favsWrap = content.querySelector(".ps-favs");
    const recentsWrap = content.querySelector(".ps-recents");
    const stampRow = content.querySelector(".ps-stamp-row");

    function syncUI() {
      swatchVisual.style.background = state.penSettings.color;
      colorHidden.value = state.penSettings.color;
      hexInput.value = state.penSettings.color;
      widthInput.value = state.penSettings.width;
      opacityInput.value = state.penSettings.opacity;
      const wValEl = content.querySelector(".ps-width-val");
      if (wValEl) wValEl.textContent = Math.round(state.penSettings.width || 3) + "px";
      const oValEl = content.querySelector(".ps-opacity-val");
      if (oValEl) oValEl.textContent = "%" + Math.round((state.penSettings.opacity != null ? state.penSettings.opacity : 1) * 100);
      content.querySelectorAll(".ps-mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === state.penSettings.mode));
      stampRow.style.display = state.penSettings.mode === "stamp" ? "flex" : "none";
      content.querySelectorAll(".ps-stamp-btn").forEach((b) => b.classList.toggle("active", b.dataset.icon === state.penSettings.stampIcon));
      const layerOrder = state.penSettings.layerOrder || "above";
      content.querySelectorAll(".ps-layer-btn").forEach((b) => b.classList.toggle("active", b.dataset.layer === layerOrder));
      if (typeof renderFloatingDrawToolbar === "function") renderFloatingDrawToolbar();
    }
    el._penSettingsSync = syncUI;
    function renderFavs() {
      favsWrap.innerHTML = "";
      (state.favoriteColors || []).forEach((c) => {
        const wrap = document.createElement("div");
        wrap.className = "fm-color-fav-wrap";
        const b = document.createElement("button");
        b.className = "fm-color-fav";
        b.style.background = c;
        b.title = c;
        b.addEventListener("click", () => { state.penSettings.color = c; syncUI(); scheduleSave(); });
        const rm = document.createElement("button");
        rm.className = "fm-color-fav-remove";
        rm.title = "Kaldır";
        rm.addEventListener("click", (e) => {
          e.stopPropagation();
          state.favoriteColors = state.favoriteColors.filter((x) => x !== c);
          scheduleSave();
          renderFavs();
        });
        wrap.appendChild(b);
        wrap.appendChild(rm);
        favsWrap.appendChild(wrap);
      });
      const saveBtn = document.createElement("button");
      saveBtn.className = "ps-save-fav-btn";
      saveBtn.innerHTML = ICON.save;
      saveBtn.title = "Rengi kaydet";
      saveBtn.addEventListener("click", () => {
        if (!Array.isArray(state.favoriteColors)) state.favoriteColors = [];
        if (!state.favoriteColors.includes(state.penSettings.color)) {
          state.favoriteColors.push(state.penSettings.color);
          scheduleSave();
          renderFavs();
        }
      });
      favsWrap.appendChild(saveBtn);
    }
    function renderRecents() {
      recentsWrap.innerHTML = "";
      (state.recentColors || []).forEach((c) => {
        const b = document.createElement("button");
        b.className = "ps-recent-swatch";
        b.style.background = c;
        b.title = c;
        b.addEventListener("click", () => { state.penSettings.color = c; syncUI(); scheduleSave(); });
        recentsWrap.appendChild(b);
      });
      if (!state.recentColors || state.recentColors.length === 0) {
        recentsWrap.innerHTML = '<span class="tp-empty">Henüz yok</span>';
      }
    }
    el._penSettingsRenderRecents = renderRecents;
    function renderStamps() {
      if (typeof buildStampPickerInto === "function") {
        buildStampPickerInto(stampRow, () => syncUI());
        return;
      }
      stampRow.innerHTML = "";
      STAMP_ICONS.forEach((icon) => {
        const b = document.createElement("button");
        b.className = "ps-stamp-btn";
        b.dataset.icon = icon;
        b.textContent = icon;
        b.addEventListener("click", () => {
          state.penSettings.stampIcon = icon;
          state.penSettings.mode = "stamp";
          syncUI();
          scheduleSave();
          updateDrawCursor();
        });
        stampRow.appendChild(b);
      });
    }

    colorHidden.addEventListener("input", (e) => {
      state.penSettings.color = e.target.value;
      syncUI();
      scheduleSave();
    });
    colorHidden.addEventListener("change", (e) => {
      pushRecentColor(e.target.value);
      renderRecents();
      scheduleSave();
    });
    hexInput.addEventListener("change", (e) => {
      if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) {
        state.penSettings.color = e.target.value;
        pushRecentColor(e.target.value);
        syncUI();
        renderRecents();
        scheduleSave();
      } else syncUI();
    });
    widthInput.addEventListener("input", (e) => {
      state.penSettings.width = parseFloat(e.target.value);
      const wValEl = content.querySelector(".ps-width-val");
      if (wValEl) wValEl.textContent = Math.round(state.penSettings.width || 3) + "px";
      if (typeof renderFloatingDrawToolbar === "function") renderFloatingDrawToolbar();
      scheduleSave();
    });
    opacityInput.addEventListener("input", (e) => {
      state.penSettings.opacity = parseFloat(e.target.value);
      const oValEl = content.querySelector(".ps-opacity-val");
      if (oValEl) oValEl.textContent = "%" + Math.round((state.penSettings.opacity != null ? state.penSettings.opacity : 1) * 100);
      if (typeof renderFloatingDrawToolbar === "function") renderFloatingDrawToolbar();
      scheduleSave();
    });
    content.querySelectorAll(".ps-mode-btn").forEach((b) => {
      b.addEventListener("click", () => { state.penSettings.mode = b.dataset.mode; syncUI(); scheduleSave(); updateDrawCursor(); });
    });
    content.querySelectorAll(".ps-layer-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.penSettings.layerOrder = b.dataset.layer || "above";
        if (typeof applyDrawLayerOrder === "function") applyDrawLayerOrder();
        syncUI();
        scheduleSave();
        showToast(state.penSettings.layerOrder === "below" ? "Çizimler widget'ların altında" : "Çizimler widget'ların üstünde");
      });
    });
    const clearStrokesBtn = content.querySelector(".ps-clear-strokes-btn");
    if (clearStrokesBtn) {
      clearStrokesBtn.addEventListener("click", () => {
        if (typeof clearWorkspaceStrokes === "function") clearWorkspaceStrokes();
      });
    }

    syncUI();
    renderFavs();
    renderRecents();
    renderStamps();
  }

if (window.NHWidgets) { NHWidgets.register("sticky", { wire: wireStickyWidget }); NHWidgets.register("pensettings", { wire: wirePenSettingsWidget }); }
