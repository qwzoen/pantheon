"use strict";
/* 13-blok-editor.js — Blok tabanlı metin editörü
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Blok tabanlı metin editörü (Notion mimarisi) ================= */
  const CALLOUT_PRESETS = [
    { icon: "💡", color: "#38BDF8", label: "Bilgi" },
    { icon: "⚠️", color: "#FACC15", label: "Uyarı" },
    { icon: "🔥", color: "#FF2E4D", label: "Önemli" },
    { icon: "✅", color: "#4ADE80", label: "Tamam" },
    { icon: "📌", color: "#A855F7", label: "Not" },
  ];

  const BLOCK_BG_COLORS = [
    { id: "", label: "Varsayılan", swatch: "transparent" },
    { id: "gray", label: "Gri", swatch: "rgba(148,163,184,0.32)" },
    { id: "red", label: "Kırmızı", swatch: "rgba(248,113,113,0.34)" },
    { id: "orange", label: "Turuncu", swatch: "rgba(251,146,60,0.34)" },
    { id: "yellow", label: "Sarı", swatch: "rgba(250,204,21,0.32)" },
    { id: "green", label: "Yeşil", swatch: "rgba(74,222,128,0.30)" },
    { id: "blue", label: "Mavi", swatch: "rgba(56,189,248,0.32)" },
    { id: "purple", label: "Mor", swatch: "rgba(168,85,247,0.34)" },
  ];

  const CODE_LANGS = ["KOD", "JS", "TS", "PY", "HTML", "CSS", "SQL", "BASH", "JSON", "MD"];

  const SLASH_COMMANDS = [
    { type: "paragraph", group: "Temel", icon: "¶", label: "Düz Metin", hint: "/metin", keys: "metin paragraf p text duz düz" },
    { type: "h1", group: "Temel", icon: "H1", label: "Büyük Başlık", hint: "# Boşluk", keys: "h1 baslik1 başlık1 buyuk büyük" },
    { type: "h2", group: "Temel", icon: "H2", label: "Orta Başlık", hint: "## Boşluk", keys: "h2 baslik2 başlık2 orta" },
    { type: "h3", group: "Temel", icon: "H3", label: "Küçük Başlık", hint: "### Boşluk", keys: "h3 baslik3 başlık3 kucuk küçük" },
    { type: "quote", group: "Temel", icon: "❝", label: "Alıntı", hint: '" Boşluk', keys: "quote alinti alıntı soz söz blockquote" },
    { type: "checkbox", group: "Listeler", icon: "☑", label: "Görev Kutusu", hint: "[] Boşluk", keys: "checkbox onay gorev görev todo kutu" },
    { type: "bulleted", group: "Listeler", icon: "•", label: "Madde Listesi", hint: "- Boşluk", keys: "bulleted madde liste ul" },
    { type: "numbered", group: "Listeler", icon: "1.", label: "Numaralı Liste", hint: "1. Boşluk", keys: "numbered numarali numaralı ol" },
    { type: "toggle", group: "Listeler", icon: "▸", label: "Açılır Liste", hint: "> Boşluk", keys: "toggle acilir açılır" },
    { type: "callout", group: "Araçlar", icon: "💡", label: "Vurgu Kutusu", hint: "! Boşluk", keys: "callout vurgu uyari uyarı bilgi not" },
    { type: "code", group: "Araçlar", icon: "</>", label: "Kod Bloğu", hint: "```", keys: "code kod komut terminal" },
    { type: "divider", group: "Araçlar", icon: "―", label: "Ayırıcı Çizgi", hint: "---", keys: "divider cizgi çizgi ayirici ayırıcı hr" },
    { type: "imageFile", group: "Araçlar", icon: "🖼", label: "Görsel Ekle", hint: "Ctrl+V", keys: "image gorsel görsel resim foto png jpg" },
  ];

  const BLOCK_TYPE_LABELS = {
    paragraph: "Metin",
    h1: "Başlık 1",
    h2: "Başlık 2",
    h3: "Başlık 3",
    checkbox: "Görev",
    bulleted: "Madde",
    numbered: "Numaralı",
    toggle: "Açılır",
    quote: "Alıntı",
    code: "Kod",
    callout: "Vurgu",
  };

  function makeBlock(type, overrides) {
    return Object.assign({
      id: uid("b"),
      type: type || "paragraph",
      html: "",
      checked: false,
      collapsed: false,
      calloutIcon: "💡",
      calloutColor: "#38BDF8",
      children: [],
      columns: null,
      colWidths: null,
      refId: null,
    }, overrides || {});
  }

  /* ================= Not İçi Geri Al / İleri Al (Ctrl+Z / Ctrl+Y) Geçmişi ================= */
  const NOTE_HISTORY_LIMIT = 40;

  function getCaretCharOffset(el) {
    if (!el) return null;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer)) return null;
    try {
      const pre = document.createRange();
      pre.selectNodeContents(el);
      pre.setEnd(range.startContainer, range.startOffset);
      return pre.toString().length;
    } catch (e) {
      return null;
    }
  }

  function pushNoteBlockHistory(w, activeBlockId, isTyping) {
    if (!w || !w.blocks) return;
    if (!Array.isArray(w._blockUndoStack)) w._blockUndoStack = [];
    if (!Array.isArray(w._blockRedoStack)) w._blockRedoStack = [];

    const now = Date.now();
    if (isTyping) {
      const sinceLastKey = w._lastTypingHistoryAt ? (now - w._lastTypingHistoryAt) : Infinity;
      const sinceLastSnap = w._lastTypingSnapAt ? (now - w._lastTypingSnapAt) : Infinity;
      if (sinceLastKey < 750 && sinceLastSnap < 2500) {
        w._lastTypingHistoryAt = now;
        return;
      }
      w._lastTypingHistoryAt = now;
      w._lastTypingSnapAt = now;
    } else {
      w._lastTypingHistoryAt = 0;
      w._lastTypingSnapAt = 0;
    }

    try {
      const blocksJson = JSON.stringify(w.blocks);
      const top = w._blockUndoStack[w._blockUndoStack.length - 1];
      if (top && top.blocksJson === blocksJson) return;
      const activeEl = document.activeElement;
      const activeEditable = activeEl && activeEl.classList && activeEl.classList.contains("block-editable") ? activeEl : null;
      const caretOffset = activeEditable ? getCaretCharOffset(activeEditable) : null;
      w._blockUndoStack.push({
        blocksJson: blocksJson,
        focusId: activeBlockId || null,
        caretOffset: caretOffset,
      });
      w._lastBlockHistoryStamp = Date.now();
      if (w._blockUndoStack.length > NOTE_HISTORY_LIMIT) w._blockUndoStack.shift();
      w._blockRedoStack = [];
    } catch (e) { /* yoksay */ }
  }

  function undoNoteBlocks(w, rootEl) {
    if (!w || !Array.isArray(w._blockUndoStack) || w._blockUndoStack.length === 0) return false;
    if (!Array.isArray(w._blockRedoStack)) w._blockRedoStack = [];
    try {
      const activeEl = document.activeElement;
      const curBlockItem = activeEl && activeEl.closest ? activeEl.closest(".block-item") : null;
      const curFocusId = curBlockItem ? curBlockItem.dataset.id : null;
      const curEditable = activeEl && activeEl.classList && activeEl.classList.contains("block-editable") ? activeEl : null;
      w._blockRedoStack.push({
        blocksJson: JSON.stringify(w.blocks),
        focusId: curFocusId,
        caretOffset: curEditable ? getCaretCharOffset(curEditable) : null,
      });
      const snap = w._blockUndoStack.pop();
      w.blocks = JSON.parse(snap.blocksJson);
      closeSlashMenu();
      closeMentionMenu();
      const targetRoot = rootEl || (getWidgetEl(w.id) && getWidgetEl(w.id).querySelector(".block-editor-root"));
      if (targetRoot) {
        rerenderBlockEditor(w, targetRoot);
        const focusId = snap.focusId || (w.blocks[0] && w.blocks[0].id);
        if (focusId) {
          if (typeof snap.caretOffset === "number") {
            focusBlockAtCharOffset(focusId, snap.caretOffset, targetRoot);
          } else {
            focusBlock(focusId, false, targetRoot);
          }
        }
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function redoNoteBlocks(w, rootEl) {
    if (!w || !Array.isArray(w._blockRedoStack) || w._blockRedoStack.length === 0) return false;
    if (!Array.isArray(w._blockUndoStack)) w._blockUndoStack = [];
    try {
      const activeEl = document.activeElement;
      const curBlockItem = activeEl && activeEl.closest ? activeEl.closest(".block-item") : null;
      const curFocusId = curBlockItem ? curBlockItem.dataset.id : null;
      const curEditable = activeEl && activeEl.classList && activeEl.classList.contains("block-editable") ? activeEl : null;
      w._blockUndoStack.push({
        blocksJson: JSON.stringify(w.blocks),
        focusId: curFocusId,
        caretOffset: curEditable ? getCaretCharOffset(curEditable) : null,
      });
      const snap = w._blockRedoStack.pop();
      w.blocks = JSON.parse(snap.blocksJson);
      closeSlashMenu();
      closeMentionMenu();
      const targetRoot = rootEl || (getWidgetEl(w.id) && getWidgetEl(w.id).querySelector(".block-editor-root"));
      if (targetRoot) {
        rerenderBlockEditor(w, targetRoot);
        const focusId = snap.focusId || (w.blocks[0] && w.blocks[0].id);
        if (focusId) {
          if (typeof snap.caretOffset === "number") {
            focusBlockAtCharOffset(focusId, snap.caretOffset, targetRoot);
          } else {
            focusBlock(focusId, false, targetRoot);
          }
        }
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  // Eski (ham HTML) notları bir kereliğine blok listesine çeviriyoruz.
  function migrateContentToBlocks(htmlContent) {
    if (!htmlContent) return [makeBlock("paragraph")];
    const temp = document.createElement("div");
    temp.innerHTML = htmlContent;
    const blocks = [];
    Array.from(temp.childNodes).forEach((node) => {
      if (node.nodeType === 3) {
        if (node.textContent.trim()) blocks.push(makeBlock("paragraph", { html: escapeHtml(node.textContent) }));
      } else if (node.classList && node.classList.contains("note-ref")) {
        blocks.push(makeBlock("noteref", { refId: node.dataset.refId }));
      } else {
        blocks.push(makeBlock("paragraph", { html: node.innerHTML !== undefined ? node.innerHTML : node.textContent }));
      }
    });
    return blocks.length ? blocks : [makeBlock("paragraph")];
  }

  function findBlockAndParent(blocks, id, parentArray) {
    parentArray = parentArray || blocks;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.id === id) return { block: b, parent: parentArray, index: i };
      if (b.type === "toggle" && b.children) {
        const found = findBlockAndParent(b.children, id, b.children);
        if (found) return found;
      }
      if (b.type === "row" && b.columns) {
        for (const col of b.columns) {
          const found = findBlockAndParent(col, id, col);
          if (found) return found;
        }
      }
    }
    return null;
  }

  function removeNoteRefFromBlocks(blocks, refId) {
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      if (b.type === "noteref" && b.refId === refId) { blocks.splice(i, 1); return true; }
      if (b.type === "toggle" && b.children && removeNoteRefFromBlocks(b.children, refId)) return true;
      if (b.type === "row" && b.columns) {
        for (const col of b.columns) if (removeNoteRefFromBlocks(col, refId)) return true;
      }
    }
    return false;
  }

  function cleanupRows(blocks) {
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      if (b.type === "row") {
        b.columns = b.columns.filter((col) => col.length > 0);
        if (b.columns.length === 0) { blocks.splice(i, 1); continue; }
        if (b.columns.length === 1) { blocks.splice(i, 1, ...b.columns[0]); continue; }
        b.columns.forEach((col) => cleanupRows(col));
      }
      if (b.type === "toggle" && b.children) cleanupRows(b.children);
    }
  }

  function renumberContainer(containerEl) {
    let n = 0;
    Array.from(containerEl.children).forEach((child) => {
      if (child.classList && child.classList.contains("block-type-numbered")) {
        n++;
        const numEl = child.querySelector(".block-number");
        if (numEl) numEl.textContent = n + ".";
      } else {
        n = 0;
      }
    });
    containerEl.querySelectorAll(".block-column, .block-children").forEach((sub) => renumberContainer(sub));
  }

  function rerenderBlockEditor(w, rootEl) {
    rootEl.innerHTML = "";
    w.blocks.forEach((b) => rootEl.appendChild(renderBlock(b, w, rootEl)));
    renumberContainer(rootEl);
    if (typeof activeNoteFind !== "undefined" && activeNoteFind && activeNoteFind.widgetEl && activeNoteFind.widgetEl.contains(rootEl)) {
      refreshNoteFindMatches(false);
    }
    scheduleSave();
  }

  function focusBlock(id, atStart, scopeRoot) {
    const scope = scopeRoot || document;
    const itemEl = scope.querySelector('.block-item[data-id="' + id + '"]');
    if (!itemEl) return;
    const el = itemEl.querySelector(".block-editable");
    if (!el) {
      const alt = itemEl.querySelector(".block-table-cell, .block-image-wrap, .block-divider-wrap");
      if (alt) alt.focus();
      return;
    }
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(!!atStart);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function rescueToggleChildren(block, w) {
    if (block && block.type === "toggle" && block.children && block.children.length) {
      const infoT = findBlockAndParent(w.blocks, block.id);
      if (infoT) {
        const kids = block.children.splice(0, block.children.length);
        infoT.parent.splice(infoT.index + 1, 0, ...kids);
      }
    }
  }

  /* ================= "/" (Slash) Komut Menüsü & Canlı Markdown Kısayolları ================= */
  let activeSlashState = null; // { menuEl, items, selectedIdx, block, w, rootEl, contentEl }

  function closeSlashMenu() {
    if (activeSlashState && activeSlashState.menuEl) {
      activeSlashState.menuEl.remove();
    }
    activeSlashState = null;
  }

  function applySlashCommandChoice(cmd, block, w, rootEl) {
    closeSlashMenu();
    if (cmd.type === "imageFile") {
      block.html = "";
      const curEd = rootEl && rootEl.querySelector('.block-item[data-id="' + block.id + '"] .block-editable');
      if (curEd) curEd.innerHTML = "";
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "image/*";
      inp.onchange = () => {
        const file = inp.files && inp.files[0];
        if (file && typeof fileToDataURL === "function") {
          fileToDataURL(file).then((dataUrl) => insertInlineImageBlock(block, w, rootEl, dataUrl));
        }
      };
      inp.click();
      return;
    }
    pushNoteBlockHistory(w, block.id, false);
    if (cmd.type !== "toggle") rescueToggleChildren(block, w);
    if (cmd.type === "divider") {
      block.type = "divider";
      block.html = "";
      const info = findBlockAndParent(w.blocks, block.id);
      let nextBlock = null;
      if (info) {
        nextBlock = makeBlock("paragraph", { html: "" });
        info.parent.splice(info.index + 1, 0, nextBlock);
      }
      rerenderBlockEditor(w, rootEl);
      if (nextBlock) focusBlock(nextBlock.id, true, rootEl);
      return;
    }
    block.type = cmd.type;
    block.html = "";
    if (cmd.type === "checkbox") block.checked = false;
    if (cmd.type === "toggle" && !block.children) block.children = [];
    if (cmd.type === "callout") {
      if (!block.calloutIcon) block.calloutIcon = "💡";
      if (!block.calloutColor) block.calloutColor = "#38BDF8";
    }
    rerenderBlockEditor(w, rootEl);
    focusBlock(block.id, true, rootEl);
  }

  function updateSlashMenu(contentEl, block, w, rootEl) {
    if (block.type === "code" || block.type === "divider") {
      closeSlashMenu();
      return;
    }
    const raw = (contentEl.textContent || "").replace(/\u00A0/g, " ");
    const match = raw.match(/^\/([a-zA-Z0-9ğüşıöçĞÜŞİÖÇ_-]*)$/);
    if (!match) {
      closeSlashMenu();
      return;
    }
    const query = (match[1] || "").toLocaleLowerCase("tr-TR");
    const filtered = SLASH_COMMANDS.filter((c) =>
      !query ||
      c.type.toLocaleLowerCase("tr-TR").includes(query) ||
      c.label.toLocaleLowerCase("tr-TR").includes(query) ||
      c.keys.toLocaleLowerCase("tr-TR").includes(query)
    );
    if (filtered.length === 0) {
      closeSlashMenu();
      return;
    }

    let menuEl = activeSlashState && activeSlashState.menuEl;
    if (!menuEl || !document.body.contains(menuEl)) {
      menuEl = document.createElement("div");
      menuEl.id = "slash-cmd-menu";
      menuEl.className = "popover slash-cmd-menu";
      menuEl._cleanup = () => { activeSlashState = null; };
      menuEl.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); });
      menuEl.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
      document.body.appendChild(menuEl);
    }

    const prevIdx = activeSlashState ? activeSlashState.selectedIdx : 0;
    const selectedIdx = Math.min(prevIdx, filtered.length - 1);

    activeSlashState = {
      menuEl,
      items: filtered,
      selectedIdx,
      block,
      w,
      rootEl,
      contentEl,
    };

    renderSlashMenuItems();

    const rect = contentEl.getBoundingClientRect();
    const menuRect = menuEl.getBoundingClientRect();
    let left = Math.min(rect.left, window.innerWidth - menuRect.width - 10);
    let top = rect.bottom + 6;
    if (top + menuRect.height > window.innerHeight - 10) {
      top = Math.max(10, rect.top - menuRect.height - 6);
    }
    menuEl.style.left = Math.max(10, left) + "px";
    menuEl.style.top = Math.max(10, top) + "px";
  }

  function renderSlashMenuItems() {
    if (!activeSlashState || !activeSlashState.menuEl) return;
    const { menuEl, items, selectedIdx, block, w, rootEl } = activeSlashState;
    let html = "";
    let lastGroup = null;
    items.forEach((c, idx) => {
      const grp = c.group || "Bloklar";
      if (grp !== lastGroup) {
        html += '<div class="scm-header">' + escapeHtml(grp) + '</div>';
        lastGroup = grp;
      }
      html +=
        '<button type="button" class="scm-item' + (idx === selectedIdx ? " active" : "") + '" data-idx="' + idx + '">' +
          '<span class="scm-icon">' + escapeHtml(c.icon) + '</span>' +
          '<span class="scm-label">' + escapeHtml(c.label) + '</span>' +
          '<span class="scm-hint">' + escapeHtml(c.hint) + '</span>' +
        '</button>';
    });
    menuEl.innerHTML = html;

    menuEl.querySelectorAll(".scm-item").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const idx = parseInt(btn.dataset.idx, 10) || 0;
        if (items[idx]) applySlashCommandChoice(items[idx], block, w, rootEl);
      });
    });

    const activeBtn = menuEl.querySelector(".scm-item.active");
    if (activeBtn && activeBtn.scrollIntoView) {
      activeBtn.scrollIntoView({ block: "nearest" });
    }
  }

  function stripLeadingCharsFromHtml(el, charCount) {
    const clone = el.cloneNode(true);
    let rem = charCount;
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT, null);
    let node;
    while (rem > 0 && (node = walker.nextNode())) {
      const len = (node.nodeValue || "").length;
      if (len <= rem) {
        node.nodeValue = "";
        rem -= len;
      } else {
        node.nodeValue = node.nodeValue.slice(rem);
        rem = 0;
      }
    }
    return clone.innerHTML;
  }

  function checkLiveMarkdownShortcut(contentEl, block, w, rootEl) {
    if (block.type !== "paragraph") return false;
    const raw = (contentEl.textContent || "").replace(/\u00A0/g, " ");

    // Ayırıcı çizgi: ---
    if (raw === "---") {
      closeSlashMenu();
      pushNoteBlockHistory(w, block.id, false);
      block.type = "divider";
      block.html = "";
      const info = findBlockAndParent(w.blocks, block.id);
      let nextBlock = null;
      if (info) {
        nextBlock = makeBlock("paragraph", { html: "" });
        info.parent.splice(info.index + 1, 0, nextBlock);
      }
      rerenderBlockEditor(w, rootEl);
      if (nextBlock) focusBlock(nextBlock.id, true, rootEl);
      return true;
    }

    // Kod bloğu: ```
    const codeMatch = raw.match(/^```\s*(.*)$/);
    if (codeMatch) {
      closeSlashMenu();
      pushNoteBlockHistory(w, block.id, false);
      block.type = "code";
      block.html = escapeHtml(codeMatch[1] || "");
      rerenderBlockEditor(w, rootEl);
      focusBlock(block.id, false, rootEl);
      return true;
    }

    const patterns = [
      { regex: /^(### )(.*)$/, type: "h3" },
      { regex: /^(## )(.*)$/, type: "h2" },
      { regex: /^(# )(.*)$/, type: "h1" },
      { regex: /^((?:-\s*)?\[([ xX]?)\] )(.*)$/, type: "checkbox", hasCheck: true },
      { regex: /^([-*] )(.*)$/, type: "bulleted" },
      { regex: /^(1\. )(.*)$/, type: "numbered" },
      { regex: /^(> )(.*)$/, type: "toggle" },
      { regex: /^((?:"|\|) )(.*)$/, type: "quote" },
      { regex: /^((?:!|::) )(.*)$/, type: "callout" },
    ];

    for (const p of patterns) {
      const m = raw.match(p.regex);
      if (m) {
        closeSlashMenu();
        pushNoteBlockHistory(w, block.id, false);
        block.type = p.type;
        if (p.hasCheck) {
          block.checked = (m[2] || "").toLowerCase() === "x";
        }
        block.html = stripLeadingCharsFromHtml(contentEl, m[1].length);
        if (p.type === "toggle" && !block.children) block.children = [];
        if (p.type === "callout") {
          if (!block.calloutIcon) block.calloutIcon = "💡";
          if (!block.calloutColor) block.calloutColor = "#38BDF8";
        }
        rerenderBlockEditor(w, rootEl);
        focusBlock(block.id, false, rootEl);
        return true;
      }
    }
    return false;
  }

  function splitBlockAtCursor(contentEl, block, w, rootEl) {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const range = sel.getRangeAt(0);

    // Boş liste veya özel blokta Enter'a basınca düz paragrafa dönüştür
    const isConvertibleOnEmptyEnter = (
      block.type === "numbered" ||
      block.type === "bulleted" ||
      block.type === "checkbox" ||
      block.type === "toggle" ||
      block.type === "callout" ||
      block.type === "quote"
    );
    const isEmpty = (contentEl.textContent || "").trim() === "";

    if (isConvertibleOnEmptyEnter && isEmpty) {
      pushNoteBlockHistory(w, block.id, false);
      rescueToggleChildren(block, w);
      block.type = "paragraph";
      block.html = "";
      contentEl.innerHTML = "";
      rerenderBlockEditor(w, rootEl);
      focusBlock(block.id, true, rootEl);
      return;
    }

    pushNoteBlockHistory(w, block.id, false);
    if (!range.collapsed) {
      range.deleteContents();
    }

    const afterRange = range.cloneRange();
    afterRange.setEnd(contentEl, contentEl.childNodes.length);
    const afterFragment = afterRange.extractContents();
    const afterDiv = document.createElement("div");
    afterDiv.appendChild(afterFragment);
    const afterHtml = afterDiv.innerHTML;
    block.html = contentEl.innerHTML;

    // Açık bir Toggle başlığında Enter'a basınca yeni satırı toggle'ın içine alt öğe olarak ekle
    if (block.type === "toggle" && !block.collapsed) {
      if (!Array.isArray(block.children)) block.children = [];
      const childBlock = makeBlock("paragraph", { html: afterHtml });
      block.children.unshift(childBlock);
      rerenderBlockEditor(w, rootEl);
      focusBlock(childBlock.id, true, rootEl);
      return;
    }

    const info = findBlockAndParent(w.blocks, block.id);
    if (!info) return;
    // Başlıklar (h1/h2/h3), kod ve callout bloklarından sonra Enter'a basınca yeni satır düz paragraf olarak başlar
    const newType = (block.type === "numbered" || block.type === "bulleted" || block.type === "checkbox") ? block.type : "paragraph";
    const newBlock = makeBlock(newType, { html: afterHtml, checked: false, indent: block.indent || 0 });
    info.parent.splice(info.index + 1, 0, newBlock);
    rerenderBlockEditor(w, rootEl);
    focusBlock(newBlock.id, true, rootEl);
  }

  function isCaretAtStartOfElement(el) {
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || !sel.rangeCount) return false;
    const range = sel.getRangeAt(0);
    const pre = range.cloneRange();
    pre.selectNodeContents(el);
    pre.setEnd(range.startContainer, range.startOffset);
    return pre.toString().length === 0;
  }

  function isCaretAtEndOfElement(el) {
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || !sel.rangeCount) return false;
    const range = sel.getRangeAt(0);
    const post = range.cloneRange();
    post.selectNodeContents(el);
    post.setStart(range.endContainer, range.endOffset);
    return post.toString().length === 0;
  }

  function focusBlockAtCharOffset(id, targetOffset, scopeRoot) {
    const scope = scopeRoot || document;
    const itemEl = scope.querySelector('.block-item[data-id="' + id + '"]');
    if (!itemEl) return;
    const el = itemEl.querySelector(".block-editable");
    if (!el) { focusBlock(id, false, scope); return; }
    el.focus();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    let remaining = targetOffset;
    let node = walker.nextNode();
    while (node) {
      const len = (node.nodeValue || "").length;
      if (remaining <= len) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
      remaining -= len;
      node = walker.nextNode();
    }
    focusBlock(id, false, scope);
  }

  function removeBlockAndFocusPrev(block, w, rootEl) {
    const isAtomicBlock = ["divider", "table", "image"].includes(block.type);

    // Paragraf ve atomik blok dışındaysa ilk Backspace'te içeriği koruyarak düz paragrafa çevir
    if (block.type !== "paragraph" && !isAtomicBlock) {
      pushNoteBlockHistory(w, block.id, false);
      rescueToggleChildren(block, w);
      block.type = "paragraph";
      rerenderBlockEditor(w, rootEl);
      focusBlock(block.id, true, rootEl);
      return;
    }

    const info = findBlockAndParent(w.blocks, block.id);
    if (!info) return;

    const isRootParent = info.parent === w.blocks;
    if (isRootParent && info.parent.length === 1) {
      if (isAtomicBlock) {
        pushNoteBlockHistory(w, block.id, false);
        block.type = "paragraph";
        block.html = "";
        delete block.rows;
        delete block.src;
        delete block.widthPct;
        delete block.caption;
        rerenderBlockEditor(w, rootEl);
        focusBlock(block.id, true, rootEl);
      }
      return;
    }

    const prevBlock = info.index > 0 ? info.parent[info.index - 1] : null;
    const nextBlock = info.index + 1 < info.parent.length ? info.parent[info.index + 1] : null;
    const cleanedHtml = (block.html || "").replace(/<br\s*\/?>/gi, "").trim();

    if (!isAtomicBlock && cleanedHtml) {
      // Satır doluysa ve üstte metin düzenlenebilir bir blok varsa üst satırın sonuna birleştir
      if (prevBlock && !["row", "noteref", "divider", "table", "image", "code"].includes(prevBlock.type)) {
        pushNoteBlockHistory(w, block.id, false);
        const prevEl = rootEl.querySelector('.block-item[data-id="' + prevBlock.id + '"] .block-editable');
        const joinOffset = prevEl ? (prevEl.textContent || "").length : 0;
        prevBlock.html = (prevBlock.html || "") + block.html;
        info.parent.splice(info.index, 1);
        cleanupRows(w.blocks);
        rerenderBlockEditor(w, rootEl);
        focusBlockAtCharOffset(prevBlock.id, joinOffset, rootEl);
        return;
      }
      // Dolu paragraf en üstteyse veya üstte birleştirilemez bir blok varsa paragrafı ASLA silme
      return;
    }

    pushNoteBlockHistory(w, block.id, false);
    info.parent.splice(info.index, 1);
    cleanupRows(w.blocks);
    if (!w.blocks.length) w.blocks.push(makeBlock("paragraph", { html: "" }));
    rerenderBlockEditor(w, rootEl);
    if (prevBlock) focusBlock(prevBlock.id, false, rootEl);
    else if (nextBlock) focusBlock(nextBlock.id, true, rootEl);
    else if (w.blocks[0]) focusBlock(w.blocks[0].id, true, rootEl);
  }

  function isNestableListType(type) {
    return type === "bulleted" || type === "numbered" || type === "checkbox";
  }

  function getNestedSubtreeCount(parent, index) {
    if (!Array.isArray(parent) || index < 0 || index >= parent.length) return 1;
    const base = parent[index];
    if (!base || !isNestableListType(base.type)) return 1;
    const baseIndent = base.indent || 0;
    let count = 1;
    while (index + count < parent.length) {
      const next = parent[index + count];
      if (!next || !isNestableListType(next.type)) break;
      if ((next.indent || 0) <= baseIndent) break;
      count++;
    }
    return count;
  }

  function cloneBlockWithNewIds(b) {
    const copy = JSON.parse(JSON.stringify(b));
    function reId(node) {
      if (!node || typeof node !== "object") return;
      node.id = uid("b");
      if (Array.isArray(node.children)) node.children.forEach(reId);
      if (Array.isArray(node.columns)) node.columns.forEach((col) => col.forEach(reId));
    }
    reId(copy);
    return copy;
  }

  function duplicateBlock(block, w, rootEl) {
    const info = findBlockAndParent(w.blocks, block.id);
    if (!info) return null;
    pushNoteBlockHistory(w, block.id, false);
    const subCount = getNestedSubtreeCount(info.parent, info.index);
    const originals = info.parent.slice(info.index, info.index + subCount);
    const clones = originals.map(cloneBlockWithNewIds);
    info.parent.splice(info.index + subCount, 0, ...clones);
    rerenderBlockEditor(w, rootEl);
    focusBlock(clones[0].id, false, rootEl);
    return clones[0];
  }

  function moveBlockStep(block, delta, w, rootEl) {
    const info = findBlockAndParent(w.blocks, block.id);
    if (!info) return false;
    const subCount = getNestedSubtreeCount(info.parent, info.index);
    if (delta < 0) {
      if (info.index <= 0) return false;
      // Üstteki girintili alt ağacın başına atla ki alt öğeleri üstünden ayırmasın
      let targetIdx = info.index - 1;
      const prevB = info.parent[targetIdx];
      if (prevB && isNestableListType(prevB.type) && (prevB.indent || 0) > 0) {
        const baseInd = prevB.indent || 0;
        while (targetIdx > 0) {
          const above = info.parent[targetIdx - 1];
          if (!above || !isNestableListType(above.type)) break;
          if ((above.indent || 0) < baseInd) {
            targetIdx--;
            if ((above.indent || 0) === 0) break;
          } else {
            targetIdx--;
          }
        }
      }
      pushNoteBlockHistory(w, block.id, false);
      const items = info.parent.splice(info.index, subCount);
      info.parent.splice(targetIdx, 0, ...items);
      rerenderBlockEditor(w, rootEl);
      focusBlock(block.id, false, rootEl);
      return true;
    } else if (delta > 0) {
      const nextIdx = info.index + subCount;
      if (nextIdx >= info.parent.length) return false;
      const nextSubCount = getNestedSubtreeCount(info.parent, nextIdx);
      pushNoteBlockHistory(w, block.id, false);
      const items = info.parent.splice(info.index, subCount);
      info.parent.splice(info.index + nextSubCount, 0, ...items);
      rerenderBlockEditor(w, rootEl);
      focusBlock(block.id, false, rootEl);
      return true;
    }
    return false;
  }

  /* ================= Çoklu Blok Seçimi (Multi-block Select) ================= */
  const multiSelState = {
    widgetId: null,
    rootEl: null,
    ids: new Set(),
    anchorId: null,
  };
  let multiBarEl = null;

  function getOrderedVisibleBlockIds(rootEl) {
    if (!rootEl) return [];
    return Array.from(rootEl.querySelectorAll(".block-item[data-id]")).map((el) => el.dataset.id);
  }

  function syncMultiSelectVisuals() {
    document.querySelectorAll(".block-item.is-multi-selected").forEach((el) => {
      if (!multiSelState.rootEl || !multiSelState.rootEl.contains(el) || !multiSelState.ids.has(el.dataset.id)) {
        el.classList.remove("is-multi-selected");
      }
    });
    if (multiSelState.rootEl && multiSelState.ids.size > 0) {
      multiSelState.ids.forEach((id) => {
        const el = multiSelState.rootEl.querySelector('.block-item[data-id="' + id + '"]');
        if (el) el.classList.add("is-multi-selected");
      });
      renderMultiSelectBar();
    } else {
      hideMultiSelectBar();
    }
  }

  function clearMultiBlockSelection() {
    multiSelState.ids.clear();
    multiSelState.anchorId = null;
    multiSelState.widgetId = null;
    multiSelState.rootEl = null;
    syncMultiSelectVisuals();
  }

  function toggleMultiBlockSelect(blockId, w, rootEl, rangeMode) {
    if (!w || !rootEl || !blockId) return;
    if (multiSelState.widgetId && multiSelState.widgetId !== w.id) {
      multiSelState.ids.clear();
      multiSelState.anchorId = null;
    }
    multiSelState.widgetId = w.id;
    multiSelState.rootEl = rootEl;
    if (rangeMode && multiSelState.anchorId) {
      const ordered = getOrderedVisibleBlockIds(rootEl);
      const aIdx = ordered.indexOf(multiSelState.anchorId);
      const bIdx = ordered.indexOf(blockId);
      if (aIdx >= 0 && bIdx >= 0) {
        const start = Math.min(aIdx, bIdx);
        const end = Math.max(aIdx, bIdx);
        multiSelState.ids.clear();
        for (let i = start; i <= end; i++) multiSelState.ids.add(ordered[i]);
      } else {
        multiSelState.ids.add(blockId);
      }
    } else {
      if (multiSelState.ids.has(blockId)) {
        multiSelState.ids.delete(blockId);
      } else {
        multiSelState.ids.add(blockId);
        multiSelState.anchorId = blockId;
      }
    }
    if (multiSelState.ids.size === 0) {
      clearMultiBlockSelection();
    } else {
      syncMultiSelectVisuals();
    }
  }

  function getSelectedBlocksInOrder(w, rootEl) {
    if (!w || !multiSelState.ids.size) return [];
    const ordered = getOrderedVisibleBlockIds(rootEl);
    const ids = ordered.filter((id) => multiSelState.ids.has(id));
    return ids.length ? ids : Array.from(multiSelState.ids);
  }

  function filterTopLevelSelectedIds(w, ids) {
    if (!ids || ids.length <= 1) return ids || [];
    const idSet = new Set(ids);
    const hasSelectedAncestor = (blocks, targetId, ancestorHit) => {
      for (const b of blocks || []) {
        if (!b) continue;
        if (b.id === targetId) return ancestorHit;
        const nextHit = ancestorHit || idSet.has(b.id);
        if (Array.isArray(b.children) && hasSelectedAncestor(b.children, targetId, nextHit)) return true;
        if (Array.isArray(b.columns)) {
          for (const col of b.columns) {
            if (hasSelectedAncestor(col, targetId, nextHit)) return true;
          }
        }
      }
      return false;
    };
    return ids.filter((id) => !hasSelectedAncestor(w.blocks, id, false));
  }

  function deleteSelectedBlocks(w, rootEl) {
    const ids = filterTopLevelSelectedIds(w, getSelectedBlocksInOrder(w, rootEl));
    if (!ids.length) return false;
    pushNoteBlockHistory(w, ids[0], false);
    ids.forEach((id) => {
      const info = findBlockAndParent(w.blocks, id);
      if (info) info.parent.splice(info.index, 1);
    });
    cleanupRows(w.blocks);
    if (!w.blocks.length) w.blocks.push(makeBlock("paragraph", { html: "" }));
    clearMultiBlockSelection();
    rerenderBlockEditor(w, rootEl);
    if (w.blocks[0]) focusBlock(w.blocks[0].id, true, rootEl);
    return true;
  }

  function duplicateSelectedBlocks(w, rootEl) {
    const ids = filterTopLevelSelectedIds(w, getSelectedBlocksInOrder(w, rootEl));
    if (!ids.length) return false;
    pushNoteBlockHistory(w, ids[0], false);
    const lastId = ids[ids.length - 1];
    const lastInfo = findBlockAndParent(w.blocks, lastId);
    if (!lastInfo) return false;
    const clones = [];
    ids.forEach((id) => {
      const info = findBlockAndParent(w.blocks, id);
      if (info) clones.push(cloneBlockWithNewIds(info.block));
    });
    lastInfo.parent.splice(lastInfo.index + 1, 0, ...clones);
    multiSelState.ids = new Set(clones.map((c) => c.id));
    multiSelState.anchorId = clones[0] ? clones[0].id : null;
    rerenderBlockEditor(w, rootEl);
    syncMultiSelectVisuals();
    return true;
  }

  function applyColorToSelectedBlocks(w, rootEl, colorKey) {
    const ids = getSelectedBlocksInOrder(w, rootEl);
    if (!ids.length) return false;
    pushNoteBlockHistory(w, ids[0], false);
    ids.forEach((id) => {
      const info = findBlockAndParent(w.blocks, id);
      if (info) {
        if (colorKey) info.block.bgColor = colorKey;
        else delete info.block.bgColor;
      }
    });
    rerenderBlockEditor(w, rootEl);
    syncMultiSelectVisuals();
    return true;
  }

  function hideMultiSelectBar() {
    if (multiBarEl) multiBarEl.classList.remove("open");
  }

  function renderMultiSelectBar() {
    if (!multiSelState.rootEl || !multiSelState.ids.size) {
      hideMultiSelectBar();
      return;
    }
    const w = typeof getWidgetById === "function" ? getWidgetById(multiSelState.widgetId) : null;
    if (!w) { clearMultiBlockSelection(); return; }
    if (!multiBarEl || !document.body.contains(multiBarEl)) {
      multiBarEl = document.createElement("div");
      multiBarEl.className = "nh-multi-select-bar";
      document.body.appendChild(multiBarEl);
    }
    let swatches = "";
    BLOCK_BG_COLORS.slice(0, 6).forEach((c) => {
      swatches += '<button type="button" class="msb-sw" data-bg="' + c.id + '" title="' + c.label + '" style="--sw-bg:' + (c.swatch || "transparent") + '">' + (c.id ? "" : "∅") + "</button>";
    });
    multiBarEl.innerHTML =
      '<span class="msb-count">' + multiSelState.ids.size + " blok</span>" +
      '<span class="msb-sep"></span>' +
      '<button type="button" class="msb-btn" data-act="dup" title="Çoğalt (Ctrl+D)">Çoğalt</button>' +
      '<span class="msb-sep"></span>' +
      '<span class="msb-colors">' + swatches + "</span>" +
      '<span class="msb-sep"></span>' +
      '<button type="button" class="msb-btn danger" data-act="del" title="Sil (Del)">Sil</button>' +
      '<button type="button" class="msb-btn" data-act="clear" title="Seçimi Kapat (Esc)">✕</button>';

    multiBarEl.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("mousedown", (ev) => { ev.preventDefault(); ev.stopPropagation(); });
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (btn.dataset.act === "dup") duplicateSelectedBlocks(w, multiSelState.rootEl);
        else if (btn.dataset.act === "del") deleteSelectedBlocks(w, multiSelState.rootEl);
        else if (btn.dataset.act === "clear") clearMultiBlockSelection();
        else if (btn.dataset.bg !== undefined) applyColorToSelectedBlocks(w, multiSelState.rootEl, btn.dataset.bg);
      });
    });

    const rect = multiSelState.rootEl.getBoundingClientRect();
    multiBarEl.classList.add("open");
    const bw = multiBarEl.offsetWidth || 320;
    const left = Math.max(10, Math.min(window.innerWidth - bw - 10, rect.left + (rect.width - bw) / 2));
    const top = Math.min(window.innerHeight - 48, Math.max(12, rect.bottom - 42));
    multiBarEl.style.left = left + "px";
    multiBarEl.style.top = top + "px";
  }

  document.addEventListener("keydown", (e) => {
    if (!multiSelState.ids.size || !multiSelState.widgetId) return;
    const w = typeof getWidgetById === "function" ? getWidgetById(multiSelState.widgetId) : null;
    if (!w || !multiSelState.rootEl) { clearMultiBlockSelection(); return; }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      clearMultiBlockSelection();
    } else if (e.key === "Delete" || (e.key === "Backspace" && (!document.activeElement || !document.activeElement.isContentEditable))) {
      e.preventDefault();
      e.stopPropagation();
      deleteSelectedBlocks(w, multiSelState.rootEl);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
      e.preventDefault();
      e.stopPropagation();
      duplicateSelectedBlocks(w, multiSelState.rootEl);
    }
  });

  function checkInlineMarkdownOnSpace(contentEl, block, w) {
    if (!contentEl || block.type === "code") return false;
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || !sel.rangeCount) return false;
    const range = sel.getRangeAt(0);
    if (range.startContainer.nodeType !== 3) return false;
    const textNode = range.startContainer;
    const offset = range.startOffset;
    const before = (textNode.nodeValue || "").slice(0, offset);
    if (!before.endsWith(" ") && !before.endsWith("\u00A0")) return false;
    const trimmedBefore = before.slice(0, -1);
    const rules = [
      { re: /\*\*([^*\n]+)\*\*$/, tag: "b" },
      { re: /~~([^~\n]+)~~$/, tag: "s" },
      { re: /`([^`\n]+)`$/, tag: "code", cls: "inline-code" },
    ];
    for (const r of rules) {
      const m = trimmedBefore.match(r.re);
      if (!m) continue;
      const fullLen = m[0].length + 1;
      const startPos = offset - fullLen;
      if (startPos < 0) continue;
      pushNoteBlockHistory(w, block.id, false);
      const afterText = (textNode.nodeValue || "").slice(offset);
      const prefixText = (textNode.nodeValue || "").slice(0, startPos);
      const el = document.createElement(r.tag);
      if (r.cls) el.className = r.cls;
      el.textContent = m[1];
      const spaceNode = document.createTextNode("\u00A0" + afterText);
      const parent = textNode.parentNode;
      if (!parent) return false;
      if (prefixText) {
        textNode.nodeValue = prefixText;
        parent.insertBefore(el, textNode.nextSibling);
        parent.insertBefore(spaceNode, el.nextSibling);
      } else {
        parent.insertBefore(el, textNode);
        parent.insertBefore(spaceNode, textNode);
        textNode.remove();
      }
      const nr = document.createRange();
      nr.setStart(spaceNode, 1);
      nr.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nr);
      block.html = contentEl.innerHTML;
      scheduleSave();
      return true;
    }
    return false;
  }

  function wireBlockKeydown(contentEl, block, w, rootEl) {
    contentEl.addEventListener("keydown", (e) => {
      // Not içi Ctrl+Z / Ctrl+Y / Ctrl+D (Blok Çoğalt) / Ctrl+Alt+0..9 (Dönüştür)
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === "z" && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          undoNoteBlocks(w, rootEl);
          return;
        }
        if (k === "y" || (k === "z" && e.shiftKey)) {
          e.preventDefault();
          e.stopPropagation();
          redoNoteBlocks(w, rootEl);
          return;
        }
        if (k === "d" && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          duplicateBlock(block, w, rootEl);
          return;
        }
        if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          e.preventDefault();
          e.stopPropagation();
          moveBlockStep(block, e.key === "ArrowUp" ? -1 : 1, w, rootEl);
          return;
        }
      }

      // Alt+Yukarı / Alt+Aşağı ile bloğu anında taşı
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault();
        e.stopPropagation();
        moveBlockStep(block, e.key === "ArrowUp" ? -1 : 1, w, rootEl);
        return;
      }

      // Notion hızlı blok dönüşümü: Ctrl+Alt+0..9
      if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey) {
        const quickMap = {
          "0": "paragraph", "1": "h1", "2": "h2", "3": "h3",
          "4": "checkbox", "5": "bulleted", "6": "numbered",
          "7": "toggle", "8": "code", "9": "quote",
        };
        if (quickMap[e.key]) {
          e.preventDefault();
          e.stopPropagation();
          convertBlockType(block, quickMap[e.key], w, rootEl);
          return;
        }
      }

      // Mention (@ / [[) menüsü açıkken yön tuşları, Enter, Tab ve Escape kontrolü
      if (activeMentionState && activeMentionState.block.id === block.id) {
        if (!activeMentionState.menuEl || !activeMentionState.menuEl.isConnected) {
          activeMentionState = null;
        } else {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          activeMentionState.selectedIdx = (activeMentionState.selectedIdx + 1) % activeMentionState.items.length;
          renderMentionMenuItems();
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          activeMentionState.selectedIdx = (activeMentionState.selectedIdx - 1 + activeMentionState.items.length) % activeMentionState.items.length;
          renderMentionMenuItems();
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          const chosen = activeMentionState.items[activeMentionState.selectedIdx];
          if (chosen) applyMentionChoice(chosen);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeMentionMenu();
          return;
        }
        }
      }

      // Slash menüsü açıkken yön tuşları, Enter, Tab ve Escape kontrolü
      if (activeSlashState && activeSlashState.block.id === block.id) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          activeSlashState.selectedIdx = (activeSlashState.selectedIdx + 1) % activeSlashState.items.length;
          renderSlashMenuItems();
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          activeSlashState.selectedIdx = (activeSlashState.selectedIdx - 1 + activeSlashState.items.length) % activeSlashState.items.length;
          renderSlashMenuItems();
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          const chosen = activeSlashState.items[activeSlashState.selectedIdx];
          if (chosen) applySlashCommandChoice(chosen, block, w, rootEl);
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeSlashMenu();
          return;
        }
      }

      // Kod bloğu içi özel klavye davranışı:
      // Tab -> 2 boşluk; Shift+Enter -> aşağıya yeni paragraf bloğu aç; normal Enter -> kod içinde alt satır
      if (block.type === "code") {
        if (e.key === "Tab") {
          e.preventDefault();
          pushNoteBlockHistory(w, block.id, true);
          document.execCommand("insertText", false, "  ");
          block.html = contentEl.innerHTML;
          scheduleSave();
          return;
        }
        if (e.key === "Enter" && (e.shiftKey || e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          pushNoteBlockHistory(w, block.id, false);
          const info = findBlockAndParent(w.blocks, block.id);
          if (info) {
            const newBlock = makeBlock("paragraph", { html: "" });
            info.parent.splice(info.index + 1, 0, newBlock);
            rerenderBlockEditor(w, rootEl);
            focusBlock(newBlock.id, true);
          }
          return;
        }
        if (e.key === "Enter" && !e.shiftKey) {
          // Kod bloğunun içinde yeni satır
          return;
        }
      }

      // Liste / görev / paragraf / alıntı bloklarında Tab / Shift+Tab ile girintileme
      if (e.key === "Tab" && block.type !== "code") {
        if (["bulleted", "numbered", "checkbox", "paragraph", "quote"].includes(block.type)) {
          e.preventDefault();
          pushNoteBlockHistory(w, block.id, false);
          const cur = Math.max(0, Number(block.indent) || 0);
          block.indent = e.shiftKey ? Math.max(0, cur - 1) : Math.min(3, cur + 1);
          const itemEl = contentEl.closest(".block-item");
          if (itemEl) itemEl.style.paddingLeft = (block.indent * 18) + "px";
          scheduleSave();
          return;
        }
      }

      // Yukarı / Aşağı ok tuşlarıyla görünür bloklar arası pürüzsüz imleç geçişi
      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const editables = Array.from(rootEl.querySelectorAll(".block-editable")).filter((el) =>
          el.offsetParent !== null && !el.closest(".block-children.collapsed")
        );
        const curIdx = editables.indexOf(contentEl);
        if (e.key === "ArrowUp" && curIdx > 0 && isCaretAtStartOfElement(contentEl)) {
          e.preventDefault();
          const prevEditable = editables[curIdx - 1];
          const prevItem = prevEditable.closest(".block-item");
          if (prevItem && prevItem.dataset.id) focusBlock(prevItem.dataset.id, false, rootEl);
          return;
        }
        if (e.key === "ArrowDown" && curIdx !== -1 && curIdx < editables.length - 1 && isCaretAtEndOfElement(contentEl)) {
          e.preventDefault();
          const nextEditable = editables[curIdx + 1];
          const nextItem = nextEditable.closest(".block-item");
          if (nextItem && nextItem.dataset.id) focusBlock(nextItem.dataset.id, true, rootEl);
          return;
        }
      }

      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        splitBlockAtCursor(contentEl, block, w, rootEl);
      } else if (e.key === "Backspace") {
        if (isCaretAtStartOfElement(contentEl)) {
          e.preventDefault();
          closeSlashMenu();
          removeBlockAndFocusPrev(block, w, rootEl);
        }
      }
    });
  }

  function getDropZone(targetEl, x, y, dragStartX) {
    const rect = targetEl.getBoundingClientRect();
    const relX = (x - rect.left) / rect.width;
    const relY = (y - rect.top) / rect.height;
    const movedHoriz = typeof dragStartX === "number" ? Math.abs(x - dragStartX) > 28 : true;
    if (movedHoriz && relX < 0.14) return "left";
    if (relX > 0.84) return "right";
    if (targetEl.classList.contains("block-type-toggle") && relY >= 0.28 && relY <= 0.72) {
      return "inside";
    }
    return relY < 0.5 ? "before" : "after";
  }

  function findRowContainingBlock(blocks, id) {
    for (const b of blocks || []) {
      if (b.type === "row" && Array.isArray(b.columns)) {
        for (let c = 0; c < b.columns.length; c++) {
          if (b.columns[c].some((cb) => cb.id === id)) return { row: b, colIdx: c };
        }
      }
      if (b.type === "toggle" && b.children) {
        const hit = findRowContainingBlock(b.children, id);
        if (hit) return hit;
      }
    }
    return null;
  }

  function moveBlockTo(w, draggedIdOrIds, targetId, zone) {
    const draggedIds = Array.isArray(draggedIdOrIds) ? draggedIdOrIds.slice() : [draggedIdOrIds];
    if (!draggedIds.length || draggedIds.includes(targetId)) return;

    // Extract dragged blocks (and if single list item, include its indented subtree!)
    const extracted = [];
    if (draggedIds.length === 1) {
      const dragInfo = findBlockAndParent(w.blocks, draggedIds[0]);
      if (!dragInfo) return;
      const subCount = getNestedSubtreeCount(dragInfo.parent, dragInfo.index);
      const subIds = dragInfo.parent.slice(dragInfo.index, dragInfo.index + subCount).map((x) => x.id);
      if (subIds.includes(targetId)) return;
      extracted.push(...dragInfo.parent.splice(dragInfo.index, subCount));
    } else {
      draggedIds.forEach((id) => {
        const info = findBlockAndParent(w.blocks, id);
        if (info) extracted.push(info.parent.splice(info.index, 1)[0]);
      });
    }
    if (!extracted.length) return;

    const targetInfo = findBlockAndParent(w.blocks, targetId);
    if (!targetInfo) {
      w.blocks.push(...extracted);
      return;
    }

    if (zone === "inside" && targetInfo.block && targetInfo.block.type === "toggle") {
      if (!Array.isArray(targetInfo.block.children)) targetInfo.block.children = [];
      targetInfo.block.children.push(...extracted);
      targetInfo.block.collapsed = false;
      return;
    }

    if (zone === "before") {
      targetInfo.parent.splice(targetInfo.index, 0, ...extracted);
    } else if (zone === "after") {
      targetInfo.parent.splice(targetInfo.index + 1, 0, ...extracted);
    } else {
      const parentRowHit = findRowContainingBlock(w.blocks, targetId);
      if (parentRowHit) {
        const nonEmptyCols = parentRowHit.row.columns.filter((c) => c.length > 0);
        if (nonEmptyCols.length < 3) {
          parentRowHit.row.columns = nonEmptyCols;
          const newTargetColIdx = parentRowHit.row.columns.findIndex((c) => c.some((cb) => cb.id === targetId));
          const insertColIdx = zone === "left" ? Math.max(0, newTargetColIdx) : Math.max(0, newTargetColIdx) + 1;
          parentRowHit.row.columns.splice(insertColIdx, 0, extracted);
          parentRowHit.row.colWidths = parentRowHit.row.columns.map(() => 100 / parentRowHit.row.columns.length);
          return;
        }
        // 3 sütun doluysa iç içe row oluşturmak yerine hedef bloğun altına/üstüne yerleştir
        targetInfo.parent.splice(zone === "left" ? targetInfo.index : targetInfo.index + 1, 0, ...extracted);
        return;
      }
      const target = targetInfo.block;
      if (target.type === "row") {
        if (zone === "left") target.columns.unshift(extracted); else target.columns.push(extracted);
        target.colWidths = target.columns.map(() => 100 / target.columns.length);
      } else {
        const newRow = makeBlock("row", { columns: zone === "left" ? [extracted, [target]] : [[target], extracted] });
        targetInfo.parent.splice(targetInfo.index, 1, newRow);
      }
    }
  }

  function startBlockDrag(block, w, rootEl, e) {
    let lastTarget = null, lastZone = null;
    const dragStartX = e.clientX;
    const isMultiDrag = multiSelState.widgetId === w.id && multiSelState.ids.size > 1 && multiSelState.ids.has(block.id);
    const dragIds = isMultiDrag ? getSelectedBlocksInOrder(w, rootEl) : [block.id];
    const draggingItems = dragIds.map((id) => rootEl.querySelector('.block-item[data-id="' + id + '"]')).filter(Boolean);
    draggingItems.forEach((it) => it.classList.add("is-dragging"));

    if (e.target && e.target.setPointerCapture) {
      try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* yoksay */ }
    }

    function clearHighlights() {
      rootEl.querySelectorAll(".drop-target-before,.drop-target-after,.drop-target-left,.drop-target-right,.drop-target-inside").forEach((x) =>
        x.classList.remove("drop-target-before", "drop-target-after", "drop-target-left", "drop-target-right", "drop-target-inside")
      );
    }
    function onMove(ev) {
      clearHighlights();
      const under = document.elementFromPoint(ev.clientX, ev.clientY);
      const targetItem = under ? under.closest(".block-item") : null;
      if (!targetItem || !rootEl.contains(targetItem) || dragIds.includes(targetItem.dataset.id) || draggingItems.some((it) => it.contains(targetItem))) {
        lastTarget = null;
        lastZone = null;
        return;
      }
      const zone = getDropZone(targetItem, ev.clientX, ev.clientY, dragStartX);
      lastTarget = targetItem.dataset.id;
      lastZone = zone;
      targetItem.classList.add("drop-target-" + zone);
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      draggingItems.forEach((it) => it.classList.remove("is-dragging"));
      clearHighlights();
      if (lastTarget && lastZone) {
        pushNoteBlockHistory(w, block.id, false);
        moveBlockTo(w, dragIds.length > 1 ? dragIds : block.id, lastTarget, lastZone);
        cleanupRows(w.blocks);
        rerenderBlockEditor(w, rootEl);
        if (isMultiDrag) syncMultiSelectVisuals();
      }
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  function restoreSelection(contentEl, savedRange, skipFocus) {
    if (!skipFocus) contentEl.focus();
    const sel = window.getSelection();
    sel.removeAllRanges();
    if (savedRange) { try { sel.addRange(savedRange); } catch (e) { /* eski seçim artık geçerli değil */ } }
  }

  function wrapAsSpoiler(contentEl) {
    const sel = window.getSelection();
    if (sel.rangeCount && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      const ancEl = range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
      const existingSpoiler = ancEl && ancEl.closest ? ancEl.closest(".spoiler-text") : null;
      if (existingSpoiler && contentEl.contains(existingSpoiler)) {
        const textNode = document.createTextNode(existingSpoiler.textContent || "");
        existingSpoiler.replaceWith(textNode);
        sel.removeAllRanges();
        return;
      }
      try {
        const span = document.createElement("span");
        span.className = "spoiler-text";
        range.surroundContents(span);
        sel.removeAllRanges();
      } catch (err) {
        try {
          const frag = range.extractContents();
          const span = document.createElement("span");
          span.className = "spoiler-text";
          span.appendChild(frag);
          range.insertNode(span);
          sel.removeAllRanges();
        } catch (err2) {
          const plain = sel.toString() || "sansürlü metin";
          document.execCommand("insertHTML", false, '<span class="spoiler-text">' + escapeHtml(plain) + "</span>");
        }
      }
    } else {
      document.execCommand("insertHTML", false, '<span class="spoiler-text">sansürlü metin</span>');
    }
  }

  function convertBlockType(block, newType, w, rootEl) {
    pushNoteBlockHistory(w, block.id, false);
    if (newType !== "toggle") rescueToggleChildren(block, w);
    if (newType === "divider") {
      const info = findBlockAndParent(w.blocks, block.id);
      if ((block.html || "").replace(/<br\s*\/?>/gi, "").trim() === "") {
        block.type = "divider";
        block.html = "";
        let nextB = null;
        if (info) {
          nextB = makeBlock("paragraph", { html: "" });
          info.parent.splice(info.index + 1, 0, nextB);
        }
        rerenderBlockEditor(w, rootEl);
        if (nextB) focusBlock(nextB.id, true, rootEl);
      } else if (info) {
        const divB = makeBlock("divider", { html: "" });
        info.parent.splice(info.index + 1, 0, divB);
        rerenderBlockEditor(w, rootEl);
      }
      return;
    }
    block.type = newType;
    if (newType === "toggle" && !block.children) block.children = [];
    if (newType === "callout") {
      if (!block.calloutIcon) block.calloutIcon = "💡";
      if (!block.calloutColor) block.calloutColor = "#38BDF8";
    }
    scheduleSave();
    rerenderBlockEditor(w, rootEl);
    focusBlock(block.id, false, rootEl);
  }

  function toggleInlineCode(contentEl) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    const ancEl = range.commonAncestorContainer.nodeType === 1
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
    const existingCode = ancEl && ancEl.closest ? ancEl.closest("code.inline-code, code") : null;
    if (existingCode && contentEl.contains(existingCode)) {
      const textNode = document.createTextNode(existingCode.textContent || "");
      existingCode.replaceWith(textNode);
      const r = document.createRange();
      r.selectNodeContents(textNode);
      sel.removeAllRanges();
      sel.addRange(r);
      return;
    }
    try {
      const code = document.createElement("code");
      code.className = "inline-code";
      const frag = range.extractContents();
      code.appendChild(frag);
      range.insertNode(code);
      const r = document.createRange();
      r.selectNodeContents(code);
      sel.removeAllRanges();
      sel.addRange(r);
    } catch (err) {
      const plain = sel.toString();
      if (plain) document.execCommand("insertHTML", false, '<code class="inline-code">' + escapeHtml(plain) + "</code>");
    }
  }

  function insertTableBlock(afterBlock, w, rootEl) {
    pushNoteBlockHistory(w, afterBlock ? afterBlock.id : null, false);
    const tbl = makeBlock("table", {
      rows: [
        ["Başlık 1", "Başlık 2", "Başlık 3"],
        ["", "", ""],
      ],
    });
    const info = afterBlock ? findBlockAndParent(w.blocks, afterBlock.id) : null;
    if (info && afterBlock.type === "paragraph" && !(afterBlock.html || "").replace(/<br\s*\/?>/gi, "").trim()) {
      info.parent.splice(info.index, 1, tbl);
      if (info.index === info.parent.length - 1) {
        info.parent.splice(info.index + 1, 0, makeBlock("paragraph", { html: "" }));
      }
    } else if (info) {
      info.parent.splice(info.index + 1, 0, tbl);
      if (info.index + 1 === info.parent.length - 1) {
        info.parent.splice(info.index + 2, 0, makeBlock("paragraph", { html: "" }));
      }
    } else {
      w.blocks.push(tbl, makeBlock("paragraph", { html: "" }));
    }
    rerenderBlockEditor(w, rootEl);
    scheduleSave();
    requestAnimationFrame(() => {
      const firstCell = rootEl.querySelector('.block-item[data-id="' + tbl.id + '"] .block-table-cell');
      if (firstCell) {
        firstCell.focus();
        const r = document.createRange();
        r.selectNodeContents(firstCell);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
      }
    });
  }

  function insertInlineImageBlock(afterBlock, w, rootEl, dataUrl) {
    pushNoteBlockHistory(w, afterBlock ? afterBlock.id : null, false);
    const imgB = makeBlock("image", {
      src: dataUrl,
      widthPct: 100,
      caption: "",
    });
    const info = afterBlock ? findBlockAndParent(w.blocks, afterBlock.id) : null;
    let nextFocusId = null;
    if (info && afterBlock.type === "paragraph" && !(afterBlock.html || "").replace(/<br\s*\/?>/gi, "").trim()) {
      info.parent.splice(info.index, 1, imgB);
      if (info.index === info.parent.length - 1) {
        const nb = makeBlock("paragraph", { html: "" });
        info.parent.splice(info.index + 1, 0, nb);
        nextFocusId = nb.id;
      }
    } else if (info) {
      info.parent.splice(info.index + 1, 0, imgB);
      if (info.index + 1 === info.parent.length - 1) {
        const nb = makeBlock("paragraph", { html: "" });
        info.parent.splice(info.index + 2, 0, nb);
        nextFocusId = nb.id;
      }
    } else {
      const nb = makeBlock("paragraph", { html: "" });
      w.blocks.push(imgB, nb);
      nextFocusId = nb.id;
    }
    rerenderBlockEditor(w, rootEl);
    scheduleSave();
    if (nextFocusId) focusBlock(nextFocusId, true);
    showToast("Görsel not içine eklendi");
  }

  async function applyFormatCommand(cmd, contentEl, block, w, rootEl, savedRange) {
    switch (cmd) {
      case "bold":
        pushNoteBlockHistory(w, block.id, false);
        document.execCommand("bold");
        break;
      case "italic":
        pushNoteBlockHistory(w, block.id, false);
        document.execCommand("italic");
        break;
      case "underline":
        pushNoteBlockHistory(w, block.id, false);
        document.execCommand("underline");
        break;
      case "strike":
        pushNoteBlockHistory(w, block.id, false);
        document.execCommand("strikeThrough");
        break;
      case "inlineCode":
        pushNoteBlockHistory(w, block.id, false);
        toggleInlineCode(contentEl);
        break;
      case "highlight":
        pushNoteBlockHistory(w, block.id, false);
        document.execCommand("hiliteColor", false, "#ffe66d80");
        break;
      case "link": {
        const currentRange = savedRange || (window.getSelection().rangeCount ? window.getSelection().getRangeAt(0).cloneRange() : null);
        const rawUrl = await nhPrompt({
          title: "Bağlantı Ekle",
          message: "Link adresi:",
          defaultValue: "https://",
          confirmText: "Ekle"
        });
        const trimmed = (rawUrl || "").trim();
        if (trimmed && trimmed !== "https://") {
          if (/^\s*(javascript|data|vbscript):/i.test(trimmed)) {
            showToast("Güvenli olmayan bağlantı engellendi");
            break;
          }
          const safeUrl = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : ("https://" + trimmed);
          pushNoteBlockHistory(w, block.id, false);
          restoreSelection(contentEl, currentRange);
          const selNow = window.getSelection();
          if (!selNow || selNow.isCollapsed) {
            document.execCommand("insertHTML", false, '<a href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener">' + escapeHtml(trimmed) + "</a>");
          } else {
            document.execCommand("createLink", false, safeUrl);
          }
        }
        break;
      }
      case "clearFormat": {
        pushNoteBlockHistory(w, block.id, false);
        const selNow = window.getSelection();
        if (selNow && !selNow.isCollapsed) {
          const plain = selNow.toString();
          document.execCommand("insertText", false, plain);
        } else {
          contentEl.textContent = contentEl.textContent || "";
        }
        break;
      }
      case "spoiler":
        pushNoteBlockHistory(w, block.id, false);
        wrapAsSpoiler(contentEl);
        break;
      case "insertTable":
        insertTableBlock(block, w, rootEl);
        return;
      case "insertImageFile": {
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "image/*";
        inp.onchange = () => {
          const file = inp.files && inp.files[0];
          if (file && typeof fileToDataURL === "function") {
            fileToDataURL(file).then((dataUrl) => insertInlineImageBlock(block, w, rootEl, dataUrl));
          }
        };
        inp.click();
        return;
      }
      case "toParagraph": convertBlockType(block, "paragraph", w, rootEl); return;
      case "toH1": convertBlockType(block, "h1", w, rootEl); return;
      case "toH2": convertBlockType(block, "h2", w, rootEl); return;
      case "toH3": convertBlockType(block, "h3", w, rootEl); return;
      case "toCheckbox": convertBlockType(block, "checkbox", w, rootEl); return;
      case "toBulleted": convertBlockType(block, "bulleted", w, rootEl); return;
      case "toNumbered": convertBlockType(block, "numbered", w, rootEl); return;
      case "toToggle": convertBlockType(block, "toggle", w, rootEl); return;
      case "toQuote": convertBlockType(block, "quote", w, rootEl); return;
      case "toCode": convertBlockType(block, "code", w, rootEl); return;
      case "toCallout": convertBlockType(block, "callout", w, rootEl); return;
      case "toDivider": convertBlockType(block, "divider", w, rootEl); return;
    }
    block.html = contentEl.innerHTML;
    scheduleSave();
  }

  function positionPopoverAt(pop, clientX, clientY) {
    document.body.appendChild(pop);
    const popRect = pop.getBoundingClientRect();
    let left = Math.min(clientX, window.innerWidth - popRect.width - 8);
    let top = Math.min(clientY, window.innerHeight - popRect.height - 8);
    pop.style.left = Math.max(8, left) + "px";
    pop.style.top = Math.max(8, top) + "px";
    let outsideTimer = setTimeout(() => {
      outsideTimer = null;
      if (!pop.isConnected) return;
      document.addEventListener("click", outsideCloser);
    }, 0);
    function outsideCloser(e) {
      if (!popHas(pop, e)) {
        pop.remove();
        document.removeEventListener("click", outsideCloser);
      }
    }
    pop._cleanup = () => {
      if (outsideTimer) { clearTimeout(outsideTimer); outsideTimer = null; }
      document.removeEventListener("click", outsideCloser);
    };
  }

  function openFormatMenu(contentEl, block, w, rootEl, clientX, clientY) {
    closeAnyPopover();
    closeSlashMenu();
    hideFloatingFormatBar();
    const sel = window.getSelection();
    let savedRange = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const isCode = block.type === "code";

    const menu = document.createElement("div");
    menu.className = "popover format-menu";
    const richControlsHtml = isCode
      ? ""
      : '<div class="format-row">' +
          '<button data-cmd="bold" title="Kalın (Ctrl+B)"><b>K</b></button>' +
          '<button data-cmd="italic" title="İtalik (Ctrl+I)"><i>İ</i></button>' +
          '<button data-cmd="highlight" title="Metni Vurgula" style="display:flex;align-items:center;justify-content:center;">' + ICON.highlighter + '</button>' +
          '<button data-cmd="link" title="Bağlantı Ekle" style="display:flex;align-items:center;justify-content:center;">' + ICON.link + '</button>' +
        "</div>" +
        '<div class="fm-color-main">' +
          '<div class="fm-color-swatch-wrap">' +
            '<div class="fm-color-swatch-visual" style="background:#ffffff"></div>' +
            '<input type="color" class="fm-color-hidden" value="#ffffff">' +
          "</div>" +
          '<button class="fm-color-save" title="Bu rengi kaydet">' + ICON.save + '</button>' +
        "</div>" +
        '<div class="fm-color-favs"></div>' +
        "<hr>";

    const curBg = block.bgColor || "";
    const blockBgSwatchesHtml =
      '<div class="fm-block-bg-section">' +
        '<div class="fm-block-bg-label">Blok Rengi</div>' +
        '<div class="bam-color-row fm-block-bg-row">' +
          BLOCK_BG_COLORS.map((c) =>
            '<button type="button" class="bam-color-sw' + (curBg === c.id ? " active" : "") + '" data-block-bg="' + c.id + '" title="Blok Rengi: ' + c.label + '" style="--sw-bg:' + c.swatch + '">' + (c.id ? "" : "∅") + "</button>"
          ).join("") +
        "</div>" +
      "</div>" +
      "<hr>";

    menu.innerHTML =
      blockBgSwatchesHtml +
      richControlsHtml +
      '<div class="format-row">' +
        '<button data-cmd="toH1" title="Büyük Başlık"><b>H1</b></button>' +
        '<button data-cmd="toH2" title="Orta Başlık"><b>H2</b></button>' +
        '<button data-cmd="toH3" title="Küçük Başlık"><b>H3</b></button>' +
        '<button data-cmd="toParagraph" title="Düz Metin">¶</button>' +
      "</div>" +
      '<button data-cmd="toCheckbox">☑ Onay Kutusu</button>' +
      '<button data-cmd="toBulleted">• Madde Listesi</button>' +
      '<button data-cmd="toNumbered">1. Numaralı Liste</button>' +
      '<button data-cmd="toToggle">▸ Açılır Liste</button>' +
      '<button data-cmd="toQuote">❝ Alıntı</button>' +
      '<button data-cmd="toCode">&lt;/&gt; Kod Bloğu</button>' +
      '<button data-cmd="toCallout">💡 Vurgu Kutusu</button>' +
      '<button data-cmd="toDivider">― Ayırıcı Çizgi</button>' +
      '<button data-cmd="insertTable">⊞ Tablo Ekle</button>' +
      '<button data-cmd="insertImageFile" style="display:flex;align-items:center;gap:6px;">' + ICON.image + ' Görsel Ekle</button>' +
      (isCode ? "" : '<button data-cmd="spoiler" style="display:flex;align-items:center;gap:6px;">' + ICON.eye + ' Sansürlü Metin</button>') +
      (isCode ? "" : '<button data-cmd="clearFormat">✕ Biçimi Temizle</button>');
    positionPopoverAt(menu, clientX, clientY);

    const swatchVisual = menu.querySelector(".fm-color-swatch-visual");
    const hiddenInput = menu.querySelector(".fm-color-hidden");
    const favsWrap = menu.querySelector(".fm-color-favs");

    function applyColorKeepingRange(colorHex, skipFocus) {
      restoreSelection(contentEl, savedRange, skipFocus);
      document.execCommand("foreColor", false, colorHex);
      const sNow = window.getSelection();
      if (sNow && sNow.rangeCount) savedRange = sNow.getRangeAt(0).cloneRange();
      block.html = contentEl.innerHTML;
      scheduleSave();
    }

    function renderFavs() {
      if (!favsWrap) return;
      favsWrap.innerHTML = "";
      (state.favoriteColors || []).forEach((c) => {
        const wrap = document.createElement("div");
        wrap.className = "fm-color-fav-wrap";
        const b = document.createElement("button");
        b.className = "fm-color-fav";
        b.style.background = c;
        b.title = c;
        b.addEventListener("click", () => {
          pushNoteBlockHistory(w, block.id, false);
          applyColorKeepingRange(c, false);
        });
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
    }
    renderFavs();

    if (hiddenInput && swatchVisual) {
      hiddenInput.addEventListener("input", (e) => {
        pushNoteBlockHistory(w, block.id, true);
        swatchVisual.style.background = e.target.value;
        applyColorKeepingRange(e.target.value, true);
      });
    }
    const saveColorBtn = menu.querySelector(".fm-color-save");
    if (saveColorBtn && hiddenInput) {
      saveColorBtn.addEventListener("click", () => {
        const c = hiddenInput.value;
        if (!state.favoriteColors) state.favoriteColors = [];
        if (!state.favoriteColors.includes(c)) {
          state.favoriteColors.push(c);
          scheduleSave();
          renderFavs();
        }
      });
    }

    menu.querySelectorAll("button[data-block-bg]").forEach((sw) => {
      sw.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        pushNoteBlockHistory(w, block.id, false);
        const bgId = sw.dataset.blockBg || "";
        if (bgId) block.bgColor = bgId;
        else delete block.bgColor;
        menu.remove();
        rerenderBlockEditor(w, rootEl);
        scheduleSave();
      });
    });

    menu.querySelectorAll("button[data-cmd]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const cmd = btn.dataset.cmd;
        if (menu._cleanup) { try { menu._cleanup(); } catch (e) {} }
        menu.remove();
        if (!["insertTable", "insertImageFile"].includes(cmd)) restoreSelection(contentEl, savedRange);
        await applyFormatCommand(cmd, contentEl, block, w, rootEl, savedRange);
      });
    });
  }

  function wireColumnDivider(divider, rowBlock, leftIndex, rowEl, w, rootEl) {
    divider.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      pushNoteBlockHistory(w, rowBlock.id, false);
      const startX = e.clientX;
      const rowRect = rowEl.getBoundingClientRect();
      const startLeftW = rowBlock.colWidths[leftIndex];
      const startRightW = rowBlock.colWidths[leftIndex + 1];
      divider.setPointerCapture(e.pointerId);
      const leftColEl = rowEl.children[leftIndex * 2];
      const rightColEl = rowEl.children[(leftIndex + 1) * 2];
      function onMove(ev) {
        const deltaPct = ((ev.clientX - startX) / rowRect.width) * 100;
        let newLeft = startLeftW + deltaPct;
        let newRight = startRightW - deltaPct;
        const minPct = 15;
        if (newLeft < minPct) { newRight -= (minPct - newLeft); newLeft = minPct; }
        if (newRight < minPct) { newLeft -= (minPct - newRight); newRight = minPct; }
        rowBlock.colWidths[leftIndex] = newLeft;
        rowBlock.colWidths[leftIndex + 1] = newRight;
        leftColEl.style.flex = newLeft + " 1 0%";
        rightColEl.style.flex = newRight + " 1 0%";
      }
      function onUp() {
        divider.removeEventListener("pointermove", onMove);
        divider.removeEventListener("pointerup", onUp);
        divider.removeEventListener("pointercancel", onUp);
        scheduleSave();
      }
      divider.addEventListener("pointermove", onMove);
      divider.addEventListener("pointerup", onUp);
      divider.addEventListener("pointercancel", onUp);
    });
  }

  function syncBlockStrikeMetricsForEl(contentEl) {
    if (!contentEl) return;
    const txt = (contentEl.textContent || "").trim();
    if (!txt) {
      contentEl.style.setProperty("--strike-w", "0px");
      contentEl.classList.remove("is-multiline");
      return;
    }
    const range = document.createRange();
    range.selectNodeContents(contentEl);
    const bbox = range.getBoundingClientRect();
    const cRect = contentEl.getBoundingClientRect();
    const lineH = parseFloat(getComputedStyle(contentEl).lineHeight) || 20;
    if (bbox.height <= lineH * 1.45 && cRect.width > 0 && bbox.width > 0) {
      const wPx = Math.min(cRect.width, Math.max(0, bbox.right - cRect.left));
      const yPx = (bbox.top - cRect.top) + bbox.height * 0.53;
      contentEl.style.setProperty("--strike-w", Math.round(wPx) + "px");
      contentEl.style.setProperty("--strike-y", Math.round(yPx) + "px");
      contentEl.classList.remove("is-multiline");
    } else if (bbox.height > lineH * 1.45) {
      contentEl.classList.add("is-multiline");
    }
  }

  function syncBlockStrikeMetrics(widgetEl) {
    if (!widgetEl) return;
    widgetEl.querySelectorAll(".block-type-checkbox .block-editable.block-done").forEach((el) => {
      syncBlockStrikeMetricsForEl(el);
    });
  }

  function copyTextToClipboardSafe(txt) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(txt).catch(() => copyTextFallback(txt));
    }
    return Promise.resolve(copyTextFallback(txt));
  }
  function copyTextFallback(txt) {
    const ta = document.createElement("textarea");
    ta.value = txt;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.pointerEvents = "none";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* yoksay */ }
    ta.remove();
  }

  const SIX_DOT_SVG = '<svg viewBox="0 0 10 14" fill="currentColor" aria-hidden="true"><circle cx="3" cy="2.5" r="1.2"/><circle cx="7" cy="2.5" r="1.2"/><circle cx="3" cy="7" r="1.2"/><circle cx="7" cy="7" r="1.2"/><circle cx="3" cy="11.5" r="1.2"/><circle cx="7" cy="11.5" r="1.2"/></svg>';

  function openBlockActionMenu(block, w, rootEl, anchorEl) {
    closeAnyPopover();
    closeSlashMenu();
    hideFloatingFormatBar();

    const isAtomic = ["table", "image", "noteref", "divider", "row"].includes(block.type);
    const turnIntoTypes = [
      { type: "paragraph", icon: "¶", label: "Metin" },
      { type: "h1", icon: "H1", label: "Başlık 1" },
      { type: "h2", icon: "H2", label: "Başlık 2" },
      { type: "h3", icon: "H3", label: "Başlık 3" },
      { type: "checkbox", icon: "☑", label: "Görev" },
      { type: "bulleted", icon: "•", label: "Madde" },
      { type: "numbered", icon: "1.", label: "Numaralı" },
      { type: "toggle", icon: "▸", label: "Açılır" },
      { type: "quote", icon: "❝", label: "Alıntı" },
      { type: "callout", icon: "💡", label: "Vurgu" },
      { type: "code", icon: "</>", label: "Kod" },
    ];

    const menu = document.createElement("div");
    menu.className = "popover block-action-menu";
    menu.innerHTML =
      '<div class="bam-actions">' +
        '<button type="button" class="bam-btn" data-act="dup" title="Ctrl+D">' + ICON.copy + '<span>Çoğalt</span><kbd>Ctrl+D</kbd></button>' +
        '<button type="button" class="bam-btn" data-act="up" title="Alt+↑"><span>↑ Yukarı Taşı</span><kbd>Alt+↑</kbd></button>' +
        '<button type="button" class="bam-btn" data-act="down" title="Alt+↓"><span>↓ Aşağı Taşı</span><kbd>Alt+↓</kbd></button>' +
        '<button type="button" class="bam-btn danger" data-act="del">' + ICON.trash + '<span>Sil</span></button>' +
      '</div>' +
      (isAtomic ? "" :
        '<hr>' +
        '<div class="bam-sec-title">Dönüştür</div>' +
        '<div class="bam-turn-grid">' +
          turnIntoTypes.map((t) =>
            '<button type="button" class="bam-turn-btn' + (block.type === t.type ? " active" : "") + '" data-turn="' + t.type + '">' +
              '<span class="bam-ti">' + escapeHtml(t.icon) + '</span><span>' + escapeHtml(t.label) + '</span>' +
            '</button>'
          ).join("") +
        '</div>'
      ) +
      '<hr>' +
      '<div class="bam-sec-title">Blok Rengi</div>' +
      '<div class="bam-color-row">' +
        BLOCK_BG_COLORS.map((c) =>
          '<button type="button" class="bam-color-sw' + ((block.bgColor || "") === c.id ? " active" : "") + '" data-bg="' + c.id + '" title="' + escapeHtml(c.label) + '" style="background:' + (c.swatch === "transparent" ? "rgba(255,255,255,0.04)" : c.swatch) + '">' + (c.id === "" ? "∅" : "") + '</button>'
        ).join("") +
      '</div>';

    const r = anchorEl.getBoundingClientRect();
    positionPopoverAt(menu, r.left, r.bottom + 4);
    menu.addEventListener("pointerdown", (e) => e.stopPropagation());

    menu.querySelectorAll(".bam-btn[data-act]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const act = btn.dataset.act;
        closeAnyPopover();
        if (act === "dup") duplicateBlock(block, w, rootEl);
        else if (act === "up") moveBlockStep(block, -1, w, rootEl);
        else if (act === "down") moveBlockStep(block, 1, w, rootEl);
        else if (act === "del") {
          const info = findBlockAndParent(w.blocks, block.id);
          if (!info) return;
          pushNoteBlockHistory(w, block.id, false);
          if (info.parent === w.blocks && info.parent.length === 1) {
            block.type = "paragraph";
            block.html = "";
            delete block.rows; delete block.src; delete block.widthPct; delete block.caption; delete block.bgColor;
          } else {
            info.parent.splice(info.index, 1);
            cleanupRows(w.blocks);
            if (!w.blocks.length) w.blocks.push(makeBlock("paragraph", { html: "" }));
          }
          rerenderBlockEditor(w, rootEl);
        }
      });
    });

    menu.querySelectorAll(".bam-turn-btn[data-turn]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const t = btn.dataset.turn;
        closeAnyPopover();
        if (t && t !== block.type) convertBlockType(block, t, w, rootEl);
      });
    });

    menu.querySelectorAll(".bam-color-sw").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        pushNoteBlockHistory(w, block.id, false);
        const bgId = btn.dataset.bg || "";
        if (bgId) block.bgColor = bgId;
        else delete block.bgColor;
        closeAnyPopover();
        rerenderBlockEditor(w, rootEl);
      });
    });
  }

  function buildBlockGutter(b, w, rootEl) {
    const gutter = document.createElement("div");
    gutter.className = "block-gutter";
    gutter.contentEditable = "false";

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "block-add-btn";
    addBtn.tabIndex = -1;
    addBtn.title = "Alta blok ekle (Shift+Tık: üste ekle)";
    addBtn.textContent = "+";
    addBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); });
    addBtn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const info = findBlockAndParent(w.blocks, b.id);
      if (!info) return;
      pushNoteBlockHistory(w, b.id, false);
      const nb = makeBlock("paragraph", { html: "/" });
      const idx = e.shiftKey ? info.index : info.index + 1;
      info.parent.splice(idx, 0, nb);
      rerenderBlockEditor(w, rootEl);
      focusBlock(nb.id, false, rootEl);
      requestAnimationFrame(() => {
        const newEd = rootEl.querySelector('.block-item[data-id="' + nb.id + '"] .block-editable');
        if (newEd) updateSlashMenu(newEd, nb, w, rootEl);
      });
    });

    const handle = document.createElement("div");
    handle.className = "block-handle";
    handle.contentEditable = "false";
    handle.title = "Sürükle: taşı · Tıkla: blok menüsü · Shift/Ctrl+Tık: çoklu seç";
    handle.innerHTML = SIX_DOT_SVG;
    handle.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const sx = e.clientX, sy = e.clientY;
      const isShift = e.shiftKey;
      const isCtrl = e.ctrlKey || e.metaKey;
      let dragged = false;
      function onCheckMove(ev) {
        if (!dragged && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 4) {
          dragged = true;
          window.removeEventListener("pointermove", onCheckMove);
          window.removeEventListener("pointerup", onCheckUp);
          window.removeEventListener("pointercancel", onCheckCancel);
          startBlockDrag(b, w, rootEl, e);
        }
      }
      function onCheckCancel() {
        window.removeEventListener("pointermove", onCheckMove);
        window.removeEventListener("pointerup", onCheckUp);
        window.removeEventListener("pointercancel", onCheckCancel);
      }
      function onCheckUp() {
        onCheckCancel();
        if (!dragged) {
          if (isShift || isCtrl) {
            toggleMultiBlockSelect(b.id, w, rootEl, isShift);
          } else {
            if (multiSelState.ids.size > 0) clearMultiBlockSelection();
            openBlockActionMenu(b, w, rootEl, handle);
          }
        }
      }
      window.addEventListener("pointermove", onCheckMove);
      window.addEventListener("pointerup", onCheckUp);
      window.addEventListener("pointercancel", onCheckCancel);
    });

    gutter.appendChild(addBtn);
    gutter.appendChild(handle);
    return gutter;
  }

  function applyBlockBgClass(wrap, b) {
    if (b && b.bgColor) wrap.classList.add("block-bg-" + b.bgColor);
  }

  /* ================= Satır İçi @ (Tarih) ve [[ (Not Bağlantısı) Seçici ================= */
  let activeMentionState = null;

  function closeMentionMenu() {
    if (activeMentionState && activeMentionState.menuEl) {
      activeMentionState.menuEl.remove();
    }
    activeMentionState = null;
  }

  function formatMentionDateTr(dateObj) {
    const months = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
    const d = dateObj.getDate();
    const m = months[dateObj.getMonth()] || "";
    const y = dateObj.getFullYear();
    const iso = y + "-" + String(dateObj.getMonth() + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    return { label: d + " " + m + " " + y, iso };
  }

  function buildMentionCandidates(trigger, query, currentWidgetId) {
    const q = (query || "").toLowerCase().trim();
    const items = [];
    if (trigger === "@") {
      const now = new Date();
      const offsets = [
        { title: "Bugün", days: 0 },
        { title: "Yarın", days: 1 },
        { title: "Dün", days: -1 },
        { title: "Haftaya", days: 7 },
      ];
      offsets.forEach((o) => {
        const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + o.days);
        const f = formatMentionDateTr(dt);
        const hay = (o.title + " " + f.label + " " + f.iso).toLowerCase();
        if (!q || hay.includes(q)) {
          items.push({ kind: "date", icon: "📅", label: o.title, hint: f.label, dateIso: f.iso, pillText: f.label });
        }
      });
    }
    const allWidgets = (typeof state !== "undefined" && Array.isArray(state.widgets)) ? state.widgets : [];
    allWidgets.forEach((wd) => {
      if (!wd || wd.id === currentWidgetId) return;
      if (!["text", "sticky", "todo", "today"].includes(wd.type)) return;
      const title = (wd.title || "Başlıksız Not").trim();
      if (!q || title.toLowerCase().includes(q)) {
        items.push({ kind: "note", icon: "📝", label: title, hint: wd.type === "sticky" ? "Yapışkan" : "Not", noteId: wd.id, pillText: title });
      }
    });
    return items.slice(0, 10);
  }

  function renderMentionMenuItems() {
    if (!activeMentionState || !activeMentionState.menuEl) return;
    const { menuEl, items, selectedIdx, trigger } = activeMentionState;
    menuEl.innerHTML = "";
    const hdr = document.createElement("div");
    hdr.className = "scm-header";
    hdr.textContent = trigger === "[[" ? "Not Bağlantısı" : "Tarih veya Not Ekle";
    menuEl.appendChild(hdr);
    items.forEach((it, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scm-item" + (idx === selectedIdx ? " active" : "");
      btn.innerHTML =
        '<span class="scm-icon">' + it.icon + "</span>" +
        '<span class="scm-label">' + escapeHtml(it.label) + "</span>" +
        '<span class="scm-hint">' + escapeHtml(it.hint || "") + "</span>";
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        applyMentionChoice(it);
      });
      menuEl.appendChild(btn);
    });
  }

  function applyMentionChoice(choice) {
    if (!activeMentionState || !choice) return;
    const { contentEl, block, w, textNode, matchStart, matchEnd } = activeMentionState;
    closeMentionMenu();
    if (!textNode || !textNode.parentNode) return;
    pushNoteBlockHistory(w, block.id, false);
    const full = textNode.nodeValue || "";
    const before = full.slice(0, matchStart);
    const after = full.slice(matchEnd);
    const pill = document.createElement("span");
    pill.contentEditable = "false";
    if (choice.kind === "date") {
      pill.className = "inline-date-mention";
      pill.dataset.date = choice.dateIso;
      pill.title = "Takvimde gör: " + choice.dateIso;
      pill.textContent = "📅 " + choice.pillText;
    } else {
      pill.className = "inline-note-mention";
      pill.dataset.noteId = choice.noteId;
      pill.title = "Nota git: " + choice.pillText;
      pill.textContent = "📝 " + choice.pillText;
    }
    const spaceNode = document.createTextNode("\u00A0" + after);
    const parent = textNode.parentNode;
    if (before) {
      textNode.nodeValue = before;
      parent.insertBefore(pill, textNode.nextSibling);
      parent.insertBefore(spaceNode, pill.nextSibling);
    } else {
      parent.insertBefore(pill, textNode);
      parent.insertBefore(spaceNode, textNode);
      textNode.remove();
    }
    const sel = window.getSelection();
    if (sel) {
      const r = document.createRange();
      r.setStart(spaceNode, 1);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    block.html = contentEl.innerHTML;
    scheduleSave();
  }

  function updateMentionMenu(contentEl, block, w, rootEl) {
    if (!contentEl || block.type === "code") { closeMentionMenu(); return; }
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || !sel.rangeCount) { closeMentionMenu(); return; }
    const range = sel.getRangeAt(0);
    if (range.startContainer.nodeType !== 3) { closeMentionMenu(); return; }
    const textNode = range.startContainer;
    const offset = range.startOffset;
    const before = (textNode.nodeValue || "").slice(0, offset);
    const m = before.match(/(?:^|[\s\u00A0])(\[\[|@)([^\s\u00A0\[\]]{0,24})$/);
    if (!m) { closeMentionMenu(); return; }
    const trigger = m[1];
    const query = m[2] || "";
    const matchLen = trigger.length + query.length;
    const matchStart = offset - matchLen;
    const items = buildMentionCandidates(trigger, query, w && w.id);
    if (!items.length) { closeMentionMenu(); return; }

    let menuEl = activeMentionState && activeMentionState.menuEl;
    if (!menuEl || !document.body.contains(menuEl)) {
      menuEl = document.createElement("div");
      menuEl.className = "popover slash-cmd-menu mention-cmd-menu";
      menuEl.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      menuEl.addEventListener("mousedown", (ev) => ev.stopPropagation());
      menuEl._cleanup = () => { activeMentionState = null; };
      document.body.appendChild(menuEl);
    }
    activeMentionState = {
      menuEl,
      contentEl,
      block,
      w,
      rootEl,
      textNode,
      matchStart,
      matchEnd: offset,
      trigger,
      items,
      selectedIdx: 0,
    };
    renderMentionMenuItems();

    let rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) rect = contentEl.getBoundingClientRect();
    const menuH = Math.min(260, menuEl.offsetHeight || 200);
    const top = (rect.bottom + menuH + 12 > window.innerHeight) ? Math.max(8, rect.top - menuH - 6) : (rect.bottom + 6);
    const left = Math.max(8, Math.min(window.innerWidth - 250, rect.left));
    menuEl.style.left = left + "px";
    menuEl.style.top = top + "px";
  }

  /* ================= Kod Bloğu Sözdizimi Renklendirme (Hafif Tokenizer) ================= */
  function highlightCodeHtml(rawText, lang) {
    const code = String(rawText || "");
    if (!code) return "";
    const L = String(lang || "KOD").toUpperCase();
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    let kwList = [];
    if (L === "JS" || L === "TS" || L === "KOD") {
      kwList = ["const", "let", "var", "function", "return", "if", "else", "for", "while", "switch", "case", "break", "continue", "class", "extends", "new", "try", "catch", "finally", "throw", "async", "await", "import", "export", "from", "default", "true", "false", "null", "undefined", "typeof", "interface", "type"];
    } else if (L === "PY") {
      kwList = ["def", "class", "return", "if", "elif", "else", "for", "while", "in", "not", "and", "or", "import", "from", "as", "try", "except", "finally", "with", "lambda", "pass", "break", "continue", "True", "False", "None", "async", "await"];
    } else if (L === "SQL") {
      kwList = ["SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "JOIN", "LEFT", "RIGHT", "INNER", "ON", "GROUP", "BY", "ORDER", "LIMIT", "AS", "AND", "OR", "NOT", "NULL", "PRIMARY", "KEY"];
    } else if (L === "BASH") {
      kwList = ["if", "then", "else", "fi", "for", "do", "done", "while", "case", "esac", "function", "echo", "export", "local", "exit", "cd", "ls", "grep", "curl", "sudo"];
    } else if (L === "CSS") {
      kwList = ["display", "flex", "grid", "position", "absolute", "relative", "fixed", "color", "background", "border", "margin", "padding", "width", "height", "important", "var", "calc"];
    }
    const kwSet = new Set(kwList.map((k) => (L === "SQL" ? k.toUpperCase() : k)));

    const tokenRe = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|--[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(<\/?[a-zA-Z][\w-]*[^>]*>)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)/g;
    let out = "";
    let lastIdx = 0;
    let m;
    while ((m = tokenRe.exec(code)) !== null) {
      if (m.index > lastIdx) out += esc(code.slice(lastIdx, m.index));
      const full = m[0];
      if (m[1]) {
        const isComment = (full.startsWith("//") || full.startsWith("/*")) ||
          (full.startsWith("#") && (L === "PY" || L === "BASH" || L === "MD")) ||
          (full.startsWith("--") && L === "SQL");
        out += isComment ? '<span class="tok-com">' + esc(full) + "</span>" : esc(full);
      } else if (m[2]) {
        out += '<span class="tok-str">' + esc(full) + "</span>";
      } else if (m[3] && (L === "HTML" || L === "MD")) {
        out += '<span class="tok-tag">' + esc(full) + "</span>";
      } else if (m[4]) {
        out += '<span class="tok-num">' + esc(full) + "</span>";
      } else if (m[5]) {
        const lookup = L === "SQL" ? full.toUpperCase() : full;
        if (kwSet.has(lookup)) {
          out += '<span class="tok-kw">' + esc(full) + "</span>";
        } else if (code[tokenRe.lastIndex] === "(") {
          out += '<span class="tok-fn">' + esc(full) + "</span>";
        } else {
          out += esc(full);
        }
      } else {
        out += esc(full);
      }
      lastIdx = tokenRe.lastIndex;
    }
    if (lastIdx < code.length) out += esc(code.slice(lastIdx));
    if (out.endsWith("\n")) out += " ";
    return out;
  }

  function renderBlock(b, w, rootEl) {
    if (b.type === "row") {
      const rowEl = document.createElement("div");
      rowEl.className = "block-row";
      rowEl.dataset.id = b.id;
      if (!b.colWidths || b.colWidths.length !== b.columns.length) {
        b.colWidths = b.columns.map(() => 100 / b.columns.length);
      }
      b.columns.forEach((col, i) => {
        const colEl = document.createElement("div");
        colEl.className = "block-column";
        colEl.style.flex = b.colWidths[i] + " 1 0%";
        col.forEach((cb) => colEl.appendChild(renderBlock(cb, w, rootEl)));
        rowEl.appendChild(colEl);
        if (i < b.columns.length - 1) {
          const divider = document.createElement("div");
          divider.className = "block-col-divider";
          divider.contentEditable = "false";
          wireColumnDivider(divider, b, i, rowEl, w, rootEl);
          rowEl.appendChild(divider);
        }
      });
      return rowEl;
    }

    if (b.type === "noteref") {
      const wrap = document.createElement("div");
      wrap.className = "block-item";
      wrap.dataset.id = b.id;
      applyBlockBgClass(wrap, b);
      const line = document.createElement("div");
      line.className = "block-line";
      line.appendChild(buildBlockGutter(b, w, rootEl));
      const chip = document.createElement("span");
      chip.className = "note-ref";
      chip.contentEditable = "false";
      const refW = getWidgetById(b.refId);
      if (refW) {
        chip.innerHTML = '<b style="display:inline-flex;align-items:center;gap:5px;">' + getWidgetIconHtml(refW.emoji, refW.type) + " " + escapeHtml(refW.title || "Not") + "</b>";
        chip.title = "Tıkla: Notu ekrana geri çıkar";
        chip.addEventListener("click", () => restoreNestedWidgetBlock(b, w, rootEl));
      } else {
        chip.innerHTML = '<b style="opacity:0.65">(silinmiş not)</b><button type="button" class="note-ref-del" title="Silinmiş referansı kaldır">×</button>';
        chip.querySelector(".note-ref-del").addEventListener("click", (e) => {
          e.stopPropagation();
          pushNoteBlockHistory(w, b.id, false);
          const info = findBlockAndParent(w.blocks, b.id);
          if (info) info.parent.splice(info.index, 1);
          cleanupRows(w.blocks);
          if (!w.blocks.length) w.blocks.push(makeBlock("paragraph"));
          rerenderBlockEditor(w, rootEl);
        });
      }
      line.appendChild(chip);
      wrap.appendChild(line);
    wrap.addEventListener("contextmenu", (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      openBlockActionMenu(b, w, rootEl, { getBoundingClientRect: () => ({ left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY, width: 0, height: 0 }) });
    });
      return wrap;
    }

    if (b.type === "divider") {
      const wrap = document.createElement("div");
      wrap.className = "block-item block-type-divider";
      wrap.dataset.id = b.id;
      applyBlockBgClass(wrap, b);
      const line = document.createElement("div");
      line.className = "block-line";
      line.appendChild(buildBlockGutter(b, w, rootEl));

      const divWrap = document.createElement("div");
      divWrap.className = "block-divider-wrap";
      divWrap.tabIndex = 0;
      divWrap.innerHTML = '<hr class="block-divider-line"><button type="button" class="block-divider-del" title="Ayırıcıyı Sil">' + ICON.close + '</button>';
      divWrap.addEventListener("pointerdown", (e) => e.stopPropagation());
      divWrap.querySelector(".block-divider-del").addEventListener("click", (e) => {
        e.stopPropagation();
        removeBlockAndFocusPrev(b, w, rootEl);
      });
      divWrap.addEventListener("keydown", (e) => {
        if (e.key === "Backspace" || e.key === "Delete") {
          e.preventDefault();
          removeBlockAndFocusPrev(b, w, rootEl);
        } else if (e.key === "Enter") {
          e.preventDefault();
          pushNoteBlockHistory(w, b.id, false);
          const info = findBlockAndParent(w.blocks, b.id);
          if (info) {
            const nb = makeBlock("paragraph", { html: "" });
            info.parent.splice(info.index + 1, 0, nb);
            rerenderBlockEditor(w, rootEl);
            focusBlock(nb.id, true);
          }
        }
      });
      line.appendChild(divWrap);
      wrap.appendChild(line);
    wrap.addEventListener("contextmenu", (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      openBlockActionMenu(b, w, rootEl, { getBoundingClientRect: () => ({ left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY, width: 0, height: 0 }) });
    });
      return wrap;
    }

    if (b.type === "table") {
      if (!Array.isArray(b.rows) || !b.rows.length) {
        b.rows = [["Başlık 1", "Başlık 2"], ["", ""]];
      }
      if (!b.cellColors || typeof b.cellColors !== "object") b.cellColors = {};
      const colCountInit = b.rows[0] ? b.rows[0].length : 2;
      if (!Array.isArray(b.colWidths) || b.colWidths.length !== colCountInit) {
        b.colWidths = new Array(colCountInit).fill(null);
      }
      const wrap = document.createElement("div");
      wrap.className = "block-item block-type-table";
      wrap.dataset.id = b.id;
      applyBlockBgClass(wrap, b);

      const line = document.createElement("div");
      line.className = "block-line block-line-table";
      line.appendChild(buildBlockGutter(b, w, rootEl));

      const tblWrap = document.createElement("div");
      tblWrap.className = "block-table-wrap";
      tblWrap.addEventListener("pointerdown", (e) => e.stopPropagation());

      let activeCellPos = { r: 0, c: 0 };

      function swapTableRows(rA, rB) {
        if (rA < 0 || rB < 0 || rA >= b.rows.length || rB >= b.rows.length || rA === rB) return;
        pushNoteBlockHistory(w, b.id, false);
        const tmp = b.rows[rA];
        b.rows[rA] = b.rows[rB];
        b.rows[rB] = tmp;
        const nextColors = {};
        Object.keys(b.cellColors || {}).forEach((k) => {
          const [rr, cc] = k.split(",").map(Number);
          const nr = rr === rA ? rB : rr === rB ? rA : rr;
          nextColors[nr + "," + cc] = b.cellColors[k];
        });
        b.cellColors = nextColors;
        rerenderBlockEditor(w, rootEl);
        scheduleSave();
      }

      function swapTableCols(cA, cB) {
        const cols = b.rows[0] ? b.rows[0].length : 0;
        if (cA < 0 || cB < 0 || cA >= cols || cB >= cols || cA === cB) return;
        pushNoteBlockHistory(w, b.id, false);
        b.rows.forEach((row) => {
          const tmp = row[cA];
          row[cA] = row[cB];
          row[cB] = tmp;
        });
        if (Array.isArray(b.colWidths)) {
          const tw = b.colWidths[cA];
          b.colWidths[cA] = b.colWidths[cB];
          b.colWidths[cB] = tw;
        }
        const nextColors = {};
        Object.keys(b.cellColors || {}).forEach((k) => {
          const [rr, cc] = k.split(",").map(Number);
          const nc = cc === cA ? cB : cc === cB ? cA : cc;
          nextColors[rr + "," + nc] = b.cellColors[k];
        });
        b.cellColors = nextColors;
        rerenderBlockEditor(w, rootEl);
        scheduleSave();
      }

      function openCellColorMenu(rIdx, cIdx, anchor) {
        closeAnyPopover();
        const pop = document.createElement("div");
        pop.className = "popover block-action-menu";
        pop.style.width = "auto";
        const rowDiv = document.createElement("div");
        rowDiv.className = "bam-color-row";
        const curKey = (b.cellColors && b.cellColors[rIdx + "," + cIdx]) || "";
        BLOCK_BG_COLORS.forEach((c) => {
          const sw = document.createElement("button");
          sw.type = "button";
          sw.className = "bam-color-sw" + (curKey === c.id ? " active" : "");
          sw.title = "Hücre Rengi: " + c.label;
          sw.style.setProperty("--sw-bg", c.swatch);
          if (!c.id) sw.textContent = "∅";
          sw.addEventListener("click", (ev) => {
            ev.stopPropagation();
            pushNoteBlockHistory(w, b.id, false);
            if (!b.cellColors) b.cellColors = {};
            if (c.id) b.cellColors[rIdx + "," + cIdx] = c.id;
            else delete b.cellColors[rIdx + "," + cIdx];
            pop.remove();
            rerenderBlockEditor(w, rootEl);
            scheduleSave();
          });
          rowDiv.appendChild(sw);
        });
        pop.appendChild(rowDiv);
        const ar = anchor.getBoundingClientRect();
        positionPopoverAt(pop, ar.left, ar.bottom + 4);
      }

      const toolbar = document.createElement("div");
      toolbar.className = "block-table-toolbar";
      toolbar.contentEditable = "false";
      toolbar.innerHTML =
        '<button type="button" data-act="addRow" title="Satır Ekle">+ Satır</button>' +
        '<button type="button" data-act="addCol" title="Sütun Ekle">+ Sütun</button>' +
        '<button type="button" data-act="delRow" title="Son Satırı Sil">− Satır</button>' +
        '<button type="button" data-act="delCol" title="Son Sütunu Sil">− Sütun</button>' +
        '<button type="button" data-act="rowUp" title="Aktif Satırı Yukarı Taşı">↑</button>' +
        '<button type="button" data-act="rowDown" title="Aktif Satırı Aşağı Taşı">↓</button>' +
        '<button type="button" data-act="colLeft" title="Aktif Sütunu Sola Taşı">←</button>' +
        '<button type="button" data-act="colRight" title="Aktif Sütunu Sağa Taşı">→</button>' +
        '<button type="button" data-act="cellColor" title="Aktif Hücre Rengi">🎨</button>' +
        '<button type="button" data-act="delTbl" class="bt-del" title="Tabloyu Sil">' + ICON.close + '</button>';
      toolbar.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-act]");
        if (!btn) return;
        e.stopPropagation();
        const act = btn.dataset.act;
        if (act === "delTbl") {
          removeBlockAndFocusPrev(b, w, rootEl);
          return;
        }
        if (act === "rowUp") { swapTableRows(activeCellPos.r, activeCellPos.r - 1); return; }
        if (act === "rowDown") { swapTableRows(activeCellPos.r, activeCellPos.r + 1); return; }
        if (act === "colLeft") { swapTableCols(activeCellPos.c, activeCellPos.c - 1); return; }
        if (act === "colRight") { swapTableCols(activeCellPos.c, activeCellPos.c + 1); return; }
        if (act === "cellColor") { openCellColorMenu(activeCellPos.r, activeCellPos.c, btn); return; }
        const colCount = b.rows[0] ? b.rows[0].length : 2;
        if (act === "addRow") {
          pushNoteBlockHistory(w, b.id, false);
          b.rows.push(new Array(colCount).fill(""));
        } else if (act === "addCol") {
          if (colCount >= 8) { showToast("En fazla 8 sütun eklenebilir"); return; }
          pushNoteBlockHistory(w, b.id, false);
          b.rows.forEach((row, idx) => row.push(idx === 0 ? "Başlık " + (colCount + 1) : ""));
          b.colWidths.push(null);
        } else if (act === "delRow") {
          if (b.rows.length <= 1) return;
          pushNoteBlockHistory(w, b.id, false);
          const removedR = b.rows.length - 1;
          b.rows.pop();
          if (b.cellColors) {
            Object.keys(b.cellColors).forEach((k) => {
              const rNum = parseInt(k.split(",")[0], 10);
              if (rNum >= removedR) delete b.cellColors[k];
            });
          }
        } else if (act === "delCol") {
          if (colCount <= 1) return;
          pushNoteBlockHistory(w, b.id, false);
          const removedC = colCount - 1;
          b.rows.forEach((row) => row.pop());
          b.colWidths.pop();
          if (b.cellColors) {
            Object.keys(b.cellColors).forEach((k) => {
              const cNum = parseInt(k.split(",")[1], 10);
              if (cNum >= removedC) delete b.cellColors[k];
            });
          }
        }
        rerenderBlockEditor(w, rootEl);
        scheduleSave();
      });
      tblWrap.appendChild(toolbar);

      const scrollBox = document.createElement("div");
      scrollBox.className = "block-table-scroll";
      const table = document.createElement("table");
      table.className = "block-table";
      const colgroup = document.createElement("colgroup");
      const colEls = [];
      for (let ci = 0; ci < colCountInit; ci++) {
        const colEl = document.createElement("col");
        if (b.colWidths[ci] && Number(b.colWidths[ci]) >= 48) {
          colEl.style.width = Number(b.colWidths[ci]) + "px";
        }
        colgroup.appendChild(colEl);
        colEls.push(colEl);
      }
      table.appendChild(colgroup);
      const tbody = document.createElement("tbody");

      const focusCell = (rIdx, cIdx) => {
        const target = tbody.querySelector('.block-table-cell[data-r="' + rIdx + '"][data-c="' + cIdx + '"]');
        if (target) {
          target.focus();
          const r = document.createRange();
          r.selectNodeContents(target);
          r.collapse(false);
          const s = window.getSelection();
          s.removeAllRanges();
          s.addRange(r);
        }
      };

      b.rows.forEach((row, rIdx) => {
        const tr = document.createElement("tr");
        if (rIdx === 0) tr.className = "block-table-head-row";
        row.forEach((val, cIdx) => {
          const td = document.createElement(rIdx === 0 ? "th" : "td");
          const cellBg = b.cellColors && b.cellColors[rIdx + "," + cIdx];
          if (cellBg) td.classList.add("bt-cell-bg-" + cellBg);
          const cell = document.createElement("div");
          cell.className = "block-table-cell";
          cell.contentEditable = "true";
          cell.spellcheck = false;
          cell.dataset.r = String(rIdx);
          cell.dataset.c = String(cIdx);
          cell.innerHTML = typeof val === "string" ? val : "";
          cell.addEventListener("focus", () => {
            activeCellPos = { r: rIdx, c: cIdx };
          });
          cell.addEventListener("contextmenu", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            activeCellPos = { r: rIdx, c: cIdx };
            openCellColorMenu(rIdx, cIdx, cell);
          });
          cell.addEventListener("input", () => {
            pushNoteBlockHistory(w, b.id, true);
            b.rows[rIdx][cIdx] = cell.innerHTML || "";
            if (typeof activeNoteFind !== "undefined" && activeNoteFind && activeNoteFind.widgetEl && activeNoteFind.widgetEl.contains(rootEl)) {
              refreshNoteFindMatches(false);
            }
            scheduleSave();
          });
          cell.addEventListener("paste", (e) => {
            const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
            const imgItem = items.find((it) => it.kind === "file" && it.type && it.type.startsWith("image/"));
            if (imgItem) {
              const file = imgItem.getAsFile();
              if (file && typeof fileToDataURL === "function") {
                e.preventDefault();
                e.stopPropagation();
                fileToDataURL(file).then((dataUrl) => insertInlineImageBlock(b, w, rootEl, dataUrl));
                return;
              }
            }
            const plain = e.clipboardData && e.clipboardData.getData("text/plain");
            if (plain != null) {
              e.preventDefault();
              pushNoteBlockHistory(w, b.id, false);
              document.execCommand("insertText", false, plain);
              b.rows[rIdx][cIdx] = cell.innerHTML || "";
              scheduleSave();
            }
          });
          cell.addEventListener("keydown", (e) => {
            if ((e.ctrlKey || e.metaKey) && !e.altKey) {
              const k = e.key.toLowerCase();
              if (k === "b" || k === "i" || k === "u") {
                e.preventDefault();
                pushNoteBlockHistory(w, b.id, false);
                document.execCommand(k === "b" ? "bold" : k === "i" ? "italic" : "underline");
                b.rows[rIdx][cIdx] = cell.innerHTML || "";
                scheduleSave();
                return;
              }
            }
            if (e.key === "Tab") {
              e.preventDefault();
              const cols = b.rows[rIdx].length;
              if (!e.shiftKey) {
                if (cIdx + 1 < cols) {
                  focusCell(rIdx, cIdx + 1);
                } else if (rIdx + 1 < b.rows.length) {
                  focusCell(rIdx + 1, 0);
                } else {
                  pushNoteBlockHistory(w, b.id, false);
                  b.rows.push(new Array(cols).fill(""));
                  rerenderBlockEditor(w, rootEl);
                  scheduleSave();
                  requestAnimationFrame(() => {
                    const nextC = rootEl.querySelector('.block-item[data-id="' + b.id + '"] .block-table-cell[data-r="' + (rIdx + 1) + '"][data-c="0"]');
                    if (nextC) nextC.focus();
                  });
                }
              } else {
                if (cIdx > 0) focusCell(rIdx, cIdx - 1);
                else if (rIdx > 0) focusCell(rIdx - 1, b.rows[rIdx - 1].length - 1);
              }
            } else if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (rIdx + 1 < b.rows.length) {
                focusCell(rIdx + 1, cIdx);
              } else {
                const info = findBlockAndParent(w.blocks, b.id);
                if (info && info.parent[info.index + 1]) {
                  focusBlock(info.parent[info.index + 1].id, true);
                } else if (info) {
                  const nb = makeBlock("paragraph", { html: "" });
                  info.parent.splice(info.index + 1, 0, nb);
                  rerenderBlockEditor(w, rootEl);
                  focusBlock(nb.id, true);
                }
              }
            }
          });
          td.appendChild(cell);
          if (rIdx === 0) {
            const resizer = document.createElement("div");
            resizer.className = "bt-col-resizer";
            resizer.title = "Sütun genişliğini sürükleyerek ayarla";
            resizer.addEventListener("pointerdown", (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              const startX = ev.clientX;
              const startW = td.getBoundingClientRect().width || 90;
              function onMove(mv) {
                const nw = Math.max(52, Math.round(startW + (mv.clientX - startX)));
                b.colWidths[cIdx] = nw;
                if (colEls[cIdx]) colEls[cIdx].style.width = nw + "px";
              }
              function onUp() {
                window.removeEventListener("pointermove", onMove);
                window.removeEventListener("pointerup", onUp);
                window.removeEventListener("pointercancel", onUp);
                scheduleSave();
              }
              window.addEventListener("pointermove", onMove);
              window.addEventListener("pointerup", onUp);
              window.addEventListener("pointercancel", onUp);
            });
            td.appendChild(resizer);
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });

      table.appendChild(tbody);
      scrollBox.appendChild(table);
      tblWrap.appendChild(scrollBox);
      line.appendChild(tblWrap);
      wrap.appendChild(line);
    wrap.addEventListener("contextmenu", (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      openBlockActionMenu(b, w, rootEl, { getBoundingClientRect: () => ({ left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY, width: 0, height: 0 }) });
    });
      return wrap;
    }

    if (b.type === "image") {
      const wrap = document.createElement("div");
      wrap.className = "block-item block-type-image";
      wrap.dataset.id = b.id;
      applyBlockBgClass(wrap, b);

      const line = document.createElement("div");
      line.className = "block-line block-line-image";
      line.appendChild(buildBlockGutter(b, w, rootEl));

      const fig = document.createElement("div");
      fig.className = "block-image-wrap";
      fig.tabIndex = 0;
      const pct = Math.min(100, Math.max(25, Number(b.widthPct) || 100));
      fig.style.width = pct + "%";
      fig.addEventListener("pointerdown", (e) => e.stopPropagation());

      const img = document.createElement("img");
      img.className = "block-image-el";
      img.src = b.src || "";
      img.alt = b.caption || "Görsel";
      img.draggable = false;
      fig.appendChild(img);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "block-image-del";
      delBtn.title = "Görseli Sil";
      delBtn.innerHTML = ICON.close;
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeBlockAndFocusPrev(b, w, rootEl);
      });
      fig.appendChild(delBtn);

      const resizer = document.createElement("div");
      resizer.className = "block-image-resize";
      resizer.title = "Boyutlandır";
      resizer.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const lineRect = line.getBoundingClientRect();
        const maxW = Math.max(120, lineRect.width - 24);
        const startX = e.clientX;
        const startW = fig.getBoundingClientRect().width;
        resizer.setPointerCapture(e.pointerId);
        pushNoteBlockHistory(w, b.id, false);
        const onMove = (ev) => {
          const nextW = Math.max(maxW * 0.25, Math.min(maxW, startW + (ev.clientX - startX)));
          const nextPct = Math.round((nextW / maxW) * 100);
          b.widthPct = Math.min(100, Math.max(25, nextPct));
          fig.style.width = b.widthPct + "%";
        };
        const onUp = () => {
          resizer.removeEventListener("pointermove", onMove);
          resizer.removeEventListener("pointerup", onUp);
          resizer.removeEventListener("pointercancel", onUp);
          scheduleSave();
        };
        resizer.addEventListener("pointermove", onMove);
        resizer.addEventListener("pointerup", onUp);
        resizer.addEventListener("pointercancel", onUp);
      });
      fig.appendChild(resizer);

      const captionEl = document.createElement("input");
      captionEl.type = "text";
      captionEl.className = "block-image-caption";
      captionEl.placeholder = "Açıklama ekle...";
      captionEl.value = b.caption || "";
      if (!b.caption) captionEl.classList.add("is-empty");
      captionEl.addEventListener("input", () => {
        pushNoteBlockHistory(w, b.id, true);
        b.caption = captionEl.value;
        captionEl.classList.toggle("is-empty", !b.caption.trim());
        scheduleSave();
      });
      captionEl.addEventListener("keydown", (e) => {
        if (e.key === "Escape") return;
        if ((e.ctrlKey || e.metaKey) && ["f", "z", "y"].includes(e.key.toLowerCase())) return;
        e.stopPropagation();
      });
      fig.appendChild(captionEl);

      fig.addEventListener("keydown", (e) => {
        if (e.target === captionEl) return;
        if (e.key === "Backspace" || e.key === "Delete") {
          e.preventDefault();
          removeBlockAndFocusPrev(b, w, rootEl);
        } else if (e.key === "Enter") {
          e.preventDefault();
          pushNoteBlockHistory(w, b.id, false);
          const info = findBlockAndParent(w.blocks, b.id);
          if (info) {
            const nb = makeBlock("paragraph", { html: "" });
            info.parent.splice(info.index + 1, 0, nb);
            rerenderBlockEditor(w, rootEl);
            focusBlock(nb.id, true);
          }
        }
      });

      line.appendChild(fig);
      wrap.appendChild(line);
    wrap.addEventListener("contextmenu", (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      openBlockActionMenu(b, w, rootEl, { getBoundingClientRect: () => ({ left: e.clientX, top: e.clientY, right: e.clientX, bottom: e.clientY, width: 0, height: 0 }) });
    });
      return wrap;
    }

    const wrap = document.createElement("div");
    wrap.className = "block-item block-type-" + b.type;
    wrap.dataset.id = b.id;
    applyBlockBgClass(wrap, b);
    if (b.indent && Number(b.indent) > 0) {
      wrap.style.paddingLeft = (Math.min(3, Number(b.indent)) * 18) + "px";
    }

    const line = document.createElement("div");
    line.className = "block-line";
    line.appendChild(buildBlockGutter(b, w, rootEl));

    let prefixEl = null;
    if (b.type === "checkbox") {
      prefixEl = document.createElement("input");
      prefixEl.type = "checkbox";
      prefixEl.className = "block-prefix block-checkbox";
      prefixEl.checked = !!b.checked;
    } else if (b.type === "bulleted") {
      prefixEl = document.createElement("div");
      prefixEl.className = "block-prefix block-bullet";
      prefixEl.textContent = "•";
    } else if (b.type === "numbered") {
      prefixEl = document.createElement("div");
      prefixEl.className = "block-prefix block-number";
      prefixEl.textContent = "1.";
    } else if (b.type === "toggle") {
      prefixEl = document.createElement("button");
      prefixEl.className = "block-prefix block-toggle-arrow" + (b.collapsed ? " collapsed" : "");
      prefixEl.contentEditable = "false";
      prefixEl.textContent = "▸";
      prefixEl.addEventListener("click", (e) => {
        e.stopPropagation();
        b.collapsed = !b.collapsed;
        scheduleSave();
        rerenderBlockEditor(w, rootEl);
      });
    }
    if (prefixEl) line.appendChild(prefixEl);

    const contentEl = document.createElement("div");
    contentEl.className = "block-editable" + (b.type === "checkbox" && b.checked ? " block-done" : "");
    contentEl.contentEditable = "true";
    contentEl.spellcheck = false;
    contentEl.innerHTML = b.html || "";

    if (b.type === "h1") contentEl.dataset.placeholder = "Başlık 1";
    else if (b.type === "h2") contentEl.dataset.placeholder = "Başlık 2";
    else if (b.type === "h3") contentEl.dataset.placeholder = "Başlık 3";
    else if (b.type === "quote") contentEl.dataset.placeholder = "Alıntı...";
    else if (b.type === "code") contentEl.dataset.placeholder = "Kod yaz... (Alt blok: Shift+Enter)";
    else if (b.type === "callout") contentEl.dataset.placeholder = "Vurgu notu...";
    else if (b.type === "paragraph") {
      contentEl.dataset.placeholder = "Yazmaya başla veya '/' ile blok ekle...";
      if (w.blocks && w.blocks.length === 1 && w.blocks[0].id === b.id) {
        contentEl.classList.add("is-sole-block");
      }
    }

    function syncBlockStrikeMetricsLocal() {
      syncBlockStrikeMetricsForEl(contentEl);
    }

    // Yazmaya başlamadan hemen önceki durumu geçmişe kaydet (Ctrl+Z için)
    contentEl.addEventListener("beforeinput", () => {
      pushNoteBlockHistory(w, b.id, true);
    });

    contentEl.addEventListener("input", () => {
      b.html = contentEl.innerHTML;
      if (b.type === "code" && contentEl._syncCodeHighlight) {
        contentEl._syncCodeHighlight();
      }
      if (checkLiveMarkdownShortcut(contentEl, b, w, rootEl)) return;
      checkInlineMarkdownOnSpace(contentEl, b, w);
      updateSlashMenu(contentEl, b, w, rootEl);
      updateMentionMenu(contentEl, b, w, rootEl);
      if (b.type === "checkbox") syncBlockStrikeMetricsLocal();
      if (typeof activeNoteFind !== "undefined" && activeNoteFind && activeNoteFind.widgetEl && activeNoteFind.widgetEl.contains(rootEl)) {
        refreshNoteFindMatches(false);
      }
      scheduleSave();
    });

    // İçerik içindeki linklere Ctrl+Tıkla ile gidilebilsin; spoiler tıklamayla açılıp kapansın; @/[[ pill tıklamaları çalışsın
    contentEl.addEventListener("click", (e) => {
      const notePill = e.target && e.target.closest ? e.target.closest(".inline-note-mention") : null;
      if (notePill && notePill.dataset.noteId) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof bringNoteToFront === "function") {
          bringNoteToFront(notePill.dataset.noteId);
        }
        return;
      }
      const datePill = e.target && e.target.closest ? e.target.closest(".inline-date-mention") : null;
      if (datePill && datePill.dataset.date) {
        e.preventDefault();
        e.stopPropagation();
        const dp = String(datePill.dataset.date).split("-").map(Number);
        const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
        if (calW && dp.length === 3 && !isNaN(dp[0]) && !isNaN(dp[1])) {
          calW.calYear = dp[0];
          calW.calMonth = dp[1] - 1;
        }
        if (document.body.classList.contains("mobile-ui-active") && window.NHMobile && typeof window.NHMobile.setTab === "function") {
          window.NHMobile.setTab("calendar");
        } else if (typeof switchPage === "function") {
          switchPage("calendar");
        }
        return;
      }
      const link = e.target && e.target.closest ? e.target.closest("a") : null;
      if (link && (e.ctrlKey || e.metaKey) && link.href) {
        e.preventDefault();
        window.open(link.href, "_blank", "noopener,noreferrer");
        return;
      }
      const sp = e.target && e.target.closest ? e.target.closest(".spoiler-text") : null;
      if (sp) {
        sp.classList.toggle("revealed");
      }
    });
    contentEl.addEventListener("mouseover", (e) => {
      const link = e.target && e.target.closest ? e.target.closest("a") : null;
      if (link && !link.title) link.title = "Açmak için Ctrl+Tıkla: " + (link.getAttribute("href") || "");
    });

    contentEl.addEventListener("paste", (e) => {
      const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
      const imgItem = items.find((it) => it.kind === "file" && it.type && it.type.startsWith("image/"));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (file && typeof fileToDataURL === "function") {
          e.preventDefault();
          e.stopPropagation();
          fileToDataURL(file).then((dataUrl) => {
            insertInlineImageBlock(b, w, rootEl, dataUrl);
          });
          return;
        }
      }
      const text = e.clipboardData && e.clipboardData.getData("text/plain");
      if (b.type === "code") {
        if (text != null) {
          e.preventDefault();
          pushNoteBlockHistory(w, b.id, false);
          document.execCommand("insertText", false, text);
          b.html = contentEl.innerHTML;
          scheduleSave();
        }
        return;
      }
      // Notion tarzı Akıllı URL Yapıştırma: seçili metin varsa bağlantıya sarar, yoksa tıklanabilir link ekler
      const trimmedPaste = text ? text.trim() : "";
      if (trimmedPaste && /^https?:\/\/[^\s<>"]+$/i.test(trimmedPaste)) {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && contentEl.contains(sel.anchorNode)) {
          e.preventDefault();
          pushNoteBlockHistory(w, b.id, false);
          const range = sel.getRangeAt(0);
          const selText = !sel.isCollapsed ? sel.toString() : "";
          const label = selText || trimmedPaste;
          const a = document.createElement("a");
          a.className = "nh-smart-link";
          a.href = trimmedPaste;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.title = trimmedPaste + " (Açmak için Ctrl+Tıkla)";
          a.textContent = label;
          range.deleteContents();
          range.insertNode(a);
          const spaceNode = document.createTextNode(selText ? "" : "\u00A0");
          if (spaceNode.nodeValue) a.after(spaceNode);
          const newRange = document.createRange();
          newRange.setStartAfter(spaceNode.nodeValue ? spaceNode : a);
          newRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(newRange);
          b.html = contentEl.innerHTML;
          scheduleSave();
          return;
        }
      }
      // Çok satırlı yapıştırmada satırları akıllıca ayrı Notion bloklarına böl
      if (text && /\r?\n/.test(text)) {
        const pastedLines = text.replace(/\r\n/g, "\n").split("\n");
        const nonEmpty = pastedLines.filter((l, idx) => l.trim() !== "" || (idx > 0 && idx < pastedLines.length - 1));
        if (nonEmpty.length > 1) {
          e.preventDefault();
          pushNoteBlockHistory(w, b.id, false);
          const parseLineToBlock = (rawLine) => {
            const tr = rawLine.trim();
            let m;
            if ((m = tr.match(/^###\s+(.+)$/))) return makeBlock("h3", { html: escapeHtml(m[1]) });
            if ((m = tr.match(/^##\s+(.+)$/))) return makeBlock("h2", { html: escapeHtml(m[1]) });
            if ((m = tr.match(/^#\s+(.+)$/))) return makeBlock("h1", { html: escapeHtml(m[1]) });
            if ((m = tr.match(/^[-*]?\s*\[([ xX])\]\s*(.*)$/))) return makeBlock("checkbox", { checked: m[1].toLowerCase() === "x", html: escapeHtml(m[2]) });
            if ((m = tr.match(/^[-*•]\s+(.+)$/))) return makeBlock("bulleted", { html: escapeHtml(m[1]) });
            if ((m = tr.match(/^\d+\.\s+(.+)$/))) return makeBlock("numbered", { html: escapeHtml(m[1]) });
            if ((m = tr.match(/^>\s+(.+)$/))) return makeBlock("quote", { html: escapeHtml(m[1]) });
            return makeBlock("paragraph", { html: escapeHtml(rawLine) });
          };
          const newBlocks = nonEmpty.map(parseLineToBlock);
          const info = findBlockAndParent(w.blocks, b.id);
          if (info) {
            const curEmpty = !(contentEl.textContent || "").trim();
            if (curEmpty && b.type === "paragraph") {
              info.parent.splice(info.index, 1, ...newBlocks);
            } else {
              info.parent.splice(info.index + 1, 0, ...newBlocks);
            }
            rerenderBlockEditor(w, rootEl);
            const lastB = newBlocks[newBlocks.length - 1];
            if (lastB) focusBlock(lastB.id, false, rootEl);
          }
          return;
        }
      }
      // Web'den kopyalanan yabancı beyaz arka plan/font stillerini temizle (düz metin yapıştır)
      const htmlData = e.clipboardData && e.clipboardData.getData("text/html");
      if (htmlData && text != null) {
        e.preventDefault();
        pushNoteBlockHistory(w, b.id, false);
        document.execCommand("insertText", false, text);
        b.html = contentEl.innerHTML;
        scheduleSave();
      }
    });

    contentEl.addEventListener("blur", () => {
      setTimeout(() => {
        if (activeSlashState && activeSlashState.block.id === b.id) {
          closeSlashMenu();
        }
        if (activeMentionState && activeMentionState.block.id === b.id) {
          closeMentionMenu();
        }
      }, 150);
    });

    contentEl.addEventListener("pointerdown", (e) => e.stopPropagation());
    contentEl.addEventListener("dragstart", (e) => { if (e.target.closest(".note-ref")) e.preventDefault(); });
    contentEl.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      contentEl.focus();
      openFormatMenu(contentEl, b, w, rootEl, e.clientX, e.clientY);
    });
    wireBlockKeydown(contentEl, b, w, rootEl);

    if (b.type === "checkbox" && prefixEl) {
      if (b.checked) {
        requestAnimationFrame(() => syncBlockStrikeMetricsLocal());
      }
      prefixEl.addEventListener("change", () => {
        pushNoteBlockHistory(w, b.id, false);
        b.checked = prefixEl.checked;
        syncBlockStrikeMetricsLocal();
        contentEl.classList.toggle("block-done", b.checked);
        scheduleSave();
      });
    }

    if (b.type === "code") {
      const codeBox = document.createElement("div");
      codeBox.className = "block-code-box";
      const codeHeader = document.createElement("div");
      codeHeader.className = "block-code-header";
      codeHeader.contentEditable = "false";
      const langLabel = b.lang || "KOD";
      codeHeader.innerHTML =
        '<button type="button" class="block-code-badge" title="Kod dilini değiştirmek için tıkla">' + escapeHtml(langLabel) + '</button>' +
        '<button type="button" class="block-code-copy-btn" title="Kodu Kopyala">' + ICON.copy + ' <span>Kopyala</span></button>';

      const codeStage = document.createElement("div");
      codeStage.className = "block-code-stage";
      const highlightPre = document.createElement("pre");
      highlightPre.className = "block-code-highlight";
      highlightPre.setAttribute("aria-hidden", "true");

      const extractEditableCodeText = (el) => {
        if (!el) return "";
        if (el.isConnected && el.innerText != null) return el.innerText;
        const html = el.innerHTML || "";
        if (!html) return "";
        const tmp = document.createElement("div");
        tmp.innerHTML = html
          .replace(/<br\s*\/?>/gi, "\n")
          .replace(/<\/(div|p)>/gi, "\n");
        return (tmp.textContent || "").replace(/\n$/, "");
      };
      const syncCodeHighlight = () => {
        const raw = extractEditableCodeText(contentEl);
        highlightPre.innerHTML = highlightCodeHtml(raw, b.lang || "KOD");
      };
      contentEl._syncCodeHighlight = syncCodeHighlight;

      const langBtn = codeHeader.querySelector(".block-code-badge");
      langBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const curIdx = CODE_LANGS.indexOf(b.lang || "KOD");
        b.lang = CODE_LANGS[(curIdx + 1) % CODE_LANGS.length];
        langBtn.textContent = b.lang;
        syncCodeHighlight();
        scheduleSave();
      });
      const copyBtn = codeHeader.querySelector(".block-code-copy-btn");
      copyBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const codeTxt = contentEl.innerText || contentEl.textContent || "";
        copyTextToClipboardSafe(codeTxt);
        const spanEl = copyBtn.querySelector("span");
        if (spanEl) spanEl.textContent = "✓ Kopyalandı";
        copyBtn.classList.add("copied");
        setTimeout(() => {
          if (spanEl) spanEl.textContent = "Kopyala";
          copyBtn.classList.remove("copied");
        }, 1400);
      });
      codeBox.appendChild(codeHeader);
      codeStage.appendChild(highlightPre);
      codeStage.appendChild(contentEl);
      codeBox.appendChild(codeStage);
      line.appendChild(codeBox);
      syncCodeHighlight();
    } else if (b.type === "callout") {
      const calloutBox = document.createElement("div");
      calloutBox.className = "block-callout-box";
      const cColor = b.calloutColor || "#38BDF8";
      calloutBox.style.setProperty("--callout-color", cColor);
      const iconBtn = document.createElement("button");
      iconBtn.type = "button";
      iconBtn.className = "block-callout-icon-btn";
      iconBtn.contentEditable = "false";
      iconBtn.title = "Vurgu ikonunu/rengini değiştirmek için tıkla";
      iconBtn.textContent = b.calloutIcon || "💡";
      iconBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        pushNoteBlockHistory(w, b.id, false);
        const curIdx = CALLOUT_PRESETS.findIndex((p) => p.icon === (b.calloutIcon || "💡"));
        const nextPreset = CALLOUT_PRESETS[(curIdx + 1) % CALLOUT_PRESETS.length];
        b.calloutIcon = nextPreset.icon;
        b.calloutColor = nextPreset.color;
        iconBtn.textContent = b.calloutIcon;
        calloutBox.style.setProperty("--callout-color", b.calloutColor);
        scheduleSave();
      });
      calloutBox.appendChild(iconBtn);
      calloutBox.appendChild(contentEl);
      line.appendChild(calloutBox);
    } else {
      line.appendChild(contentEl);
    }

    wrap.appendChild(line);
    wrap.addEventListener("contextmenu", (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      openFormatMenu(contentEl, b, w, rootEl, e.clientX, e.clientY);
    });

    if (b.type === "toggle") {
      const childWrap = document.createElement("div");
      childWrap.className = "block-children" + (b.collapsed ? " collapsed" : "");
      (b.children || []).forEach((cb) => childWrap.appendChild(renderBlock(cb, w, rootEl)));
      if (!b.collapsed) {
        const addChildBtn = document.createElement("button");
        addChildBtn.type = "button";
        addChildBtn.className = "toggle-add-child-btn";
        addChildBtn.contentEditable = "false";
        addChildBtn.textContent = "+ Alt öğe";
        addChildBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          pushNoteBlockHistory(w, b.id, false);
          if (!Array.isArray(b.children)) b.children = [];
          const child = makeBlock("paragraph", { html: "" });
          b.children.push(child);
          rerenderBlockEditor(w, rootEl);
          focusBlock(child.id, true);
        });
        childWrap.appendChild(addChildBtn);
      }
      wrap.appendChild(childWrap);
    }
    return wrap;
  }

  function wireTextWidget(el, w, rootEl) {
    if (!w.blocks) w.blocks = migrateContentToBlocks(w.content);
    rerenderBlockEditor(w, rootEl);

    // Editörün alt boş alanına tıklayınca son bloğa odaklan (son blok tablo/görsel/ayırıcı ise altına yeni paragraf aç)
    rootEl.addEventListener("click", (e) => {
      if (e.target !== rootEl) return;
      if (!w.blocks || !w.blocks.length) {
        w.blocks = [makeBlock("paragraph", { html: "" })];
        rerenderBlockEditor(w, rootEl);
      }
      const lastB = w.blocks[w.blocks.length - 1];
      if (!lastB || ["table", "image", "divider", "noteref", "row"].includes(lastB.type)) {
        pushNoteBlockHistory(w, lastB ? lastB.id : null, false);
        const nb = makeBlock("paragraph", { html: "" });
        w.blocks.push(nb);
        rerenderBlockEditor(w, rootEl);
        focusBlock(nb.id, true, rootEl);
      } else {
        focusBlock(lastB.id, false, rootEl);
      }
    });

    const overlay = el.querySelector(".pw-lock-overlay");
    if (overlay) {
      overlay.addEventListener("pointerdown", (e) => e.stopPropagation());
      const pwInput = overlay.querySelector(".pw-unlock-input");
      const unlockBtn = overlay.querySelector(".pw-unlock-btn");
      function tryUnlock() {
        if (checkNotePassword(w, pwInput.value)) {
          w.pwLocked = false;
          overlay.style.display = "none";
          pwInput.value = "";
          pwInput.placeholder = "Şifre";
          scheduleSave();
        } else {
          pwInput.value = "";
          pwInput.placeholder = "Yanlış şifre";
        }
      }
      unlockBtn.addEventListener("click", tryUnlock);
      pwInput.addEventListener("keydown", (e) => { if (e.key === "Enter") tryUnlock(); });
    }
  }

  /* ================= Seçili Metinde Yüzen Mini Format Barı ================= */
  let floatBarEl = null;
  let floatBarCtx = null;
  let floatBarTimer = null;

  function ensureFloatingFormatBar() {
    if (floatBarEl && document.body.contains(floatBarEl)) return floatBarEl;
    floatBarEl = document.createElement("div");
    floatBarEl.className = "nh-float-format-bar";
    floatBarEl.setAttribute("role", "toolbar");
    floatBarEl.innerHTML =
      '<button type="button" class="nh-ffb-turn" data-cmd="turnIntoMenu" title="Blok türünü değiştir"><span class="nh-ffb-turn-label">Metin</span> ▾</button>' +
      '<span class="nh-ffb-sep"></span>' +
      '<button type="button" data-cmd="bold" title="Kalın (Ctrl+B)"><b>B</b></button>' +
      '<button type="button" data-cmd="italic" title="İtalik (Ctrl+I)"><i>I</i></button>' +
      '<button type="button" data-cmd="underline" title="Altı Çizili (Ctrl+U)"><u>U</u></button>' +
      '<button type="button" data-cmd="strike" title="Üstü Çizili"><s>S</s></button>' +
      '<span class="nh-ffb-sep"></span>' +
      '<button type="button" data-cmd="inlineCode" title="Satır İçi Kod">&lt;/&gt;</button>' +
      '<button type="button" data-cmd="highlight" title="Metni Vurgula">' + ICON.highlighter + '</button>' +
      '<button type="button" data-cmd="link" title="Bağlantı Ekle">' + ICON.link + '</button>' +
      '<button type="button" data-cmd="spoiler" title="Sansürlü Metin">' + ICON.eye + '</button>' +
      '<button type="button" data-cmd="clearFormat" title="Biçimi Temizle">T̸</button>';

    floatBarEl.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });

    floatBarEl.addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-cmd]");
      if (!btn || !floatBarCtx) return;
      e.preventDefault();
      e.stopPropagation();
      const cmd = btn.dataset.cmd;
      const { contentEl, block, w, rootEl } = floatBarCtx;
      if (cmd === "turnIntoMenu") {
        const bRect = btn.getBoundingClientRect();
        hideFloatingFormatBar();
        openBlockActionMenu(block, w, rootEl, { getBoundingClientRect: () => bRect });
        return;
      }
      const sel = window.getSelection();
      const savedRange = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      if (cmd === "link") hideFloatingFormatBar();
      await applyFormatCommand(cmd, contentEl, block, w, rootEl, savedRange);
      if (cmd !== "link" && cmd !== "spoiler") {
        syncFloatingFormatBarStates(contentEl);
      } else {
        hideFloatingFormatBar();
      }
    });

    document.body.appendChild(floatBarEl);
    return floatBarEl;
  }

  function hideFloatingFormatBar() {
    if (floatBarEl) floatBarEl.classList.remove("open");
    floatBarCtx = null;
  }

  function syncFloatingFormatBarStates(contentEl) {
    if (!floatBarEl) return;
    const cmds = [
      ["bold", "bold"],
      ["italic", "italic"],
      ["underline", "underline"],
      ["strike", "strikeThrough"],
    ];
    cmds.forEach(([attr, docCmd]) => {
      const btn = floatBarEl.querySelector('button[data-cmd="' + attr + '"]');
      if (!btn) return;
      let active = false;
      try { active = document.queryCommandState(docCmd); } catch (e) {}
      btn.classList.toggle("active", !!active);
    });
    const codeBtn = floatBarEl.querySelector('button[data-cmd="inlineCode"]');
    if (codeBtn) {
      const sel = window.getSelection();
      let inCode = false;
      if (sel && sel.rangeCount) {
        const anc = sel.getRangeAt(0).commonAncestorContainer;
        const ancEl = anc.nodeType === 1 ? anc : anc.parentElement;
        const hit = ancEl && ancEl.closest ? ancEl.closest("code.inline-code, code") : null;
        inCode = !!(hit && contentEl && contentEl.contains(hit));
      }
      codeBtn.classList.toggle("active", inCode);
    }
  }

  function updateFloatingFormatBar() {
    if (document.body.classList.contains("invisible-mode") || document.querySelector(".popover") || document.querySelector(".slash-cmd-menu")) {
      hideFloatingFormatBar();
      return;
    }
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed || !sel.toString().trim()) {
      hideFloatingFormatBar();
      return;
    }
    const range = sel.getRangeAt(0);
    const anc = range.commonAncestorContainer;
    const ancEl = anc.nodeType === 1 ? anc : anc.parentElement;
    const contentEl = ancEl && ancEl.closest ? ancEl.closest(".block-editable") : null;
    if (!contentEl) {
      hideFloatingFormatBar();
      return;
    }
    const itemEl = contentEl.closest(".block-item[data-id]");
    const rootEl = contentEl.closest(".block-editor-root");
    const widgetEl = contentEl.closest(".widget[data-id]");
    if (!itemEl || !rootEl || !widgetEl) {
      hideFloatingFormatBar();
      return;
    }
    if (itemEl.classList.contains("block-type-code")) {
      hideFloatingFormatBar();
      return;
    }
    const w = typeof getWidgetById === "function" ? getWidgetById(widgetEl.dataset.id) : null;
    if (!w || !w.blocks) {
      hideFloatingFormatBar();
      return;
    }
    const info = findBlockAndParent(w.blocks, itemEl.dataset.id);
    if (!info || !info.block) {
      hideFloatingFormatBar();
      return;
    }

    const rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideFloatingFormatBar();
      return;
    }

    const bar = ensureFloatingFormatBar();
    floatBarCtx = { contentEl, block: info.block, w, rootEl };
    const turnLbl = bar.querySelector(".nh-ffb-turn-label");
    if (turnLbl) turnLbl.textContent = BLOCK_TYPE_LABELS[info.block.type] || "Metin";
    syncFloatingFormatBarStates(contentEl);
    bar.classList.add("open");

    const barRect = bar.getBoundingClientRect();
    const barW = barRect.width || 240;
    const barH = barRect.height || 34;
    let left = rect.left + rect.width / 2 - barW / 2;
    left = Math.max(10, Math.min(window.innerWidth - barW - 10, left));
    let top = rect.top - barH - 8;
    if (top < 10) top = rect.bottom + 8;
    bar.style.left = Math.round(left) + "px";
    bar.style.top = Math.round(top) + "px";
  }

  document.addEventListener("selectionchange", () => {
    clearTimeout(floatBarTimer);
    floatBarTimer = setTimeout(updateFloatingFormatBar, 60);
  });
  window.addEventListener("scroll", hideFloatingFormatBar, true);
  window.addEventListener("resize", hideFloatingFormatBar);

  /* ================= Not İçi Arama (Ctrl+F — Non-Destructive CSS.highlights) ================= */
  let activeNoteFind = null; // { widgetEl, barEl, inputEl, countEl, ranges, idx }

  function clearNoteFindHighlights() {
    if (typeof CSS !== "undefined" && CSS.highlights) {
      CSS.highlights.delete("note-find-match");
      CSS.highlights.delete("note-find-active");
    }
  }

  function closeNoteFindBar(returnFocus) {
    clearNoteFindHighlights();
    if (!activeNoteFind) return;
    const { barEl, widgetEl, ranges, idx } = activeNoteFind;
    let activeTargetEl = null;
    if (returnFocus && ranges && ranges.length) {
      const r = ranges[((idx % ranges.length) + ranges.length) % ranges.length];
      if (r && r.startContainer) {
        const host = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
        if (host && host.closest) activeTargetEl = host.closest(".block-editable, .block-table-cell");
      }
    }
    if (barEl && barEl.parentNode) barEl.remove();
    activeNoteFind = null;
    if (returnFocus && widgetEl) {
      const target = (activeTargetEl && widgetEl.contains(activeTargetEl)) ? activeTargetEl : widgetEl.querySelector(".block-editable");
      if (target) target.focus();
    }
  }

  function collectNoteFindRanges(rootEl, query) {
    const ranges = [];
    const q = (query || "").toLocaleLowerCase("tr-TR");
    if (!q || !rootEl) return ranges;
    const targets = rootEl.querySelectorAll(".block-editable, .block-table-cell");
    targets.forEach((el) => {
      if (el.offsetParent === null || el.closest(".block-children.collapsed")) return;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes = [];
      let fullText = "";
      let node;
      while ((node = walker.nextNode())) {
        const val = node.nodeValue || "";
        if (!val) continue;
        const start = fullText.length;
        fullText += val;
        nodes.push({ node, start, end: fullText.length });
      }
      if (!fullText) return;
      const lower = fullText.toLocaleLowerCase("tr-TR");
      const findNodeOffset = (pos) => {
        for (let i = 0; i < nodes.length; i++) {
          if (pos <= nodes[i].end) return { node: nodes[i].node, offset: Math.max(0, pos - nodes[i].start) };
        }
        const last = nodes[nodes.length - 1];
        return { node: last.node, offset: last.end - last.start };
      };
      let from = 0;
      while (from <= lower.length - q.length) {
        const pos = lower.indexOf(q, from);
        if (pos === -1) break;
        const sPos = findNodeOffset(pos);
        const ePos = findNodeOffset(pos + q.length);
        try {
          const r = document.createRange();
          r.setStart(sPos.node, sPos.offset);
          r.setEnd(ePos.node, ePos.offset);
          ranges.push(r);
        } catch (err) { /* yoksay */ }
        from = pos + q.length;
      }
    });
    return ranges;
  }

  function applyNoteFindHighlights(scrollToActive) {
    clearNoteFindHighlights();
    if (!activeNoteFind) return;
    const { ranges, idx, countEl } = activeNoteFind;
    if (!ranges.length) {
      countEl.textContent = activeNoteFind.inputEl.value ? "0/0" : "";
      return;
    }
    const safeIdx = ((idx % ranges.length) + ranges.length) % ranges.length;
    activeNoteFind.idx = safeIdx;
    countEl.textContent = (safeIdx + 1) + "/" + ranges.length;

    if (typeof CSS !== "undefined" && CSS.highlights && typeof Highlight === "function") {
      const allH = new Highlight(...ranges);
      const actH = new Highlight(ranges[safeIdx]);
      CSS.highlights.set("note-find-match", allH);
      CSS.highlights.set("note-find-active", actH);
    }

    if (scrollToActive) {
      const activeRange = ranges[safeIdx];
      const host = activeRange.startContainer.nodeType === 1
        ? activeRange.startContainer
        : activeRange.startContainer.parentElement;
      if (host && typeof host.scrollIntoView === "function") {
        host.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }
  }

  function refreshNoteFindMatches(scrollToActive) {
    if (!activeNoteFind) return;
    const rootEl = activeNoteFind.widgetEl.querySelector(".block-editor-root");
    activeNoteFind.ranges = collectNoteFindRanges(rootEl, activeNoteFind.inputEl.value);
    if (activeNoteFind.idx >= activeNoteFind.ranges.length) activeNoteFind.idx = 0;
    applyNoteFindHighlights(scrollToActive);
  }

  function stepNoteFind(delta) {
    if (!activeNoteFind || !activeNoteFind.ranges.length) return;
    activeNoteFind.idx = (activeNoteFind.idx + delta + activeNoteFind.ranges.length) % activeNoteFind.ranges.length;
    applyNoteFindHighlights(true);
  }

  function openNoteFindBar(widgetEl) {
    if (!widgetEl) return;
    if (activeNoteFind && activeNoteFind.widgetEl === widgetEl) {
      activeNoteFind.inputEl.focus();
      activeNoteFind.inputEl.select();
      return;
    }
    closeNoteFindBar(false);
    const rootEl = widgetEl.querySelector(".block-editor-root");
    if (!rootEl || !rootEl.parentNode) return;

    const bar = document.createElement("div");
    bar.className = "note-find-bar";
    bar.innerHTML =
      '<input type="text" class="note-find-input" placeholder="Not içinde ara..." spellcheck="false">' +
      '<span class="note-find-count"></span>' +
      '<button type="button" class="note-find-btn note-find-prev" title="Önceki (Shift+Enter)">↑</button>' +
      '<button type="button" class="note-find-btn note-find-next" title="Sonraki (Enter)">↓</button>' +
      '<button type="button" class="note-find-btn note-find-close" title="Kapat (Esc)">' + ICON.close + '</button>';

    bar.addEventListener("pointerdown", (e) => e.stopPropagation());
    rootEl.parentNode.insertBefore(bar, rootEl);

    const inputEl = bar.querySelector(".note-find-input");
    const countEl = bar.querySelector(".note-find-count");

    activeNoteFind = { widgetEl, barEl: bar, inputEl, countEl, ranges: [], idx: 0 };

    // Eğer metin seçiliyse aramayı seçili kelimeyle doldur
    const sel = window.getSelection();
    const selText = sel && !sel.isCollapsed ? sel.toString().trim() : "";
    if (selText && selText.length <= 60 && !selText.includes("\n")) {
      inputEl.value = selText;
    }

    inputEl.addEventListener("input", () => {
      activeNoteFind.idx = 0;
      refreshNoteFindMatches(true);
    });
    inputEl.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        inputEl.select();
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closeNoteFindBar(true);
      } else if (e.key === "Enter") {
        e.preventDefault();
        stepNoteFind(e.shiftKey ? -1 : 1);
      }
    });
    bar.querySelector(".note-find-prev").addEventListener("click", () => stepNoteFind(-1));
    bar.querySelector(".note-find-next").addEventListener("click", () => stepNoteFind(1));
    bar.querySelector(".note-find-close").addEventListener("click", () => closeNoteFindBar(true));

    inputEl.focus();
    inputEl.select();
    if (inputEl.value) refreshNoteFindMatches(true);
  }
