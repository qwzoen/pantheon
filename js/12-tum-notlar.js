"use strict";
/* 12-tum-notlar.js — Tüm Notlar paneli
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Tüm Notlar Paneli ================= */
  function bringNoteToFront(id) {
    const w = getWidgetById(id);
    if (!w) return;
    const isMob = document.body.classList.contains("mobile-ui-active");
    const targetWs = w.workspaceId || "home";
    if (!isMob) {
      if (targetWs !== (state.activeWorkspaceId || "home") && typeof switchPage === "function") {
        switchPage(targetWs);
      } else if (document.body.classList.contains("page-calendar-active") && typeof switchPage === "function") {
        switchPage(targetWs);
      }
      if (w.collapsed) w.collapsed = false;
    } else if (targetWs !== (state.activeWorkspaceId || "home") && typeof switchPage === "function") {
      switchPage(targetWs);
    }
    if (w.hidden) {
      if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      state.widgets.forEach((host) => {
        if (host.id !== id && host.type === "text" && host.blocks && removeNoteRefFromBlocks(host.blocks, id)) {
          if (typeof cleanupRows === "function") cleanupRows(host.blocks);
          if (!host.blocks.length) host.blocks.push(makeBlock("paragraph", { html: "" }));
          const hostEl = getWidgetEl(host.id);
          if (hostEl) {
            const rootEl = hostEl.querySelector(".block-editor-root");
            if (rootEl) rerenderBlockEditor(host, rootEl);
          }
        }
      });
      w.hidden = false;
      w.z = ++state.nextZ;
      if (!getWidgetEl(id)) {
        const bntEl = buildWidgetEl(w);
        bntEl.classList.add("widget-boot");
        canvasInner.appendChild(bntEl);
      }
      if (typeof redrawStrokes === "function") redrawStrokes();
      if (typeof renderConnections === "function") renderConnections();
    } else if (!isMob) {
      w.z = ++state.nextZ;
      const el = getWidgetEl(id);
      if (el) {
        el.classList.remove("collapsed");
        el.style.zIndex = w.z;
        // Eğer widget tamamen görünür alanın dışındaysa veya başlığı üstten taşmışsa ekran içine yaklaştır
        const rect = canvasEl.getBoundingClientRect();
        const screenX = w.x + camera.x;
        const screenY = w.y + camera.y;
        if (rect.width > 120 && rect.height > 120 && (screenX + w.w < 30 || screenX > rect.width - 30 || screenY < 0 || screenY > rect.height - 30)) {
          const c = viewportCenterWorld();
          w.x = Math.round(c.x - w.w / 2);
          w.y = Math.max(-camera.y + 8, Math.round(c.y - w.h / 2));
          el.style.left = w.x + "px";
          el.style.top = w.y + "px";
          if (typeof redrawStrokes === "function") redrawStrokes();
          if (typeof renderConnections === "function") renderConnections();
        }
        playOnceAnim(el, "widget-spotlight-pulse", 850);
      }
    }
    if (isMob && window.NHMobile && typeof window.NHMobile.openWidget === "function") {
      window.NHMobile.openWidget(id);
    }
    activeWidgetId = id;
    updateAnpActiveHighlight();
    scheduleSave();
    renderAllNotesList();
  }

  function createWidgetFolder(name) {
    const label = (name || "").trim();
    if (!label) return null;
    const id = "folder-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const entry = { id, name: label, collapsed: false };
    state.widgetFolders.push(entry);
    scheduleSave();
    return entry;
  }

  function renameWidgetFolder(id, name) {
    const f = (state.widgetFolders || []).find((f) => f.id === id);
    const label = (name || "").trim();
    if (!f || !label) return false;
    f.name = label;
    scheduleSave();
    return true;
  }

  function deleteWidgetFolder(id) {
    const idx = (state.widgetFolders || []).findIndex((f) => f.id === id);
    if (idx === -1) return false;
    state.widgetFolders.splice(idx, 1);
    state.widgets.forEach((w) => { if (w.folderId === id) w.folderId = null; });
    scheduleSave();
    renderAllNotesList();
    return true;
  }

  function toggleWidgetFolderCollapsed(id) {
    const f = (state.widgetFolders || []).find((f) => f.id === id);
    if (!f) return;
    f.collapsed = !f.collapsed;
    scheduleSave();
    renderAllNotesList();
  }

  function moveWidgetToFolder(widgetId, folderId) {
    const w = state.widgets.find((w) => w.id === widgetId);
    if (!w) return;
    w.folderId = folderId || null;
    scheduleSave();
    renderAllNotesList();
  }

  /* --- Tüm Notlar paneli: sürükle-bırak (klasöre taşıma + yeniden sıralama) --- */
  let anpDragType = null; // 'item' | 'folder'
  let anpDragId = null;
  function clearAnpDragOverClasses() {
    document.querySelectorAll(".drag-over-top, .drag-over-bottom, .anp-folder-head.drag-over").forEach((x) => {
      x.classList.remove("drag-over-top", "drag-over-bottom", "drag-over");
    });
  }
  function reorderWidgetRelative(draggedId, targetId, after) {
    const arr = state.widgets;
    const fromIdx = arr.findIndex((w) => w.id === draggedId);
    if (fromIdx === -1) return;
    const [item] = arr.splice(fromIdx, 1);
    let toIdx = arr.findIndex((w) => w.id === targetId);
    if (toIdx === -1) { arr.push(item); return; }
    if (after) toIdx++;
    arr.splice(toIdx, 0, item);
  }
  function reorderFolderRelative(draggedId, targetId, after) {
    const arr = state.widgetFolders;
    const fromIdx = arr.findIndex((f) => f.id === draggedId);
    if (fromIdx === -1) return;
    const [item] = arr.splice(fromIdx, 1);
    let toIdx = arr.findIndex((f) => f.id === targetId);
    if (toIdx === -1) { arr.push(item); return; }
    if (after) toIdx++;
    arr.splice(toIdx, 0, item);
  }

  function highlightMatch(text, query) {
    const safe = text == null ? "" : text;
    if (!query) return escapeHtml(safe);
    const idx = safe.toLocaleLowerCase("tr-TR").indexOf(query.toLocaleLowerCase("tr-TR"));
    if (idx === -1) return escapeHtml(safe);
    const before = safe.slice(0, idx);
    const match = safe.slice(idx, idx + query.length);
    const after = safe.slice(idx + query.length);
    return escapeHtml(before) + '<mark class="anp-match">' + escapeHtml(match) + "</mark>" + escapeHtml(after);
  }
  function makeAnpItemEl(w, query) {
    const item = document.createElement("button");
    item.className = "anp-item" + (w.id === activeWidgetId ? " active" : "");
    item.dataset.id = w.id;
    item.title = w.title || "Not";
    item.draggable = true;
    const activeWs = (state && state.activeWorkspaceId) || "home";
    const wWs = w.workspaceId || "home";
    let wsTagHtml = "";
    if (query && wWs !== activeWs) {
      const wsObj = (state.workspaces || []).find((x) => x.id === wWs);
      const wsLabel = wsObj ? wsObj.name : wWs;
      wsTagHtml = '<span class="anp-ws-tag" title="Sayfa: ~/' + escapeHtml(wsLabel) + '">~/' + escapeHtml(wsLabel) + "</span>";
    }
    item.innerHTML = '<span class="anp-item-icon">' + getWidgetIconHtml(w.emoji, w.type) + '</span><span class="anp-item-title">' + highlightMatch(w.title || "Not", query) + "</span>" + wsTagHtml + (w.hidden ? '<span class="anp-hidden-badge" title="Gizli">' + ICON.archive + '</span>' : "");
    item.addEventListener("click", () => bringNoteToFront(w.id));
    item.addEventListener("mouseenter", () => { hoveredAnpWidgetId = w.id; });
    item.addEventListener("mouseleave", () => { if (hoveredAnpWidgetId === w.id) hoveredAnpWidgetId = null; });
    item.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openAnpContextMenu(w, e.clientX, e.clientY);
    });
    item.addEventListener("dragstart", (e) => {
      anpDragType = "item";
      anpDragId = w.id;
      e.dataTransfer.effectAllowed = "move";
      try { e.dataTransfer.setData("text/plain", w.id); } catch (err) { /* yoksay */ }
      setTimeout(() => item.classList.add("dragging"), 0);
    });
    item.addEventListener("dragend", () => {
      item.classList.remove("dragging");
      clearAnpDragOverClasses();
      anpDragType = null;
      anpDragId = null;
    });
    item.addEventListener("dragover", (e) => {
      if (anpDragType !== "item" || anpDragId === w.id) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = item.getBoundingClientRect();
      const after = (e.clientY - rect.top) > rect.height / 2;
      clearAnpDragOverClasses();
      item.classList.add(after ? "drag-over-bottom" : "drag-over-top");
    });
    item.addEventListener("drop", (e) => {
      if (anpDragType !== "item" || !anpDragId || anpDragId === w.id) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = item.getBoundingClientRect();
      const after = (e.clientY - rect.top) > rect.height / 2;
      reorderWidgetRelative(anpDragId, w.id, after);
      const draggedW = getWidgetById(anpDragId);
      if (draggedW && !query) draggedW.folderId = w.folderId || null;
      scheduleSave();
      clearAnpDragOverClasses();
      renderAllNotesList();
    });
    return item;
  }

  function decodeForSearch(html) {
    return String(html || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\u00A0/g, " ")
      .toLocaleLowerCase("tr-TR");
  }

  function widgetMatchesSearchQuery(w, q) {
    if (!q) return true;
    if ((w.title || "").toLocaleLowerCase("tr-TR").includes(q)) return true;
    if (w.password && typeof isNoteLocked === "function" && isNoteLocked(w)) return false;
    if (w.blocks && w.blocks.length) {
      const scanBlocks = (arr) => arr.some((b) => {
        if (!b) return false;
        if (b.html && decodeForSearch(b.html).includes(q)) return true;
        if (b.caption && String(b.caption).toLocaleLowerCase("tr-TR").includes(q)) return true;
        if (Array.isArray(b.rows) && b.rows.some((row) => Array.isArray(row) && row.some((c) => String(c || "").toLocaleLowerCase("tr-TR").includes(q)))) return true;
        if (Array.isArray(b.columns) && b.columns.some((col) => scanBlocks(col))) return true;
        if (b.children && b.children.length) return scanBlocks(b.children);
        return false;
      });
      if (scanBlocks(w.blocks)) return true;
    }
    if (w.content && decodeForSearch(w.content).includes(q)) return true;
    return false;
  }

  function renderAllNotesList(filter) {
    const listEl = document.querySelector("#all-notes-panel .anp-list");
    if (!listEl) return;
    hoveredAnpWidgetId = null;
    let rawFilter = filter;
    if (rawFilter === undefined) {
      const searchEl = document.querySelector("#all-notes-panel .anp-search");
      rawFilter = searchEl ? searchEl.value : "";
    }
    const q = (rawFilter || "").trim().toLocaleLowerCase("tr-TR");
    const activeWs = state.activeWorkspaceId || "home";
    const notes = state.widgets.filter((w) => {
      if ((w.workspaceId || "home") !== activeWs && !q) return false;
      return widgetMatchesSearchQuery(w, q);
    });
    const folders = state.widgetFolders || [];
    listEl.innerHTML = "";
    if (notes.length === 0 && (q || folders.length === 0)) {
      const empty = document.createElement("div");
      empty.className = "anp-empty";
      empty.textContent = "Not bulunamadı";
      listEl.appendChild(empty);
      return;
    }

    if (q) {
      notes.forEach((w) => listEl.appendChild(makeAnpItemEl(w, q)));
      return;
    }
    folders.forEach((f) => {
      const members = notes.filter((w) => w.folderId === f.id);
      const folderEl = document.createElement("div");
      folderEl.className = "anp-folder" + (f.collapsed ? " collapsed" : "");
      folderEl.dataset.id = f.id;
      const head = document.createElement("div");
      head.className = "anp-folder-head";
      head.draggable = true;
      head.innerHTML = '<span class="anp-folder-chev">▾</span><span class="anp-folder-name">' + escapeHtml(f.name) + '</span><span class="anp-folder-count">' + members.length + "</span>";
      head.addEventListener("click", () => toggleWidgetFolderCollapsed(f.id));
      head.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        openAnpFolderContextMenu(f, e.clientX, e.clientY);
      });
      head.addEventListener("dragstart", (e) => {
        e.stopPropagation();
        anpDragType = "folder";
        anpDragId = f.id;
        e.dataTransfer.effectAllowed = "move";
        try { e.dataTransfer.setData("text/plain", f.id); } catch (err) { /* yoksay */ }
        setTimeout(() => folderEl.classList.add("dragging"), 0);
      });
      head.addEventListener("dragend", () => {
        folderEl.classList.remove("dragging");
        clearAnpDragOverClasses();
        anpDragType = null;
        anpDragId = null;
      });
      head.addEventListener("dragover", (e) => {
        if (!anpDragType) return;
        e.preventDefault();
        e.stopPropagation();
        clearAnpDragOverClasses();
        if (anpDragType === "folder" && anpDragId !== f.id) {
          const rect = head.getBoundingClientRect();
          const after = (e.clientY - rect.top) > rect.height / 2;
          head.classList.add(after ? "drag-over-bottom" : "drag-over-top");
        } else if (anpDragType === "item") {
          head.classList.add("drag-over");
        }
      });
      head.addEventListener("drop", (e) => {
        if (!anpDragType || !anpDragId) return;
        e.preventDefault();
        e.stopPropagation();
        clearAnpDragOverClasses();
        if (anpDragType === "folder" && anpDragId !== f.id) {
          const rect = head.getBoundingClientRect();
          const after = (e.clientY - rect.top) > rect.height / 2;
          reorderFolderRelative(anpDragId, f.id, after);
          scheduleSave();
          renderAllNotesList();
        } else if (anpDragType === "item") {
          moveWidgetToFolder(anpDragId, f.id);
        }
      });
      folderEl.appendChild(head);
      const itemsWrap = document.createElement("div");
      itemsWrap.className = "anp-folder-items";
      if (members.length === 0) {
        const emptyEl = document.createElement("div");
        emptyEl.className = "anp-folder-empty";
        emptyEl.textContent = "Boş";
        itemsWrap.appendChild(emptyEl);
      } else {
        members.forEach((w) => itemsWrap.appendChild(makeAnpItemEl(w)));
      }
      itemsWrap.addEventListener("dragover", (e) => {
        if (anpDragType !== "item") return;
        e.preventDefault();
      });
      itemsWrap.addEventListener("drop", (e) => {
        if (anpDragType !== "item" || !anpDragId) return;
        if (e.target !== itemsWrap && !e.target.classList.contains("anp-folder-empty")) return;
        e.preventDefault();
        moveWidgetToFolder(anpDragId, f.id);
      });
      folderEl.appendChild(itemsWrap);
      listEl.appendChild(folderEl);
    });

    const ungrouped = notes.filter((w) => !w.folderId || !folders.find((f) => f.id === w.folderId));
    ungrouped.forEach((w) => listEl.appendChild(makeAnpItemEl(w)));
  }

  function openAnpContextMenu(w, x, y) {
    closeAnyPopover();
    const menu = document.createElement("div");
    menu.className = "popover";
    const folders = state.widgetFolders || [];
    let folderBtnsHtml = "";
    if (folders.length) {
      folderBtnsHtml += '<div class="anp-ctx-submenu-label">Klasöre Taşı</div>';
      folders.forEach((f) => {
        if (w.folderId === f.id) return;
        folderBtnsHtml += '<button class="anp-move-folder-btn" data-folder="' + escapeHtml(f.id) + '">' + ICON.folder + " " + escapeHtml(f.name) + "</button>";
      });
    }
    if (w.folderId) {
      folderBtnsHtml += '<button class="anp-move-folder-btn" data-folder="">' + ICON.close + ' Klasörden Çıkar</button>';
    }
    const workspaces = state.workspaces || [{ id: "home", name: "ana_ekran" }];
    let wsBtnsHtml = "";
    if (workspaces.length > 1) {
      wsBtnsHtml += '<div class="anp-ctx-submenu-label">Sayfaya Taşı</div>';
      workspaces.forEach((ws) => {
        if ((w.workspaceId || "home") === ws.id) return;
        wsBtnsHtml += '<button class="anp-move-ws-btn" data-ws="' + escapeHtml(ws.id) + '">~/ ' + escapeHtml(ws.name || "sayfa") + "</button>";
      });
    }
    menu.innerHTML = folderBtnsHtml + wsBtnsHtml + '<button class="danger anp-delete-btn" style="display:flex;align-items:center;gap:6px;">' + ICON.trash + ' Çöp Kutusuna Taşı</button>';
    positionPopoverAt(menu, x, y);
    menu.querySelectorAll(".anp-move-folder-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        moveWidgetToFolder(w.id, btn.dataset.folder || null);
        menu.remove();
      });
    });
    menu.querySelectorAll(".anp-move-ws-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        const nextWs = btn.dataset.ws || "home";
        w.workspaceId = nextWs;
        w.groupId = null;
        if (activeWidgetId === w.id) activeWidgetId = null;
        (state.strokes || []).forEach((s) => {
          if (s.widgetId === w.id) s.workspaceId = nextWs;
        });
        scheduleSave();
        renderAll();
        if (typeof redrawStrokes === "function") redrawStrokes();
        if (typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
        renderAllNotesList();
        menu.remove();
        showToast("Not diğer sayfaya taşındı");
      });
    });
    menu.querySelector(".anp-delete-btn").addEventListener("click", async () => {
      menu.remove();
      if (w.locked) {
        showToast("Kilitli widget silinemez.");
        return;
      }
      if (w.type === "text" && typeof isNoteLocked === "function" && isNoteLocked(w)) {
        const pw = await nhPrompt({ title: "Kilitli Notu Sil", message: "Silmek için not şifresini gir:", placeholder: "Şifre", password: true, confirmText: "Sil" });
        if (pw === null) return;
        if (!checkNotePassword(w, pw)) { showToast("Yanlış şifre."); return; }
      }
      deleteWidget(w.id);
    });
  }

  function openAnpEmptyContextMenu(x, y) {
    closeAnyPopover();
    const menu = document.createElement("div");
    menu.className = "popover";
    menu.innerHTML =
      '<button class="anp-add-folder-menu-btn" style="display:flex;align-items:center;gap:6px;">' + ICON.folder + ' Yeni Klasör</button>';
    positionPopoverAt(menu, x, y);
    menu.querySelector(".anp-add-folder-menu-btn").addEventListener("click", () => {
      menu.remove();
      const entry = createWidgetFolder("Yeni Klasör");
      renderAllNotesList();
      if (entry) startFolderInlineRename(entry.id, true);
    });
  }

  // Klasör adını listede yerinde düzenle (Enter/odak kaybı: kaydet, Esc: vazgeç)
  function startFolderInlineRename(folderId, selectAll) {
    const f = (state.widgetFolders || []).find((x) => x.id === folderId);
    const folderEl = document.querySelector('#all-notes-panel .anp-folder[data-id="' + folderId + '"]');
    if (!f || !folderEl) return;
    const head = folderEl.querySelector(".anp-folder-head");
    const nameEl = folderEl.querySelector(".anp-folder-name");
    if (!head || !nameEl) return;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "anp-folder-name-input";
    input.value = f.name;
    input.maxLength = 60;
    input.spellcheck = false;
    head.draggable = false;
    nameEl.replaceWith(input);
    ["click", "pointerdown", "mousedown", "dblclick", "contextmenu"].forEach((ev) => input.addEventListener(ev, (e) => e.stopPropagation()));
    let done = false;
    function finish(save) {
      if (done) return;
      done = true;
      if (save) renameWidgetFolder(folderId, input.value);
      renderAllNotesList();
    }
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); finish(true); }
      else if (e.key === "Escape") { e.preventDefault(); finish(false); }
    });
    input.addEventListener("blur", () => finish(true));
    input.focus();
    input.select();
  }

  function openAnpFolderContextMenu(f, x, y) {
    closeAnyPopover();
    const menu = document.createElement("div");
    menu.className = "popover";
    menu.innerHTML =
      '<button class="anp-rename-folder-btn" style="display:flex;align-items:center;gap:6px;">' + ICON.pencil + ' Yeniden Adlandır</button>' +
      '<button class="danger anp-delete-folder-btn" style="display:flex;align-items:center;gap:6px;">' + ICON.trash + ' Klasörü Sil</button>';
    positionPopoverAt(menu, x, y);
    menu.querySelector(".anp-rename-folder-btn").addEventListener("click", () => {
      menu.remove();
      startFolderInlineRename(f.id);
    });
    menu.querySelector(".anp-delete-folder-btn").addEventListener("click", async () => {
      menu.remove();
      const ok = await nhConfirm({
        title: "Klasörü Sil",
        message: "\"" + f.name + "\" klasörü silinsin mi? İçindeki notlar silinmez, klasörsüz listeye taşınır.",
        confirmText: "Klasörü Sil",
        danger: true,
      });
      if (ok) deleteWidgetFolder(f.id);
    });
  }

  function wireAllNotesPanel() {
    const panel = document.getElementById("all-notes-panel");
    const anpCollapseBtn = panel.querySelector(".anp-collapse-btn");
    anpCollapseBtn.addEventListener("click", () => {
      if (panel._anpAnimTimer) { clearTimeout(panel._anpAnimTimer); panel._anpAnimTimer = null; }
      const headerEl = panel.querySelector(".anp-header");
      const hdrH = headerEl ? Math.round(headerEl.getBoundingClientRect().height) : 42;
      const goingCollapsed = !panel.classList.contains("collapsed");
      const curH = Math.round(panel.getBoundingClientRect().height);

      anpCollapseBtn.textContent = goingCollapsed ? "▸" : "▾";
      anpCollapseBtn.title = goingCollapsed ? "Paneli Genişlet" : "Paneli Daralt";
      anpCollapseBtn.setAttribute("aria-label", anpCollapseBtn.title);

      if (goingCollapsed) {
        if (!panel.classList.contains("anp-animating")) {
          panel.dataset.anpSavedH = panel.style.height || "";
          panel.dataset.anpSavedBottom = panel.style.bottom || "";
        }
        panel.style.bottom = "auto";
        panel.style.height = curH + "px";
        void panel.offsetHeight;
        panel.classList.add("anp-animating", "collapsed");
        panel.style.height = hdrH + "px";
        panel._anpAnimTimer = setTimeout(() => {
          panel._anpAnimTimer = null;
          panel.classList.remove("anp-animating");
          panel.style.height = "";
          if (document.documentElement.dataset.stylePack === "apple-glass" && window.NHLiquidGlass && window.NHLiquidGlass.syncAll) {
            window.NHLiquidGlass.syncAll();
          }
        }, 260);
      } else {
        const savedH = panel.dataset.anpSavedH || "";
        const savedBottom = panel.dataset.anpSavedBottom || "";
        const rectTop = panel.getBoundingClientRect().top;
        const targetH = savedH ? parseFloat(savedH) : Math.max(180, Math.round(window.innerHeight - rectTop - 20));
        panel.style.bottom = "auto";
        panel.style.height = curH + "px";
        panel.classList.remove("collapsed");
        panel.classList.add("anp-animating");
        void panel.offsetHeight;
        panel.style.height = targetH + "px";
        panel._anpAnimTimer = setTimeout(() => {
          panel._anpAnimTimer = null;
          panel.classList.remove("anp-animating");
          panel.style.height = savedH;
          panel.style.bottom = savedBottom;
          if (document.documentElement.dataset.stylePack === "apple-glass" && window.NHLiquidGlass && window.NHLiquidGlass.syncAll) {
            window.NHLiquidGlass.syncAll();
          }
        }, 260);
      }
    });
    panel.querySelector(".anp-new-folder-btn").addEventListener("click", () => {
      const entry = createWidgetFolder("Yeni Klasör");
      renderAllNotesList();
      if (entry) startFolderInlineRename(entry.id, true);
    });
    // Boş alana sağ tık -> "Yeni Klasör" (not/klasör üstündeki kendi menüleri değişmez)
    panel.querySelector(".anp-body").addEventListener("contextmenu", (e) => {
      if (e.target.closest(".anp-item, .anp-folder-head, .anp-search")) return;
      e.preventDefault();
      openAnpEmptyContextMenu(e.clientX, e.clientY);
    });
    panel.querySelector(".anp-search").addEventListener("input", (e) => {
      renderAllNotesList(e.target.value);
    });

    const listEl = panel.querySelector(".anp-list");
    listEl.addEventListener("dragover", (e) => {
      if (anpDragType !== "item") return;
      e.preventDefault();
    });
    listEl.addEventListener("drop", (e) => {
      if (anpDragType !== "item" || !anpDragId || e.target !== listEl) return;
      e.preventDefault();
      const w = getWidgetById(anpDragId);
      if (!w) return;
      w.folderId = null;
      const arr = state.widgets;
      const idx = arr.findIndex((x) => x.id === anpDragId);
      if (idx !== -1) { const [item] = arr.splice(idx, 1); arr.push(item); }
      scheduleSave();
      renderAllNotesList();
    });

    if (state.allNotesLayout) {
      if (state.allNotesLayout.top != null) {
        const safeTop = Math.min(Math.max(4, state.allNotesLayout.top), Math.max(4, window.innerHeight - 80));
        panel.style.top = safeTop + "px";
      }
      if (state.allNotesLayout.height != null) {
        const curTop = parseFloat(panel.style.top) || 64;
        const safeH = Math.max(160, Math.min(state.allNotesLayout.height, Math.max(160, window.innerHeight - curTop - 8)));
        panel.style.height = safeH + "px";
        panel.style.bottom = "auto";
      }
    }

    const header = panel.querySelector(".anp-header");
    header.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      e.preventDefault();
      const startY = e.clientY;
      const pRect = panel.getBoundingClientRect();
      const startTop = pRect.top;
      panel.style.height = Math.max(160, pRect.height) + "px";
      panel.style.bottom = "auto";
      header.setPointerCapture(e.pointerId);
      function onMove(ev) {
        const maxTop = Math.max(4, window.innerHeight - 56);
        const newTop = Math.min(maxTop, Math.max(4, startTop + (ev.clientY - startY)));
        panel.style.top = newTop + "px";
      }
      function onUp() {
        header.removeEventListener("pointermove", onMove);
        header.removeEventListener("pointerup", onUp);
        header.removeEventListener("pointercancel", onUp);
        if (!state.allNotesLayout) state.allNotesLayout = {};
        state.allNotesLayout.top = panel.getBoundingClientRect().top;
        scheduleSave();
      }
      header.addEventListener("pointermove", onMove);
      header.addEventListener("pointerup", onUp);
      header.addEventListener("pointercancel", onUp);
    });

    const resizeHandle = document.createElement("div");
    resizeHandle.className = "anp-resize-handle";
    panel.appendChild(resizeHandle);
    resizeHandle.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const startY = e.clientY;
      const pRect = panel.getBoundingClientRect();
      const startHeight = pRect.height;
      const maxH = Math.max(160, window.innerHeight - pRect.top - 8);
      resizeHandle.setPointerCapture(e.pointerId);
      function onMove(ev) {
        const newHeight = Math.min(maxH, Math.max(160, startHeight + (ev.clientY - startY)));
        panel.style.height = newHeight + "px";
        panel.style.bottom = "auto";
      }
      function onUp() {
        resizeHandle.removeEventListener("pointermove", onMove);
        resizeHandle.removeEventListener("pointerup", onUp);
        resizeHandle.removeEventListener("pointercancel", onUp);
        if (!state.allNotesLayout) state.allNotesLayout = {};
        state.allNotesLayout.height = panel.getBoundingClientRect().height;
        scheduleSave();
      }
      resizeHandle.addEventListener("pointermove", onMove);
      resizeHandle.addEventListener("pointerup", onUp);
      resizeHandle.addEventListener("pointercancel", onUp);
    });

    // Masaüstü penceresi küçültüldüğünde Tüm Notlar paneli, çizim çubuğu ve açık popover'lar ekran dışına taşmaz
    function clampFloatingPanelsToViewport() {
      if (document.body.classList.contains("mobile-ui-active")) return;
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      if (panel && !panel.classList.contains("collapsed")) {
        const pRect = panel.getBoundingClientRect();
        const safeTop = Math.min(Math.max(4, pRect.top), Math.max(4, vh - 80));
        if (Math.abs(safeTop - pRect.top) > 1) panel.style.top = safeTop + "px";
        const maxH = Math.max(160, vh - safeTop - 8);
        if (pRect.height > maxH + 1) {
          panel.style.height = maxH + "px";
          panel.style.bottom = "auto";
        }
      }
      const drawTb = document.getElementById("floating-draw-toolbar");
      if (drawTb && drawTb.style.left) {
        const dR = drawTb.getBoundingClientRect();
        if (dR.right > vw - 6) drawTb.style.left = Math.max(6, vw - dR.width - 6) + "px";
        if (dR.bottom > vh - 6) drawTb.style.top = Math.max(6, vh - dR.height - 6) + "px";
      }
      document.querySelectorAll(".popover.open, .day-detail-popover").forEach((pop) => {
        const pr = pop.getBoundingClientRect();
        if (pr.width < 1 || pr.height < 1) return;
        if (pr.right > vw - 8) pop.style.left = Math.max(8, vw - pr.width - 8) + "px";
        if (pr.bottom > vh - 8) pop.style.top = Math.max(8, vh - pr.height - 8) + "px";
      });
    }
    window.addEventListener("resize", clampFloatingPanelsToViewport, { passive: true });

    renderAllNotesList();
  }

  function getEffectiveWidgetH(w) {
    return w.collapsed ? 36 : w.h;
  }

  function findMagnetSnap(w, x, y, forceMagnet) {
    const wH = getEffectiveWidgetH(w);
    const wWs = w.workspaceId || "home";
    for (const other of state.widgets) {
      if (other.id === w.id) continue;
      if (other.hidden) continue;
      if ((other.workspaceId || "home") !== wWs) continue;
      if (!forceMagnet && !w.magnet && !other.magnet) continue;
      if (w.groupId && other.groupId === w.groupId) continue;

      const oH = getEffectiveWidgetH(other);
      if (Math.abs(x + w.w - other.x) < SNAP_THRESHOLD && rangesOverlap(y, y + wH, other.y, other.y + oH)) {
        let sy = y;
        if (Math.abs(y - other.y) < SNAP_THRESHOLD) sy = other.y;
        else if (Math.abs((y + wH) - (other.y + oH)) < SNAP_THRESHOLD) sy = other.y + oH - wH;
        return { x: other.x - w.w, y: sy, targetId: other.id, side: "right", targetSide: "left" };
      }
      if (Math.abs(x - (other.x + other.w)) < SNAP_THRESHOLD && rangesOverlap(y, y + wH, other.y, other.y + oH)) {
        let sy = y;
        if (Math.abs(y - other.y) < SNAP_THRESHOLD) sy = other.y;
        else if (Math.abs((y + wH) - (other.y + oH)) < SNAP_THRESHOLD) sy = other.y + oH - wH;
        return { x: other.x + other.w, y: sy, targetId: other.id, side: "left", targetSide: "right" };
      }
      if (Math.abs(y + wH - other.y) < SNAP_THRESHOLD && rangesOverlap(x, x + w.w, other.x, other.x + other.w)) {
        let sx = x;
        if (Math.abs(x - other.x) < SNAP_THRESHOLD) sx = other.x;
        else if (Math.abs((x + w.w) - (other.x + other.w)) < SNAP_THRESHOLD) sx = other.x + other.w - w.w;
        return { x: sx, y: other.y - wH, targetId: other.id, side: "bottom", targetSide: "top" };
      }
      if (Math.abs(y - (other.y + oH)) < SNAP_THRESHOLD && rangesOverlap(x, x + w.w, other.x, other.x + other.w)) {
        let sx = x;
        if (Math.abs(x - other.x) < SNAP_THRESHOLD) sx = other.x;
        else if (Math.abs((x + w.w) - (other.x + other.w)) < SNAP_THRESHOLD) sx = other.x + other.w - w.w;
        return { x: sx, y: other.y + oH, targetId: other.id, side: "top", targetSide: "bottom" };
      }
    }
    if (forceMagnet) {
      let alignedX = x, alignedY = y;
      let snapXTarget = null, snapYTarget = null;
      let bestDx = SNAP_THRESHOLD, bestDy = SNAP_THRESHOLD;
      for (const other of state.widgets) {
        if (other.id === w.id || other.hidden || (other.workspaceId || "home") !== wWs) continue;
        if (w.groupId && other.groupId === w.groupId) continue;
        const oH = getEffectiveWidgetH(other);
        const dLeft = Math.abs(x - other.x);
        if (dLeft < bestDx) { bestDx = dLeft; alignedX = other.x; snapXTarget = other; }
        const dRight = Math.abs((x + w.w) - (other.x + other.w));
        if (dRight < bestDx) { bestDx = dRight; alignedX = other.x + other.w - w.w; snapXTarget = other; }
        const dTop = Math.abs(y - other.y);
        if (dTop < bestDy) { bestDy = dTop; alignedY = other.y; snapYTarget = other; }
        const dBottom = Math.abs((y + wH) - (other.y + oH));
        if (dBottom < bestDy) { bestDy = dBottom; alignedY = other.y + oH - wH; snapYTarget = other; }
      }
      if (snapXTarget || snapYTarget) {
        const ref = snapXTarget || snapYTarget;
        return { x: alignedX, y: alignedY, targetId: ref.id, side: snapXTarget ? "align-x" : "align-y", targetSide: "align", alignOnly: true };
      }
    }
    return null;
  }

  function updateMagnetSeamFxPosition(fx, dragW, other, x, y, side) {
    if (!fx || !dragW || !other) return;
    const wH = getEffectiveWidgetH(dragW);
    const oH = getEffectiveWidgetH(other);
    const isVert = side === "right" || side === "left";
    if (isVert) {
      const seamX = side === "right" ? (x + dragW.w) : x;
      const y1 = Math.max(y, other.y);
      const y2 = Math.min(y + wH, other.y + oH);
      const rawLen = Math.max(0, y2 - y1);
      const len = Math.max(18, rawLen - 12);
      const cy = (y1 + y2) / 2;
      fx.style.left = seamX + "px";
      fx.style.top = cy + "px";
      fx.style.height = len + "px";
    } else {
      const seamY = side === "bottom" ? (y + wH) : y;
      const x1 = Math.max(x, other.x);
      const x2 = Math.min(x + dragW.w, other.x + other.w);
      const rawLen = Math.max(0, x2 - x1);
      const len = Math.max(18, rawLen - 12);
      const cx = (x1 + x2) / 2;
      fx.style.left = cx + "px";
      fx.style.top = seamY + "px";
      fx.style.width = len + "px";
    }
  }

  function triggerMagnetSnapWave(dragW, snap) {
    if (!dragW || !snap) return;
    const other = getWidgetById(snap.targetId);
    const container = document.getElementById("canvas-inner");
    if (!other || !container) return;

    if (dragW._activeSeamFx && dragW._activeSeamFx.parentNode) {
      dragW._activeSeamFx.remove();
    }

    const fx = document.createElement("div");
    const isVert = snap.side === "right" || snap.side === "left";
    fx.className = "magnet-seam-fx " + (isVert ? "is-vertical" : "is-horizontal");
    updateMagnetSeamFxPosition(fx, dragW, other, snap.x, snap.y, snap.side);

    container.appendChild(fx);
    dragW._activeSeamFx = fx;
    setTimeout(() => {
      if (fx.parentNode) fx.remove();
      if (dragW._activeSeamFx === fx) dragW._activeSeamFx = null;
    }, 520);
  }

  function finalizeMagnetGroup(w) {
    if (!w._lastSnapTarget) return;
    const target = getWidgetById(w._lastSnapTarget);
    delete w._lastSnapTarget;
    if (!target) return;
    if (!w.magnet && !target.magnet) return;
    const newGid = w.groupId || target.groupId || uid("g");
    mergeGroups(w.groupId, newGid);
    mergeGroups(target.groupId, newGid);
    w.groupId = newGid;
    target.groupId = newGid;
  }

  function restoreWidgetInlineBox(el, w) {
    if (!el || !w) return;
    el.style.left = w.x + "px";
    el.style.top = w.y + "px";
    el.style.width = w.w + "px";
    el.style.height = w.h + "px";
  }

  function enterFocusMode(el, w) {
    if (!el || !w) return;
    if (el._focusAnim) { try { el._focusAnim.cancel(); } catch (e) {} el._focusAnim = null; }
    el.classList.remove("focus-mode-exiting");

    document.querySelectorAll(".widget.focus-mode").forEach((other) => {
      if (other !== el) {
        if (other._focusAnim) { try { other._focusAnim.cancel(); } catch (e) {} other._focusAnim = null; }
        other.classList.remove("focus-mode", "focus-mode-exiting");
        restoreWidgetInlineBox(other, getWidgetById(other.dataset.id));
      }
    });

    const isMobFocus = document.body.classList.contains("mobile-ui-active");
    const from = el.getBoundingClientRect();
    const toLeft = isMobFocus ? 12 : 40;
    const toTop = isMobFocus ? 18 : 40;
    const toW = isMobFocus ? Math.max(240, window.innerWidth - 24) : Math.max(200, window.innerWidth - 80);
    const toH = isMobFocus ? Math.max(240, window.innerHeight - 36) : Math.max(160, window.innerHeight - 80);

    document.body.classList.add("has-focus-widget");
    el.classList.add("focus-mode");
    el.style.left = toLeft + "px";
    el.style.top = toTop + "px";
    el.style.width = toW + "px";
    el.style.height = toH + "px";
    bringToFront(w);

    if (el.animate && !isMobFocus) {
      el._focusAnim = el.animate([
        {
          left: from.left + "px",
          top: from.top + "px",
          width: from.width + "px",
          height: from.height + "px",
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.45), 0 0 0 9999px rgba(0, 0, 0, 0)",
        },
        {
          left: toLeft + "px",
          top: toTop + "px",
          width: toW + "px",
          height: toH + "px",
          boxShadow: "0 25px 60px rgba(0, 0, 0, 0.85), 0 0 0 9999px rgba(0, 0, 0, 0.65)",
        },
      ], {
        duration: 280,
        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
      });
      el._focusAnim.onfinish = () => { el._focusAnim = null; };
    }
    showToast(isMobFocus ? "Odak modu (çıkmak için ← Geri veya başlığa çift tıkla)" : "Odak modu (çıkmak için Esc veya başlığa çift tıkla)");
  }

  function exitFocusMode(el, w) {
    if (!el || !el.classList.contains("focus-mode") || el.classList.contains("focus-mode-exiting")) return;
    const targetW = w || getWidgetById(el.dataset.id);
    if (!targetW) {
      el.classList.remove("focus-mode", "focus-mode-exiting");
      document.body.classList.remove("has-focus-widget");
      return;
    }

    const from = el.getBoundingClientRect();
    if (el._focusAnim) { try { el._focusAnim.cancel(); } catch (e) {} el._focusAnim = null; }

    const cRect = canvasEl ? canvasEl.getBoundingClientRect() : { left: 0, top: 0 };
    const toLeft = cRect.left + camera.x + targetW.x;
    const toTop = cRect.top + camera.y + targetW.y;
    const toW = targetW.w;
    const toH = getEffectiveWidgetH(targetW);

    el.classList.add("focus-mode-exiting");

    let done = false;
    let fallbackTimer = null;
    const finishExit = () => {
      if (done) return;
      done = true;
      if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
      if (el._focusAnim) { try { el._focusAnim.cancel(); } catch (e) {} el._focusAnim = null; }
      el.classList.remove("focus-mode", "focus-mode-exiting");
      restoreWidgetInlineBox(el, targetW);
      if (!document.querySelector(".widget.focus-mode")) {
        document.body.classList.remove("has-focus-widget");
      }
      if (typeof renderConnections === "function") renderConnections();
    };

    const isMobExit = document.body.classList.contains("mobile-ui-active");
    if (el.animate && !isMobExit) {
      const anim = el.animate([
        {
          left: from.left + "px",
          top: from.top + "px",
          width: from.width + "px",
          height: from.height + "px",
          boxShadow: "0 25px 60px rgba(0, 0, 0, 0.85), 0 0 0 9999px rgba(0, 0, 0, 0.65)",
        },
        {
          left: toLeft + "px",
          top: toTop + "px",
          width: toW + "px",
          height: toH + "px",
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.25), 0 0 0 9999px rgba(0, 0, 0, 0)",
        },
      ], {
        duration: 270,
        easing: "cubic-bezier(0.32, 0.72, 0, 1)",
        fill: "forwards",
      });
      el._focusAnim = anim;
      fallbackTimer = setTimeout(finishExit, 380);
      anim.onfinish = finishExit;
      if (anim.finished && typeof anim.finished.then === "function") {
        anim.finished.then(finishExit, () => {});
      }
    } else {
      finishExit();
    }
  }

  window.addEventListener("resize", () => {
    const fEl = document.querySelector(".widget.focus-mode:not(.focus-mode-exiting)");
    if (fEl) {
      if (document.body.classList.contains("mobile-ui-active")) {
        fEl.style.left = "12px";
        fEl.style.top = "18px";
        fEl.style.width = Math.max(240, window.innerWidth - 24) + "px";
        fEl.style.height = "";
      } else {
        fEl.style.left = "40px";
        fEl.style.top = "40px";
        fEl.style.width = Math.max(200, window.innerWidth - 80) + "px";
        fEl.style.height = Math.max(160, window.innerHeight - 80) + "px";
      }
    }
  });

  document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest(".tb-left")) return;
    document.querySelectorAll(".tb-left-extra.open").forEach((x) => x.classList.remove("open"));
    document.querySelectorAll(".tb-more-btn.active").forEach((x) => x.classList.remove("active"));
  });

  function wireWidgetEvents(el, w, bgLayerEl) {
    el.addEventListener("pointerdown", () => {
      bringToFront(w);
      if (typeof deselectAllImageOverlays === "function") deselectAllImageOverlays(el);
    }, true);

    const titlebar = el.querySelector(".widget-titlebar");
    titlebar.addEventListener("auxclick", (e) => {
      if (e.button === 1) { // Başlık çubuğunda orta tık ile gizleme
        e.preventDefault();
        e.stopPropagation();
        if (w.locked) {
          showToast("Kilitli widget kapatılamaz.");
          return;
        }
        hideWidget(w.id);
      }
    });
    titlebar.addEventListener("mousedown", (e) => {
      if (e.button === 1) {
        e.preventDefault();
      }
    });
    const nameInput = el.querySelector(".tb-name");
    const emojiSpan = el.querySelector(".tb-emoji");
    const moreBtn = el.querySelector(".tb-more-btn");
    const extra = el.querySelector(".tb-left-extra");
    const magnetBtn = el.querySelector(".magnet-btn");
    const dupBtn = el.querySelector(".dup-btn");
    const lockBtn = el.querySelector(".lock-btn");
    const collapseBtn = el.querySelector(".collapse-btn");
    const reminderBtn = el.querySelector(".note-reminder-btn");
    const settingsBtn = el.querySelector(".settings-btn");
    const closeBtn = el.querySelector(".close-btn");
    const resizeHandle = el.querySelector(".resize-handle");

    if (reminderBtn) {
      reminderBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (w.type === "text" && typeof isNoteLocked === "function" && isNoteLocked(w)) {
          showToast("Hatırlatıcılar için önce notun kilidini açın.");
          return;
        }
        if (typeof openNoteReminderPopover === "function") {
          openNoteReminderPopover(w, el, reminderBtn);
        }
      });
    }

    const pwRelockBtn = el.querySelector(".pw-relock-btn");
    if (pwRelockBtn) {
      pwRelockBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!w.password) return;
        w.pwLocked = true;
        scheduleSave();
        refreshWidgetLock(w, el);
        showToast("Not kilitlendi.");
      });
    }

    if (moreBtn && extra) {
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const willOpen = !extra.classList.contains("open");
        document.querySelectorAll(".tb-left-extra.open").forEach((x) => x.classList.remove("open"));
        document.querySelectorAll(".tb-more-btn.active").forEach((x) => x.classList.remove("active"));
        if (willOpen) {
          extra.classList.add("open");
          moreBtn.classList.add("active");
        }
      });
    }

    // Başlık çubuğunun tamamında sağ tık: Kopyala, Kilitle, Odak Modu, Ayarlar, Kapat
    titlebar.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeAnyPopover();
      const menu = document.createElement("div");
      menu.className = "popover widget-header-ctx-menu";
      menu.innerHTML =
        '<button type="button" data-act="dup" style="display:flex;align-items:center;gap:7px;">' + ICON.copy + ' Kopyala</button>' +
        '<button type="button" data-act="lock" style="display:flex;align-items:center;gap:7px;">' + (w.locked ? ICON.unlock + ' Kilidi Aç' : ICON.lock + ' Kilitle') + '</button>' +
        (!w.collapsed ? '<button type="button" data-act="focus" style="display:flex;align-items:center;gap:7px;">' + (ICON.maximize || ICON.eye || "") + (el.classList.contains("focus-mode") ? ' Odak Modundan Çık' : ' Odak Modu') + '</button>' : '') +
        '<button type="button" data-act="settings" style="display:flex;align-items:center;gap:7px;">' + ICON.gear + ' Ayarlar</button>' +
        '<hr>' +
        '<button type="button" data-act="close" class="danger" style="display:flex;align-items:center;gap:7px;">' + ICON.close + ' Kapat</button>';
      positionPopoverAt(menu, e.clientX, e.clientY);
      menu.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      menu.querySelectorAll("button[data-act]").forEach((btn) => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const act = btn.dataset.act;
          menu.remove();
          if (act === "dup") {
            duplicateWidget(w);
          } else if (act === "lock") {
            w.locked = !w.locked;
            if (lockBtn) {
              lockBtn.classList.toggle("lock-on", w.locked);
              lockBtn.innerHTML = w.locked ? ICON.lock : ICON.unlock;
            }
            el.classList.toggle("is-locked", w.locked);
            scheduleSave();
          } else if (act === "focus") {
            if (el.classList.contains("focus-mode")) exitFocusMode(el, w);
            else if (w.type === "text" && typeof isNoteLocked === "function" && isNoteLocked(w)) {
              showToast("Odak modu için önce notun kilidini açın.");
            } else {
              enterFocusMode(el, w);
            }
          } else if (act === "settings") {
            if (typeof openSettingsPanel === "function") openSettingsPanel(w, el, bgLayerEl, titlebar);
          } else if (act === "close") {
            if (w.locked) {
              showToast("Kilitli widget kapatılamaz.");
              return;
            }
            hideWidget(w.id);
          }
        });
      });
    });

    titlebar.addEventListener("dblclick", (e) => {
      if (document.body.classList.contains("mobile-ui-active")) return;
      if (e.target.closest("button") || e.target.closest("input")) return;
      e.stopPropagation();
      if (el.classList.contains("focus-mode")) {
        exitFocusMode(el, w);
        return;
      }
      if (w.collapsed) return;
      if (w.type === "text" && typeof isNoteLocked === "function" && isNoteLocked(w)) {
        const pwInp = el.querySelector(".pw-unlock-input");
        if (pwInp) pwInp.focus();
        showToast("Odak modu için önce notun kilidini açın.");
        return;
      }
      enterFocusMode(el, w);
    });

    function startWidgetDrag(e, captureTarget) {
      if (document.body.classList.contains("mobile-ui-active")) return;
      if (el.classList.contains("focus-mode")) return; // Odak modundayken sürüklemeyi devre dışı bırak
      if (w.locked) return;
      if (e.button !== 0) return;
      if (e.target.closest("button") || e.target.closest("input") || e.target.closest(".resize-handle") || e.target.closest(".conn-port") || e.target.closest(".widget-pin-tack")) return;
      e.preventDefault();

      // Alt basılıyken sürüklemek orijinali yerinde bırakıp kopyasını sürükler.
      let dragW = w, dragEl = el;
      const clonedDrag = !!e.altKey;
      if (clonedDrag) {
        const clone = duplicateWidget(w);
        dragW = clone;
        dragEl = getWidgetEl(clone.id);
      }

      bringToFront(dragW);
      closeAnyPopover();
      dragEl.classList.remove("dropped", "drag-committing");
      dragEl.classList.add("dragging");
      document.body.classList.add("is-widget-dragging");

      // PC sürükleme hedef konum önizleme çerçevesi + hizalama kılavuz çizgileri
      const dragH = getEffectiveWidgetH(dragW);
      const dragBorderRadius = getComputedStyle(dragEl).borderRadius || "12px";
      const canvasRectCached = canvasEl.getBoundingClientRect();
      const dragWs = dragW.workspaceId || "home";
      const startX = e.clientX, startY = e.clientY;
      const originX = dragW.x, originY = dragW.y;
      if (e.shiftKey && dragW.groupId) {
        dragW.groupId = null;
      }
      const groupPeers = dragW.groupId
        ? state.widgets.filter((other) => other.id !== dragW.id && other.groupId === dragW.groupId && !other.locked && !other.hidden && (other.workspaceId || "home") === dragWs)
        : [];
      const peerOrigins = groupPeers.map((o) => {
        const pel = getWidgetEl(o.id);
        if (pel) {
          pel.classList.remove("dropped", "drag-committing");
          pel.classList.add("dragging-peer");
        }
        return { w: o, el: pel, ox: o.x, oy: o.y };
      });
      const excludedIds = new Set([dragW.id, ...groupPeers.map((p) => p.id)]);
      const otherBoxes = (state.widgets || [])
        .filter((o) => o && !o.hidden && !excludedIds.has(o.id) && (o.workspaceId || "home") === dragWs)
        .map((o) => {
          const oh = getEffectiveWidgetH(o);
          return { x: o.x, y: o.y, r: o.x + o.w, b: o.y + oh };
        });
      const hasWidgetStrokes = !!(state.strokes && state.strokes.some((s) => s && s.widgetId));

      let dropGhost = null;
      let guideV = null;
      let guideH = null;
      function ensureDropGhost() {
        if (dropGhost) return dropGhost;
        dropGhost = document.createElement("div");
        dropGhost.className = "widget-drop-ghost";
        dropGhost.style.left = "0px";
        dropGhost.style.top = "0px";
        dropGhost.style.width = dragW.w + "px";
        dropGhost.style.height = dragH + "px";
        dropGhost.style.zIndex = String(Math.max(1, (dragW.z || 10) - 1));
        dropGhost.style.borderRadius = dragBorderRadius;
        canvasInner.appendChild(dropGhost);
        return dropGhost;
      }
      function updateDropGuides(gx, gy, snapped) {
        const g = ensureDropGhost();
        g.style.transform = "translate3d(" + gx + "px, " + gy + "px, 0)";
        g.classList.toggle("is-snapped", !!snapped);

        // Diğer görünür widget'larla kenar hizalamasını 6px eşikle göster (önbellekli kutular üzerinden)
        const THRESH = 6;
        let matchX = null, minYSpan = gy, maxYSpan = gy + dragH;
        let matchY = null, minXSpan = gx, maxXSpan = gx + dragW.w;
        const myX0 = gx, myX1 = gx + dragW.w;
        const myY0 = gy, myY1 = gy + dragH;
        for (let i = 0; i < otherBoxes.length; i++) {
          const ob = otherBoxes[i];
          if (Math.abs(myX0 - ob.x) <= THRESH || Math.abs(myX1 - ob.x) <= THRESH) {
            matchX = ob.x; minYSpan = Math.min(minYSpan, ob.y); maxYSpan = Math.max(maxYSpan, ob.b);
          } else if (Math.abs(myX0 - ob.r) <= THRESH || Math.abs(myX1 - ob.r) <= THRESH) {
            matchX = ob.r; minYSpan = Math.min(minYSpan, ob.y); maxYSpan = Math.max(maxYSpan, ob.b);
          }
          if (Math.abs(myY0 - ob.y) <= THRESH || Math.abs(myY1 - ob.y) <= THRESH) {
            matchY = ob.y; minXSpan = Math.min(minXSpan, ob.x); maxXSpan = Math.max(maxXSpan, ob.r);
          } else if (Math.abs(myY0 - ob.b) <= THRESH || Math.abs(myY1 - ob.b) <= THRESH) {
            matchY = ob.b; minXSpan = Math.min(minXSpan, ob.x); maxXSpan = Math.max(maxXSpan, ob.r);
          }
        }

        if (matchX !== null) {
          if (!guideV) {
            guideV = document.createElement("div");
            guideV.className = "widget-align-guide is-v";
            guideV.style.left = "0px";
            guideV.style.top = "0px";
            canvasInner.appendChild(guideV);
          }
          guideV.style.transform = "translate3d(" + matchX + "px, " + (minYSpan - 12) + "px, 0)";
          guideV.style.height = (maxYSpan - minYSpan + 24) + "px";
        } else if (guideV) {
          guideV.remove();
          guideV = null;
        }

        if (matchY !== null) {
          if (!guideH) {
            guideH = document.createElement("div");
            guideH.className = "widget-align-guide is-h";
            guideH.style.left = "0px";
            guideH.style.top = "0px";
            canvasInner.appendChild(guideH);
          }
          guideH.style.transform = "translate3d(" + (minXSpan - 12) + "px, " + matchY + "px, 0)";
          guideH.style.width = (maxXSpan - minXSpan + 24) + "px";
        } else if (guideH) {
          guideH.remove();
          guideH = null;
        }
      }
      function cleanupDropGuides() {
        if (dropGhost) { dropGhost.remove(); dropGhost = null; }
        if (guideV) { guideV.remove(); guideV = null; }
        if (guideH) { guideH.remove(); guideH = null; }
      }

      let pushedDragUndo = clonedDrag;
      let wasSnapped = false;
      let activeNestSlot = null;
      let ctrlMagnetActive = !!e.ctrlKey;
      let lastClientX = startX, lastClientY = startY;
      let dragRafId = 0;
      let pendingDragMove = null;
      let lastDragFrameAt = 0;
      const dragMagnetBtn = dragEl.querySelector(".magnet-btn");

      function syncCtrlMagnetUI(active) {
        ctrlMagnetActive = !!active;
        dragEl.classList.toggle("ctrl-magnet-active", ctrlMagnetActive && !dragW.magnet);
        if (dragMagnetBtn) dragMagnetBtn.classList.toggle("magnet-on", !!(dragW.magnet || ctrlMagnetActive));
      }
      syncCtrlMagnetUI(ctrlMagnetActive);
      captureTarget.setPointerCapture(e.pointerId);

      function applyDragAt(clientX, clientY, ctrlHeld) {
        lastClientX = clientX;
        lastClientY = clientY;
        const rawDx = clientX - startX, rawDy = clientY - startY;
        if (!pushedDragUndo && Math.hypot(rawDx, rawDy) > 3) {
          pushedDragUndo = true;
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        }

        let newX = originX + rawDx, newY = originY + rawDy;

        // Fare ekranın çok dışına taşsa bile başlık çubuğu daima ekranda ulaşılabilir kalsın.
        const minX = -camera.x - WIDGET_DRAG_MARGIN;
        const minY = -camera.y;
        const maxX = -camera.x + canvasRectCached.width + WIDGET_DRAG_MARGIN - dragW.w;
        const maxY = -camera.y + canvasRectCached.height + WIDGET_DRAG_MARGIN - dragH;
        newX = Math.min(maxX, Math.max(minX, newX));
        newY = Math.min(maxY, Math.max(minY, newY));

        const snap = findMagnetSnap(dragW, newX, newY, !!ctrlHeld);
        if (snap) {
          newX = snap.x; newY = snap.y;
          dragW._lastSnapTarget = snap.alignOnly ? null : snap.targetId;
          if (!wasSnapped || dragW._lastSnapSide !== snap.side || dragW._lastSnapTargetId !== snap.targetId) {
            wasSnapped = true;
            dragW._lastSnapSide = snap.side;
            dragW._lastSnapTargetId = snap.targetId;
            if (!snap.alignOnly) {
              playOnceAnim(dragEl, "snap-shake", 150);
              triggerMagnetSnapWave(dragW, snap);
            }
          } else if (dragW._activeSeamFx && !snap.alignOnly) {
            const otherW = getWidgetById(snap.targetId);
            if (otherW) updateMagnetSeamFxPosition(dragW._activeSeamFx, dragW, otherW, newX, newY, snap.side);
          }
        } else {
          if (dragW._activeSeamFx && dragW._activeSeamFx.parentNode) {
            dragW._activeSeamFx.remove();
          }
          dragW._activeSeamFx = null;
          dragW._lastSnapTarget = null;
          dragW._lastSnapSide = null;
          dragW._lastSnapTargetId = null;
          wasSnapped = false;
        }

        const deltaX = newX - dragW.x;
        let deltaY = newY - dragW.y;
        if (peerOrigins.length) {
          const minPeerY = peerOrigins.reduce((m, p) => Math.min(m, p.w.y), dragW.y);
          if (minPeerY + deltaY < -camera.y) {
            deltaY = -camera.y - minPeerY;
            newY = dragW.y + deltaY;
          }
        }
        dragW.x = newX; dragW.y = newY;
        dragEl.style.transform = "translate3d(" + (dragW.x - originX) + "px, " + (dragW.y - originY) + "px, 0)";
        if (Math.hypot(rawDx, rawDy) > 3) {
          updateDropGuides(dragW.x, dragW.y, wasSnapped);
        }

        if (peerOrigins.length) {
          for (let i = 0; i < peerOrigins.length; i++) {
            const p = peerOrigins[i];
            p.w.x += deltaX; p.w.y += deltaY;
            if (p.el) {
              p.el.style.transform = "translate3d(" + (p.w.x - p.ox) + "px, " + (p.w.y - p.oy) + "px, 0)";
            }
          }
        }
        if (hasWidgetStrokes) redrawStrokes();
        if (state.connections && state.connections.length && typeof renderConnections === "function") renderConnections();
        if (wasSnapped) {
          if (typeof clearNestDropPreview === "function") clearNestDropPreview(dragEl);
          activeNestSlot = null;
        } else if (typeof updateNestDropPreview === "function") {
          activeNestSlot = updateNestDropPreview(dragW, dragEl, clientX, clientY);
        }
      }

      function onMove(ev) {
        if (ev.ctrlKey !== ctrlMagnetActive) syncCtrlMagnetUI(ev.ctrlKey);
        const nowTs = performance.now();
        if (!dragRafId && (nowTs - lastDragFrameAt) >= 4.5) {
          lastDragFrameAt = nowTs;
          applyDragAt(ev.clientX, ev.clientY, ev.ctrlKey);
          return;
        }
        pendingDragMove = { x: ev.clientX, y: ev.clientY, ctrl: ev.ctrlKey };
        if (dragRafId) return;
        dragRafId = requestAnimationFrame(() => {
          dragRafId = 0;
          if (!pendingDragMove) return;
          lastDragFrameAt = performance.now();
          const m = pendingDragMove;
          pendingDragMove = null;
          applyDragAt(m.x, m.y, m.ctrl);
        });
      }
      function onDragKeyDown(ev) {
        if (ev.key === "Control" && !ctrlMagnetActive) {
          syncCtrlMagnetUI(true);
          applyDragAt(lastClientX, lastClientY, true);
        }
      }
      function onDragKeyUp(ev) {
        if (ev.key === "Control" && ctrlMagnetActive) {
          syncCtrlMagnetUI(false);
          applyDragAt(lastClientX, lastClientY, false);
        }
      }
      function onUp(ev) {
        captureTarget.removeEventListener("pointermove", onMove);
        captureTarget.removeEventListener("pointerup", onUp);
        captureTarget.removeEventListener("pointercancel", onUp);
        window.removeEventListener("keydown", onDragKeyDown);
        window.removeEventListener("keyup", onDragKeyUp);
        if (dragRafId) {
          cancelAnimationFrame(dragRafId);
          dragRafId = 0;
        }
        if (pendingDragMove) {
          const m = pendingDragMove;
          pendingDragMove = null;
          applyDragAt(m.x, m.y, m.ctrl);
        }
        syncCtrlMagnetUI(false);
        cleanupDropGuides();
        if (typeof clearNestDropPreview === "function") clearNestDropPreview(dragEl);
        // Faz 1: transition:none aktifken translate3d -> left/top konumuna aktar ve stili senkron boşalt
        dragEl.classList.add("drag-committing");
        dragEl.style.transform = "";
        dragEl.style.left = dragW.x + "px";
        dragEl.style.top = dragW.y + "px";
        void dragEl.offsetWidth;
        for (let i = 0; i < peerOrigins.length; i++) {
          const p = peerOrigins[i];
          if (p.el) {
            p.el.classList.add("drag-committing");
            p.el.style.transform = "";
            p.el.style.left = p.w.x + "px";
            p.el.style.top = p.w.y + "px";
            void p.el.offsetWidth;
          }
        }
        // Faz 2: transform artık 'none' çözümlendikten sonra sürükleme sınıflarını kaldır
        document.body.classList.remove("is-widget-dragging");
        dragEl.classList.remove("dragging", "drag-committing");
        for (let i = 0; i < peerOrigins.length; i++) {
          const p = peerOrigins[i];
          if (p.el) p.el.classList.remove("dragging-peer", "drag-committing");
        }
        dragEl.classList.add("dropped");
        setTimeout(() => dragEl.classList.remove("dropped"), 260);
        const snappedAtEnd = wasSnapped;
        finalizeMagnetGroup(dragW);
        const nestInfo = snappedAtEnd ? null : (activeNestSlot || (typeof findNestDropTarget === "function" ? findNestDropTarget(dragW, ev && ev.clientX, ev && ev.clientY) : null));
        activeNestSlot = null;
        if (nestInfo && nestInfo.target) nestWidgetInto(dragW, nestInfo.target, nestInfo);
        if (typeof renderConnections === "function") renderConnections();
        if (Math.hypot(lastClientX - startX, lastClientY - startY) > 4) {
          dragEl.dataset.justDragged = "1";
          if (el !== dragEl) el.dataset.justDragged = "1";
          setTimeout(() => {
            delete dragEl.dataset.justDragged;
            if (el !== dragEl) delete el.dataset.justDragged;
          }, 220);
        }
        scheduleSave();
        if (dragW.id !== w.id) renderAllNotesList();
      }
      captureTarget.addEventListener("pointermove", onMove);
      captureTarget.addEventListener("pointerup", onUp);
      captureTarget.addEventListener("pointercancel", onUp);
      window.addEventListener("keydown", onDragKeyDown);
      window.addEventListener("keyup", onDragKeyUp);
    }

    titlebar.addEventListener("pointerdown", (e) => startWidgetDrag(e, titlebar));
    if (w.type === "spotify" || w.type === "calendar") {
      el.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".widget-titlebar")) return;
        if (e.target.closest("label, .cal-w-cell")) return;
        startWidgetDrag(e, el);
      });
    }

    resizeHandle && resizeHandle.addEventListener("pointerdown", (e) => {
      if (document.body.classList.contains("mobile-ui-active")) return;
      if (w.locked || w.collapsed || el.classList.contains("focus-mode")) return;
      e.preventDefault();
      e.stopPropagation();
      bringToFront(w);
      const startX = e.clientX, startY = e.clientY;
      const originW = w.w, originH = w.h;
      let pushedResizeUndo = false;
      let resizeRafId = 0;
      let pendingResize = null;
      let lastResizeFrameAt = 0;
      const MIN_SIZES = {
        spotify: [148, 58],
        calendar: [116, 86],
        clock: [124, 76],
        countdown: [140, 78],
        weather: [146, 84],
        bookmarks: [140, 72],
        series: [160, 88],
      };
      const [minW, minH] = MIN_SIZES[w.type] || [140, 90];
      const sc = (typeof cam !== "undefined" && cam && cam.scale) ? cam.scale : 1;
      const narrowTbThresh = (w.type === "today" || w.type === "sticky") ? 330 : 270;
      el.classList.add("is-resizing");
      document.body.classList.add("is-widget-resizing");
      resizeHandle.setPointerCapture(e.pointerId);

      function applyResizeAt(clientX, clientY) {
        if (!pushedResizeUndo && Math.hypot(clientX - startX, clientY - startY) > 2) {
          pushedResizeUndo = true;
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        }
        const prevW = w.w, prevH = w.h;
        const dx = (clientX - startX) / sc;
        const dy = (clientY - startY) / sc;
        w.w = Math.round(Math.max(minW, originW + dx));
        w.h = Math.round(Math.max(minH, originH + dy));
        el.style.width = w.w + "px";
        el.style.height = w.h + "px";
        el.classList.toggle("narrow", w.w < 190);
        el.classList.toggle("narrow-tb", w.w < narrowTbThresh);
        if (typeof syncImageOverlaysOnResize === "function") {
          syncImageOverlaysOnResize(w, el, prevW, prevH);
        }
        if (state.connections && state.connections.length && typeof renderConnections === "function") renderConnections();
      }
      function onMove(ev) {
        const nowTs = performance.now();
        if (!resizeRafId && (nowTs - lastResizeFrameAt) >= 4.5) {
          lastResizeFrameAt = nowTs;
          applyResizeAt(ev.clientX, ev.clientY);
          return;
        }
        pendingResize = { x: ev.clientX, y: ev.clientY };
        if (resizeRafId) return;
        resizeRafId = requestAnimationFrame(() => {
          resizeRafId = 0;
          if (!pendingResize) return;
          lastResizeFrameAt = performance.now();
          const pr = pendingResize;
          pendingResize = null;
          applyResizeAt(pr.x, pr.y);
        });
      }
      function onUp() {
        resizeHandle.removeEventListener("pointermove", onMove);
        resizeHandle.removeEventListener("pointerup", onUp);
        resizeHandle.removeEventListener("pointercancel", onUp);
        if (resizeRafId) {
          cancelAnimationFrame(resizeRafId);
          resizeRafId = 0;
        }
        if (pendingResize) {
          const pr = pendingResize;
          pendingResize = null;
          applyResizeAt(pr.x, pr.y);
        }
        document.body.classList.remove("is-widget-resizing");
        el.classList.remove("is-resizing");
        if (window.NHLiquidGlass && typeof window.NHLiquidGlass.syncAll === "function") {
          window.NHLiquidGlass.syncAll();
        }
        el.dataset.justResized = "1";
        setTimeout(() => { delete el.dataset.justResized; }, 240);
        scheduleSave();
      }
      resizeHandle.addEventListener("pointermove", onMove);
      resizeHandle.addEventListener("pointerup", onUp);
      resizeHandle.addEventListener("pointercancel", onUp);
    });

    nameInput.addEventListener("input", (e) => {
      w.title = e.target.value;
      nameInput.size = Math.max(1, (e.target.value || "").length);
      scheduleSave();
      renderAllNotesList();
      if ((w.type === "habit" || w.type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
    });
    nameInput.addEventListener("pointerdown", (e) => e.stopPropagation());

    emojiSpan.addEventListener("click", (e) => {
      e.stopPropagation();
      openEmojiPopover(w, emojiSpan);
    });

    if (magnetBtn) {
      magnetBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        w.magnet = !w.magnet;
        if (!w.magnet) w.groupId = null;
        magnetBtn.classList.toggle("magnet-on", w.magnet);
        scheduleSave();
      });
    }

    if (dupBtn) {
      dupBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        duplicateWidget(w);
      });
    }

    if (lockBtn) {
      lockBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        w.locked = !w.locked;
        lockBtn.classList.toggle("lock-on", w.locked);
        el.classList.toggle("is-locked", w.locked);
        lockBtn.innerHTML = w.locked ? ICON.lock : ICON.unlock;
        scheduleSave();
        playOnceAnim(titlebar, w.locked ? "lock-flash" : "unlock-flash", 420);
      });
    }

    collapseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (document.body.classList.contains("mobile-ui-active")) return;
      if (el.classList.contains("focus-mode")) return;
      w.collapsed = !w.collapsed;
      if (w.collapsed && typeof activeNoteFind !== "undefined" && activeNoteFind && activeNoteFind.widgetEl === el && typeof closeNoteFindBar === "function") {
        closeNoteFindBar(false);
      }
      if (el._collapseTimer) { clearTimeout(el._collapseTimer); el._collapseTimer = null; }
      el.classList.add("animating-collapse");
      void el.offsetHeight;
      el.classList.toggle("collapsed", w.collapsed);
      if (typeof redrawStrokes === "function") redrawStrokes();
      if (typeof renderConnections === "function") renderConnections();
      scheduleSave();
      el._collapseTimer = setTimeout(() => {
        el._collapseTimer = null;
        el.classList.remove("animating-collapse");
        if (typeof redrawStrokes === "function") redrawStrokes();
        if (typeof renderConnections === "function") renderConnections();
        if (document.documentElement.dataset.stylePack === "apple-glass" && window.NHLiquidGlass && window.NHLiquidGlass.syncAll) {
          window.NHLiquidGlass.syncAll();
        }
      }, 260);
    });

    settingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const existing = document.querySelector(".widget-settings-panel");
      if (existing && existing.dataset.widgetId === w.id) {
        closeAnyPopover();
        return;
      }
      openSettingsPanel(w, el, bgLayerEl, titlebar);
    });
    const spExtraSettingsBtn = el.querySelector(".sp-extra-settings-btn");
    if (spExtraSettingsBtn) {
      spExtraSettingsBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        extra.classList.remove("open");
        moreBtn.classList.remove("active");
        const existing = document.querySelector(".widget-settings-panel");
        if (existing && existing.dataset.widgetId === w.id) {
          closeAnyPopover();
          return;
        }
        openSettingsPanel(w, el, bgLayerEl, titlebar);
      });
    }

    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (w.locked) {
        showToast("Kilitli widget kapatılamaz.");
        return;
      }
      hideWidget(w.id);
    });
  }
