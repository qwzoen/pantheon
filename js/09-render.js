"use strict";
/* 09-render.js — Widget render
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Render ================= */
  function renderAll() {
    canvasInner.querySelectorAll(".widget").forEach((oldEl) => {
      if (oldEl._ro) {
        try { oldEl._ro.disconnect(); } catch (e) {}
        oldEl._ro = null;
      }
    });
    canvasInner.innerHTML = "";
    const connSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    connSvg.setAttribute("id", "connections-svg");
    connSvg.setAttribute("class", "connections-svg");
    connSvg.setAttribute("width", "1");
    connSvg.setAttribute("height", "1");
    connSvg.setAttribute("aria-hidden", "true");
    canvasInner.appendChild(connSvg);
    const activeWs = state.activeWorkspaceId || "home";
    let visibleCount = 0;
    state.widgets.forEach((w) => {
      if (!w.hidden && (w.workspaceId || "home") === activeWs) {
        visibleCount++;
        canvasInner.appendChild(buildWidgetEl(w));
      }
    });
    renderConnections();
    updateCanvasEmptyHint(visibleCount === 0);
  }

  function updateCanvasEmptyHint(show) {
    let hint = document.getElementById("canvas-empty-hint");
    if (!show) {
      if (hint) hint.remove();
      return;
    }
    if (!hint && canvasEl) {
      hint = document.createElement("div");
      hint.id = "canvas-empty-hint";
      hint.className = "canvas-empty-hint";
      canvasEl.appendChild(hint);
    }
    if (!hint) return;
    const activeWs = (state && state.activeWorkspaceId) || "home";
    const wsObj = (state && state.workspaces || []).find((x) => x.id === activeWs);
    const wsName = wsObj ? wsObj.name : "ana_ekran";
    hint.innerHTML =
      '<div class="ceh-box">' +
        '<div class="ceh-title"><span class="pfx">~/</span>' + escapeHtml(wsName) + ' — Boş Çalışma Alanı</div>' +
        '<div class="ceh-sub">Boş alana <b>sağ tıklayarak</b>, sağ üstteki <b>+</b> tuşuyla veya <b>dosya/resim sürükleyerek</b> ilk widget\'ı ekle</div>' +
        '<button type="button" class="ceh-add-btn">+ Widget Ekle</button>' +
      '</div>';
    const btn = hint.querySelector(".ceh-add-btn");
    if (btn) {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const addBtn = document.getElementById("cp-add");
        openAddMenu(addBtn || btn, { x: e.clientX, y: e.clientY });
      });
    }
  }

  function buildImageCardHtml(w) {
    const hasImg = !!w.imageSrc;
    return (
      '<div class="image-card-content">' +
        '<div class="image-card-stage">' +
          '<img class="image-card-img" src="' + (hasImg ? w.imageSrc : "") + '" alt="" draggable="false" style="display:' + (hasImg ? "block" : "none") + ';">' +
          '<label class="image-card-empty" style="display:' + (hasImg ? "none" : "flex") + ';">' +
            '<span class="image-card-empty-ico">' + ICON.image + '</span>' +
            '<span>Görsel seç veya buraya sürükle</span>' +
            '<input type="file" class="image-card-file-input" accept="image/*" style="display:none;">' +
          '</label>' +
          '<label class="image-card-change-btn" title="Görseli Değiştir" style="display:' + (hasImg ? "flex" : "none") + ';">' +
            ICON.image +
            '<input type="file" class="image-card-file-input" accept="image/*" style="display:none;">' +
          '</label>' +
          '<button type="button" class="image-card-remove-btn" title="Görseli Kaldır" style="display:' + (hasImg ? "flex" : "none") + ';">' + ICON.close + '</button>' +
        '</div>' +
        '<input type="text" class="image-card-caption" placeholder="Kanıt / görsel notu..." value="' + escapeHtml(w.content || "") + '">' +
      '</div>'
    );
  }

  function wireImageCardWidget(el, w) {
    const wrap = el.querySelector(".image-card-content");
    if (!wrap) return;
    wrap.addEventListener("pointerdown", (e) => e.stopPropagation());
    const fileInputs = wrap.querySelectorAll(".image-card-file-input");
    const imgEl = wrap.querySelector(".image-card-img");
    const emptyEl = wrap.querySelector(".image-card-empty");
    const changeBtn = wrap.querySelector(".image-card-change-btn");
    const removeBtn = wrap.querySelector(".image-card-remove-btn");
    const captionInput = wrap.querySelector(".image-card-caption");
    fileInputs.forEach((inp) => {
      inp.addEventListener("change", async (e) => {
        if (w.locked) { inp.value = ""; showToast("Kart kilitli"); return; }
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const dataUrl = await fileToDataURL(file);
        pushUndoSnapshot();
        w.imageSrc = dataUrl;
        if (!w.title || w.title === "Kanıt / Görsel" || w.title === "Görsel Kartı") {
          w.title = file.name.replace(/\.[^/.]+$/, "");
          const tbName = el.querySelector(".tb-name");
          if (tbName) {
            tbName.value = w.title;
            tbName.size = Math.max(1, w.title.length);
          }
          renderAllNotesList();
        }
        if (imgEl) { imgEl.src = dataUrl; imgEl.style.display = "block"; }
        if (emptyEl) emptyEl.style.display = "none";
        if (changeBtn) changeBtn.style.display = "flex";
        if (removeBtn) removeBtn.style.display = "flex";
        if (typeof fitImageCardToNaturalSize === "function") {
          fitImageCardToNaturalSize(w, el, dataUrl);
        }
        inp.value = "";
        scheduleSave();
      });
    });
    if (removeBtn) {
      removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (w.locked) { showToast("Kart kilitli"); return; }
        pushUndoSnapshot();
        w.imageSrc = null;
        if (imgEl) { imgEl.src = ""; imgEl.style.display = "none"; }
        if (emptyEl) emptyEl.style.display = "flex";
        if (changeBtn) changeBtn.style.display = "none";
        removeBtn.style.display = "none";
        fileInputs.forEach((inp) => { inp.value = ""; });
        scheduleSave();
      });
    }
    if (captionInput) {
      captionInput.addEventListener("input", (e) => {
        if (w.locked) { e.target.value = w.content || ""; return; }
        w.content = e.target.value;
        scheduleSave();
      });
    }
  }

  function buildWidgetEl(w) {
    updateCanvasEmptyHint(false);
    const el = document.createElement("div");
    el.className = "widget" + (w.collapsed ? " collapsed" : "") + (w.pinned ? " is-pinned" : "") + (w.locked ? " is-locked" : "") + (w.type === "image" ? " widget-type-image" : "");
    el.dataset.id = w.id;
    el.dataset.type = w.type || "generic";
    el.style.left = w.x + "px";
    el.style.top = w.y + "px";
    el.style.width = w.w + "px";
    el.style.height = w.h + "px";
    el.style.zIndex = w.z;
    if (w.borderColor) el.style.borderColor = w.borderColor;

    const isCyber = state.activeStylePack === "cyberpunk";
    const lockTitle = isCyber ? "ACCESS DENIED" : "Kilitli Not";
    const lockBtnLabel = isCyber ? "[ enter ]" : "Kilidi Aç";

    const contentHtml = w.type === "text"
      ? '<div class="block-editor-root"></div>' +
        '<div class="pw-lock-overlay" style="display:' + (isNoteLocked(w) ? "flex" : "none") + '">' +
          '<div class="pw-lock-title">' + lockTitle + '</div>' +
          '<div class="pw-lock-sub">şifre gerekli</div>' +
          '<div class="pw-unlock-row"><span class="pw-prompt">&gt;</span><input type="password" class="pw-unlock-input" placeholder="şifre"></div>' +
          '<button class="pw-unlock-btn">' + lockBtnLabel + '</button>' +
        "</div>"
      : w.type === "calendar"
      ? buildCalendarHtml(w)
      : w.type === "timepie"
      ? buildTimePieHtml(w)
      : w.type === "clock"
      ? buildClockHtml(w)
      : w.type === "money"
      ? buildMoneyHtml(w)
      : w.type === "habit"
      ? buildHabitHtml(w)
      : w.type === "countdown"
      ? buildCountdownHtml(w)
      : w.type === "today"
      ? buildTodayHtml(w)
      : w.type === "image"
      ? buildImageCardHtml(w)
      : w.type === "spotify"
      ? buildSpotifyHtml(w)
      : w.type === "weather"
      ? buildWeatherHtml(w)
      : w.type === "bookmarks"
      ? buildBookmarksHtml(w)
      : w.type === "series"
      ? buildSeriesHtml(w)
      : w.type === "sticky"
      ? '<div class="sticky-content" contenteditable="true" spellcheck="false">' + (w.content || "") + "</div>"
      : w.type === "pensettings"
      ? '<div class="pen-settings-content">' +
          '<div class="ps-row">' +
            '<div class="fm-color-swatch-wrap">' +
              '<div class="fm-color-swatch-visual"></div>' +
              '<input type="color" class="fm-color-hidden ps-color-hidden">' +
            "</div>" +
            '<input type="text" class="ps-hex-input" maxlength="7">' +
          "</div>" +
          '<div class="ps-section-label">Favori Renkler</div>' +
          '<div class="ps-favs"></div>' +
          '<div class="ps-section-label">Son Kullanılanlar</div>' +
          '<div class="ps-recents"></div>' +
          '<label><span>Kalınlık <b class="ps-width-val">3px</b></span> <input type="range" class="ps-width" min="1" max="20" step="1"></label>' +
          '<label><span>Şeffaflık <b class="ps-opacity-val">%100</b></span> <input type="range" class="ps-opacity" min="0.1" max="1" step="0.05"></label>' +
          '<div class="ps-mode-row">' +
            '<button class="ps-mode-btn" data-mode="pen" title="Serbest Kalem">' + ICON.pencil + '</button>' +
            '<button class="ps-mode-btn" data-mode="highlighter" title="Fosforlu">' + ICON.highlighter + '</button>' +
            '<button class="ps-mode-btn" data-mode="eraser" title="Silgi">' + ICON.eraser + '</button>' +
            '<button class="ps-mode-btn" data-mode="stamp" title="Damga">' + ICON.stamp + '</button>' +
          "</div>" +
          '<div class="ps-section-label">Şekil Araçları</div>' +
          '<div class="ps-mode-row">' +
            '<button class="ps-mode-btn" data-mode="line" title="Düz Çizgi (Shift: 45° kilit)"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="20" x2="20" y2="4"/></svg></button>' +
            '<button class="ps-mode-btn" data-mode="arrow" title="Ok (Arrow)"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><line x1="5" y1="19" x2="19" y2="5"/><polyline points="11 5 19 5 19 13"/></svg></button>' +
            '<button class="ps-mode-btn" data-mode="rect" title="Dikdörtgen"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="12" rx="2"/></svg></button>' +
          "</div>" +
          '<div class="ps-stamp-row"></div>' +
          '<div class="ps-section-label">Çizim Katmanı</div>' +
          '<div class="ps-layer-row">' +
            '<button type="button" class="ps-layer-btn" data-layer="above" title="Çizimler widget\'ların üstünde görünür">Üstte</button>' +
            '<button type="button" class="ps-layer-btn" data-layer="below" title="Çizimler widget\'ların altında görünür">Altta</button>' +
            '<button type="button" class="ps-clear-strokes-btn" title="Bu sayfadaki tüm çizimleri temizle">' + ICON.trash + '</button>' +
          "</div>" +
        "</div>"
      : '<div class="widget-content">' + (document.documentElement.dataset.stylePack ? "" : "&gt; ") + 'boş widget</div>';
    const resizeHandleHtml = '<div class="resize-handle"></div>';

    el.innerHTML =
      '<div class="widget-bg-layer"></div>' +
      '<div class="widget-image-overlays"></div>' +
      '<div class="widget-pin-tack" data-side="pin" title="Dedektif Raptiyesi — İp çekmek için başka bir karta sürükle"></div>' +
      '<div class="widget-conn-ports">' +
        '<div class="conn-port port-top" data-side="top" title="Dedektif ipi çekmek için sürükle"></div>' +
        '<div class="conn-port port-right" data-side="right" title="Dedektif ipi çekmek için sürükle"></div>' +
        '<div class="conn-port port-bottom" data-side="bottom" title="Dedektif ipi çekmek için sürükle"></div>' +
        '<div class="conn-port port-left" data-side="left" title="Dedektif ipi çekmek için sürükle"></div>' +
      '</div>' +
      '<div class="widget-titlebar">' +
        '<div class="tb-left">' +
          (w.type === "text"
            ? getNoteReminderButtonHtml(w)
            : (
                '<button class="tb-icon-btn subtle tb-more-btn" title="Seçenekler">' + ICON.more + '</button>' +
                '<div class="tb-left-extra">' +
                  '<button class="tb-icon-btn dup-btn" title="Kopyala">' + ICON.copy + '</button>' +
                  '<button class="tb-icon-btn lock-btn' + (w.locked ? " lock-on" : "") + '" title="Kilitle">' + (w.locked ? ICON.lock : ICON.unlock) + "</button>" +
                  (w.type === "spotify" ? '<button class="tb-icon-btn sp-extra-settings-btn" title="Ayarlar">' + ICON.gear + '</button>' : '') +
                "</div>"
              )
          ) +
        "</div>" +
        '<div class="tb-title">' +
          '<span class="tb-emoji" title="İkon değiştir">' + getWidgetIconHtml(w.emoji, w.type) + "</span>" +
          '<span class="tb-path-prefix">~/</span>' +
          '<input class="tb-name" size="' + Math.max(1, (w.title || "").length) + '" value="' + escapeHtml(w.title) + '" />' +
        "</div>" +
        '<div class="tb-right">' +
          ((w.type === "sticky" || w.type === "today")
            ? getNoteReminderButtonHtml(w)
            : '') +
          '<button class="tb-icon-btn collapse-btn" title="Perdele">' + ICON.minus + '</button>' +
          '<button class="tb-icon-btn settings-btn" title="Ayarlar">' + ICON.gear + '</button>' +
          '<button class="tb-icon-btn close-btn" title="Kapat">' + ICON.close + '</button>' +
        "</div>" +
      "</div>" +
      contentHtml +
      resizeHandleHtml;

    const bgLayerEl = el.querySelector(".widget-bg-layer");
    applyWidgetBgLayer(w, bgLayerEl);
    const titlebarEl = el.querySelector(".widget-titlebar");
    applyTitlebarStyle(w, titlebarEl);

    el.addEventListener("mouseenter", () => { hoveredCanvasWidgetId = w.id; });
    el.addEventListener("mouseleave", () => { if (hoveredCanvasWidgetId === w.id) hoveredCanvasWidgetId = null; });

    wireWidgetEvents(el, w, bgLayerEl);
    wireWidgetConnectionEvents(el, w);

    if (w.type === "text") {
      wireTextWidget(el, w, el.querySelector(".block-editor-root"));
    } else if (w.type === "calendar") {
      wireCalendarWidget(el, w);
    } else if (w.type === "timepie") {
      wireTimePieWidget(el, w);
    } else if (w.type === "clock") {
      wireClockWidget(el, w);
    } else if (w.type === "money") {
      wireMoneyWidget(el, w);
    } else if (w.type === "habit") {
      wireHabitWidget(el, w);
    } else if (w.type === "countdown") {
      wireCountdownWidget(el, w);
    } else if (w.type === "today") {
      wireTodayWidget(el, w);
    } else if (w.type === "image") {
      wireImageCardWidget(el, w);
    } else if (w.type === "spotify") {
      wireSpotifyWidget(el, w);
    } else if (w.type === "weather") {
      wireWeatherWidget(el, w);
    } else if (w.type === "bookmarks") {
      wireBookmarksWidget(el, w);
    } else if (w.type === "series") {
      wireSeriesWidget(el, w);
    } else if (w.type === "sticky") {
      wireStickyWidget(el, w, el.querySelector(".sticky-content"));
    } else if (w.type === "pensettings") {
      wirePenSettingsWidget(el);
    }

    renderImageOverlays(el, w);

    const NARROW_TB_WIDTH = (w.type === "today" || w.type === "sticky") ? 330 : 270;
    const initW = w.w || 300;
    el.classList.toggle("narrow", initW < NARROW_WIDTH);
    el.classList.toggle("narrow-tb", initW < NARROW_TB_WIDTH);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        el.classList.toggle("narrow", entry.contentRect.width < NARROW_WIDTH);
        el.classList.toggle("narrow-tb", entry.contentRect.width < NARROW_TB_WIDTH);
        if (w.type === "clock") {
          const timeEl = el.querySelector(".clock-time");
          if (timeEl) {
            const size = Math.max(13, Math.min(entry.contentRect.width * 0.132, entry.contentRect.height * 0.32));
            timeEl.style.fontSize = size + "px";
          }
        } else if (w.type === "text" && typeof syncBlockStrikeMetrics === "function") {
          syncBlockStrikeMetrics(el);
        }
      }
      renderConnections();
    });
    ro.observe(el);
    el._ro = ro;

    return el;
  }

  /* ================= Dedektif Panosu — Bağlantı İpleri (Obsidian Canvas / Mantar Pano) ================= */
  const DETECTIVE_STRING_COLORS = [
    { hex: "#FF2E4D", label: "Dedektif Kırmızısı" },
    { hex: "#DC2626", label: "Koyu Kırmızı" },
    { hex: "#F4FF1F", label: "Neon Sarı" },
    { hex: "#00F0FF", label: "Siyan" },
    { hex: "#10B981", label: "Zümrüt" },
    { hex: "#A855F7", label: "Mor" },
    { hex: "#E2E8F0", label: "Beyaz" },
  ];

  let detectiveMode = false;
  let pendingLinkSource = null; // { widgetId, side }
  let _connPopoverTimer = null;
  let _lastConnClick = { id: null, at: 0 };

  function setDetectiveMode(on) {
    detectiveMode = !!on;
    document.body.classList.toggle("detective-mode", detectiveMode);
    const btn = document.getElementById("cp-detective");
    if (btn) btn.classList.toggle("active", detectiveMode);
    if (detectiveMode) {
      if (state && state.drawingMode && typeof setDrawingMode === "function") {
        setDrawingMode(false);
        const drawBtn = document.getElementById("cp-draw");
        if (drawBtn) drawBtn.classList.remove("active");
      }
      showToast("Dedektif İpi Modu açık — kartlardan ip çek, bük veya düzenle (Çıkış: Esc)");
    } else {
      if (_connPopoverTimer) { clearTimeout(_connPopoverTimer); _connPopoverTimer = null; }
      clearPendingLinkMode();
      document.querySelectorAll(".popover.detective-conn-popover").forEach((p) => p.remove());
    }
  }

  function getWidgetAnchorPoint(w, side) {
    const h = typeof getEffectiveWidgetH === "function" ? getEffectiveWidgetH(w) : (w.collapsed ? 36 : w.h);
    if (side === "pin" || side === "top") {
      return { x: w.x + w.w / 2, y: w.y + (side === "pin" ? 6 : 2), nx: 0, ny: -1, side: side || "top" };
    }
    if (side === "bottom") {
      return { x: w.x + w.w / 2, y: w.y + h - 2, nx: 0, ny: 1, side: "bottom" };
    }
    if (side === "left") {
      return { x: w.x + 2, y: w.y + h / 2, nx: -1, ny: 0, side: "left" };
    }
    if (side === "right") {
      return { x: w.x + w.w - 2, y: w.y + h / 2, nx: 1, ny: 0, side: "right" };
    }
    return { x: w.x + w.w / 2, y: w.y + 6, nx: 0, ny: -1, side: "pin" };
  }

  function pickBestConnectionSides(fromW, toW) {
    const h1 = typeof getEffectiveWidgetH === "function" ? getEffectiveWidgetH(fromW) : fromW.h;
    const h2 = typeof getEffectiveWidgetH === "function" ? getEffectiveWidgetH(toW) : toW.h;
    const c1x = fromW.x + fromW.w / 2, c1y = fromW.y + h1 / 2;
    const c2x = toW.x + toW.w / 2, c2y = toW.y + h2 / 2;
    const dx = c2x - c1x, dy = c2y - c1y;
    if (Math.abs(dx) > Math.abs(dy) * 0.85) {
      return dx >= 0 ? { fromSide: "right", toSide: "left" } : { fromSide: "left", toSide: "right" };
    }
    return dy >= 0 ? { fromSide: "bottom", toSide: "top" } : { fromSide: "top", toSide: "bottom" };
  }

  function lerpPt(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function trimCubicBezierPath(p0, p1, p2, p3, t0, t1) {
    if (t1 - t0 <= 0.05) return "";
    function splitRight(a, b, c, d, t) {
      const ab = lerpPt(a, b, t), bc = lerpPt(b, c, t), cd = lerpPt(c, d, t);
      const abc = lerpPt(ab, bc, t), bcd = lerpPt(bc, cd, t);
      const abcd = lerpPt(abc, bcd, t);
      return [abcd, bcd, cd, d];
    }
    function splitLeft(a, b, c, d, t) {
      const ab = lerpPt(a, b, t), bc = lerpPt(b, c, t), cd = lerpPt(c, d, t);
      const abc = lerpPt(ab, bc, t), bcd = lerpPt(bc, cd, t);
      const abcd = lerpPt(abc, bcd, t);
      return [a, ab, abc, abcd];
    }
    const r = splitRight(p0, p1, p2, p3, t0);
    const u = (t1 - t0) / Math.max(0.001, 1 - t0);
    const seg = splitLeft(r[0], r[1], r[2], r[3], u);
    return "M " + seg[0].x.toFixed(1) + " " + seg[0].y.toFixed(1) +
           " C " + seg[1].x.toFixed(1) + " " + seg[1].y.toFixed(1) +
           ", " + seg[2].x.toFixed(1) + " " + seg[2].y.toFixed(1) +
           ", " + seg[3].x.toFixed(1) + " " + seg[3].y.toFixed(1);
  }

  function trimPolylinePath(pts, trimPx) {
    if (!pts || pts.length < 2) return "";
    const out = pts.map((p) => ({ x: p.x, y: p.y }));
    let total = 0;
    for (let i = 0; i < out.length - 1; i++) {
      total += Math.hypot(out[i + 1].x - out[i].x, out[i + 1].y - out[i].y);
    }
    if (total <= trimPx * 2 + 4) return "";
    let rem = trimPx;
    while (out.length >= 2 && rem > 0) {
      const d = Math.hypot(out[1].x - out[0].x, out[1].y - out[0].y);
      if (d > rem) {
        const t = rem / d;
        out[0] = lerpPt(out[0], out[1], t);
        rem = 0;
      } else {
        rem -= d;
        out.shift();
      }
    }
    rem = trimPx;
    while (out.length >= 2 && rem > 0) {
      const n = out.length - 1;
      const d = Math.hypot(out[n].x - out[n - 1].x, out[n].y - out[n - 1].y);
      if (d > rem) {
        const t = rem / d;
        out[n] = lerpPt(out[n], out[n - 1], t);
        rem = 0;
      } else {
        rem -= d;
        out.pop();
      }
    }
    if (out.length < 2) return "";
    return "M " + out[0].x.toFixed(1) + " " + out[0].y.toFixed(1) +
      out.slice(1).map((p) => " L " + p.x.toFixed(1) + " " + p.y.toFixed(1)).join("");
  }

  function computeConnectionGeometry(p1, p2, style, conn) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy);
    const isPinToPin = p1.side === "pin" && p2.side === "pin";
    const shape = (conn && conn.shape) || "curve";
    const bendX = (conn && Number(conn.bendX)) || 0;
    const bendY = (conn && Number(conn.bendY)) || 0;
    const hasCustomBend = Math.abs(bendX) > 0.5 || Math.abs(bendY) > 0.5;
    const baseMidX = (p1.x + p2.x) / 2;
    const baseMidY = (p1.y + p2.y) / 2;
    const HIT_TRIM = 18;

    if (shape === "straight") {
      if (hasCustomBend) {
        const vx = baseMidX + bendX;
        const vy = baseMidY + bendY;
        const d = "M " + p1.x.toFixed(1) + " " + p1.y.toFixed(1) +
                  " L " + vx.toFixed(1) + " " + vy.toFixed(1) +
                  " L " + p2.x.toFixed(1) + " " + p2.y.toFixed(1);
        const hitD = trimPolylinePath([p1, { x: vx, y: vy }, p2], HIT_TRIM);
        const angleDeg = Math.atan2(p2.y - vy, p2.x - vx) * (180 / Math.PI);
        return { d, hitD, mx: vx, my: vy, angleDeg };
      }
      const d = "M " + p1.x.toFixed(1) + " " + p1.y.toFixed(1) +
                " L " + p2.x.toFixed(1) + " " + p2.y.toFixed(1);
      const hitD = trimPolylinePath([p1, p2], HIT_TRIM);
      const angleDeg = Math.atan2(dy, dx) * (180 / Math.PI);
      return { d, hitD, mx: baseMidX, my: baseMidY, angleDeg };
    }

    if (shape === "step") {
      const horizFirst = Math.abs(dx) >= Math.abs(dy);
      if (horizFirst) {
        const stepX = baseMidX + bendX;
        const my = baseMidY + bendY * 0.5;
        const d = "M " + p1.x.toFixed(1) + " " + p1.y.toFixed(1) +
                  " L " + stepX.toFixed(1) + " " + p1.y.toFixed(1) +
                  " L " + stepX.toFixed(1) + " " + p2.y.toFixed(1) +
                  " L " + p2.x.toFixed(1) + " " + p2.y.toFixed(1);
        const hitD = trimPolylinePath([p1, { x: stepX, y: p1.y }, { x: stepX, y: p2.y }, p2], HIT_TRIM);
        const angleDeg = Math.atan2(0, p2.x - stepX) * (180 / Math.PI);
        return { d, hitD, mx: stepX, my: my, angleDeg };
      } else {
        const stepY = baseMidY + bendY;
        const mx = baseMidX + bendX * 0.5;
        const d = "M " + p1.x.toFixed(1) + " " + p1.y.toFixed(1) +
                  " L " + p1.x.toFixed(1) + " " + stepY.toFixed(1) +
                  " L " + p2.x.toFixed(1) + " " + stepY.toFixed(1) +
                  " L " + p2.x.toFixed(1) + " " + p2.y.toFixed(1);
        const hitD = trimPolylinePath([p1, { x: p1.x, y: stepY }, { x: p2.x, y: stepY }, p2], HIT_TRIM);
        const angleDeg = Math.atan2(p2.y - stepY, 0) * (180 / Math.PI);
        return { d, hitD, mx: mx, my: stepY, angleDeg };
      }
    }

    if (shape === "wave") {
      const perpLen = Math.max(1, dist);
      const nx = -dy / perpLen;
      const ny = dx / perpLen;
      const amp = Math.min(130, Math.max(35, dist * 0.28)) + (bendY * 0.6);
      const c1x = p1.x + dx * 0.33 + nx * amp + bendX * 0.8;
      const c1y = p1.y + dy * 0.33 + ny * amp + bendY * 0.8;
      const c2x = p1.x + dx * 0.66 - nx * amp + bendX * 0.8;
      const c2y = p1.y + dy * 0.66 - ny * amp + bendY * 0.8;
      const d = "M " + p1.x.toFixed(1) + " " + p1.y.toFixed(1) +
                " C " + c1x.toFixed(1) + " " + c1y.toFixed(1) +
                ", " + c2x.toFixed(1) + " " + c2y.toFixed(1) +
                ", " + p2.x.toFixed(1) + " " + p2.y.toFixed(1);
      const t0 = Math.min(0.28, HIT_TRIM / Math.max(1, dist));
      const hitD = dist > 36 ? trimCubicBezierPath(p1, { x: c1x, y: c1y }, { x: c2x, y: c2y }, p2, t0, 1 - t0) : "";
      const mx = 0.125 * p1.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p2.x;
      const my = 0.125 * p1.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p2.y;
      const angleDeg = Math.atan2(p2.y - c2y, p2.x - c2x) * (180 / Math.PI);
      return { d, hitD, mx, my, angleDeg };
    }

    // Varsayılan: "curve" (Esnek Dedektif İpi — tutamaçla her yöne bükülebilir)
    let c1x, c1y, c2x, c2y;
    if (style === "string" || !style) {
      const sag = hasCustomBend ? 0 : Math.min(110, Math.max(22, dist * 0.18));
      const tension = isPinToPin ? Math.min(40, dist * 0.12) : Math.min(120, Math.max(30, dist * 0.28));
      c1x = p1.x + (p1.nx || 0) * tension + dx * 0.22 + bendX * 1.333;
      c1y = p1.y + (p1.ny || 0) * (isPinToPin ? 6 : tension * 0.6) + dy * 0.22 + sag + bendY * 1.333;
      c2x = p2.x + (p2.nx || 0) * tension - dx * 0.22 + bendX * 1.333;
      c2y = p2.y + (p2.ny || 0) * (isPinToPin ? 6 : tension * 0.6) - dy * 0.22 + sag + bendY * 1.333;
    } else {
      const tension = Math.min(160, Math.max(44, dist * 0.36));
      c1x = p1.x + (p1.nx || 0) * tension + bendX * 1.333;
      c1y = p1.y + (p1.ny || 0) * tension + bendY * 1.333;
      c2x = p2.x + (p2.nx || 0) * tension + bendX * 1.333;
      c2y = p2.y + (p2.ny || 0) * tension + bendY * 1.333;
    }

    const d = "M " + p1.x.toFixed(1) + " " + p1.y.toFixed(1) +
              " C " + c1x.toFixed(1) + " " + c1y.toFixed(1) +
              ", " + c2x.toFixed(1) + " " + c2y.toFixed(1) +
              ", " + p2.x.toFixed(1) + " " + p2.y.toFixed(1);
    const t0 = Math.min(0.28, HIT_TRIM / Math.max(1, dist));
    const hitD = dist > 36 ? trimCubicBezierPath(p1, { x: c1x, y: c1y }, { x: c2x, y: c2y }, p2, t0, 1 - t0) : "";
    const mx = 0.125 * p1.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p2.x;
    const my = 0.125 * p1.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p2.y;
    const tx = p2.x - c2x;
    const ty = p2.y - c2y;
    const angleDeg = Math.atan2(ty, tx) * (180 / Math.PI);
    return { d, hitD, mx, my, angleDeg };
  }

  function renderConnections(livePreview) {
    let svg = document.getElementById("connections-svg");
    if (!svg && canvasInner) {
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("id", "connections-svg");
      svg.setAttribute("class", "connections-svg");
      svg.setAttribute("width", "1");
      svg.setAttribute("height", "1");
      canvasInner.insertBefore(svg, canvasInner.firstChild);
    }
    if (!svg) return;

    if (!Array.isArray(state.connections)) state.connections = [];
    if (!livePreview && state.connections.length === 0) {
      if (!svg.firstChild && !document.querySelector("#canvas-inner .widget.has-connection")) return;
    }

    const activeWs = state.activeWorkspaceId || "home";

    // Hangi widget'ların aktif sayfada görünür bağlantısı olduğunu işaretle (raptiye görünümü için)
    const connectedWidgetIds = new Set();
    state.connections.forEach((c) => {
      const fW = getWidgetById(c.fromId);
      const tW = getWidgetById(c.toId);
      if (!fW || !tW || fW.hidden || tW.hidden) return;
      if ((fW.workspaceId || "home") !== activeWs || (tW.workspaceId || "home") !== activeWs) return;
      connectedWidgetIds.add(c.fromId);
      connectedWidgetIds.add(c.toId);
    });
    document.querySelectorAll("#canvas-inner .widget").forEach((wEl) => {
      wEl.classList.toggle("has-connection", connectedWidgetIds.has(wEl.dataset.id));
    });

    let html = "";
    state.connections.forEach((conn) => {
      const fromW = getWidgetById(conn.fromId);
      const toW = getWidgetById(conn.toId);
      if (!fromW || !toW || fromW.hidden || toW.hidden) return;
      if ((fromW.workspaceId || "home") !== activeWs || (toW.workspaceId || "home") !== activeWs) return;

      let fSide = conn.fromSide || "pin";
      let tSide = conn.toSide || "pin";
      if (fSide === "auto" || tSide === "auto") {
        const best = pickBestConnectionSides(fromW, toW);
        if (fSide === "auto") fSide = best.fromSide;
        if (tSide === "auto") tSide = best.toSide;
      }

      const p1 = getWidgetAnchorPoint(fromW, fSide);
      const p2 = getWidgetAnchorPoint(toW, tSide);
      const color = conn.color || "#FF2E4D";
      const style = conn.style || "string";
      const strokeW = Number(conn.width) || 2.2;
      const isAnim = !!conn.animated;
      const geom = computeConnectionGeometry(p1, p2, style, conn);
      const dashAttr = (style === "dashed" || isAnim) ? ' stroke-dasharray="7 5"' : "";

      let arrowHtml = "";
      if (style === "arrow" || style === "dashed" || style === "both") {
        arrowHtml +=
          '<polygon class="detective-arrow-head" points="0,0 -11,-5 -9,0 -11,5" fill="' + color + '" transform="translate(' + p2.x.toFixed(1) + ',' + p2.y.toFixed(1) + ') rotate(' + geom.angleDeg.toFixed(1) + ')" />';
      }
      if (style === "both") {
        const startAngleDeg = Math.atan2(p1.y - geom.my, p1.x - geom.mx) * 180 / Math.PI;
        arrowHtml +=
          '<polygon class="detective-arrow-head" points="0,0 -11,-5 -9,0 -11,5" fill="' + color + '" transform="translate(' + p1.x.toFixed(1) + ',' + p1.y.toFixed(1) + ') rotate(' + startAngleDeg.toFixed(1) + ')" />';
      }

      const labelText = (conn.label || "").trim();
      const labelHtml = labelText
        ? '<g class="detective-label-group" data-conn-id="' + conn.id + '" transform="translate(' + geom.mx.toFixed(1) + ',' + geom.my.toFixed(1) + ')">' +
            '<title>Tıkla: ayarlar · Dedektif modunda sürükle: bük · Çift tık: sıfırla</title>' +
            '<rect class="detective-label-bg" x="' + (-Math.max(24, labelText.length * 3.8 + 10)) + '" y="-11" width="' + Math.max(48, labelText.length * 7.6 + 20) + '" height="22" rx="6" stroke="' + color + '" />' +
            '<text class="detective-label-text" x="0" y="4" text-anchor="middle">' + escapeHtml(labelText) + '</text>' +
          '</g>'
        : '<circle class="detective-mid-handle" data-conn-id="' + conn.id + '" cx="' + geom.mx.toFixed(1) + '" cy="' + geom.my.toFixed(1) + '" r="5" fill="' + color + '"><title>İpi bükmek için sürükle · Ayarlar için tıkla · Sıfırlamak için çift tıkla</title></circle>';

      html +=
        '<g class="detective-conn-group" data-conn-id="' + conn.id + '">' +
          '<path class="detective-string-shadow" d="' + geom.d + '" stroke-width="' + (strokeW + 2.4).toFixed(1) + '" />' +
          '<path class="detective-string-line' + (isAnim ? " is-animated" : "") + '" d="' + geom.d + '" stroke="' + color + '" stroke-width="' + strokeW.toFixed(1) + '"' + dashAttr + ' />' +
          (geom.hitD ? '<path class="detective-string-hit" data-conn-id="' + conn.id + '" d="' + geom.hitD + '" />' : '') +
          arrowHtml +
          '<circle class="detective-pin-head" cx="' + p1.x.toFixed(1) + '" cy="' + p1.y.toFixed(1) + '" r="5" fill="' + color + '" />' +
          '<circle class="detective-pin-core" cx="' + p1.x.toFixed(1) + '" cy="' + p1.y.toFixed(1) + '" r="1.8" />' +
          '<circle class="detective-pin-head" cx="' + p2.x.toFixed(1) + '" cy="' + p2.y.toFixed(1) + '" r="5" fill="' + color + '" />' +
          '<circle class="detective-pin-core" cx="' + p2.x.toFixed(1) + '" cy="' + p2.y.toFixed(1) + '" r="1.8" />' +
          labelHtml +
        '</g>';
    });

    if (livePreview) {
      const geom = computeConnectionGeometry(livePreview.p1, livePreview.p2, "string", null);
      html +=
        '<g class="detective-conn-preview">' +
          '<path class="detective-string-shadow" d="' + geom.d + '" />' +
          '<path class="detective-string-line is-preview" d="' + geom.d + '" stroke="' + (livePreview.color || "#FF2E4D") + '" stroke-dasharray="6 4" />' +
          '<circle class="detective-pin-head" cx="' + livePreview.p1.x.toFixed(1) + '" cy="' + livePreview.p1.y.toFixed(1) + '" r="5.5" fill="' + (livePreview.color || "#FF2E4D") + '" />' +
          '<circle class="detective-pin-head" cx="' + livePreview.p2.x.toFixed(1) + '" cy="' + livePreview.p2.y.toFixed(1) + '" r="5.5" fill="' + (livePreview.color || "#FF2E4D") + '" />' +
        '</g>';
    }

    svg.innerHTML = html;

    svg.querySelectorAll(".detective-string-hit, .detective-mid-handle, .detective-label-group").forEach((hitEl) => {
      // İpin üzerine gelince bağlı iki kartı canlı vurgula
      hitEl.addEventListener("mouseenter", () => {
        const conn = (state.connections || []).find((c) => c.id === hitEl.dataset.connId);
        if (!conn) return;
        [conn.fromId, conn.toId].forEach((wid) => {
          const wEl = typeof getWidgetEl === "function" ? getWidgetEl(wid) : null;
          if (wEl) wEl.classList.add("conn-hover-linked");
        });
      });
      hitEl.addEventListener("mouseleave", () => {
        document.querySelectorAll(".widget.conn-hover-linked").forEach((el) => el.classList.remove("conn-hover-linked"));
      });
      hitEl.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const connId = hitEl.dataset.connId;
        const conn = (state.connections || []).find((c) => c.id === connId);
        if (!conn) return;
        if (!detectiveMode) {
          if (hitEl.classList.contains("detective-label-group") || hitEl.classList.contains("detective-mid-handle")) {
            e.stopPropagation();
            openConnectionPopover(conn, e.clientX, e.clientY);
          }
          return;
        }
        e.stopPropagation();
        startStringBendDrag(e, conn);
      });
      hitEl.addEventListener("dblclick", (e) => {
        if (!detectiveMode) return;
        e.preventDefault();
        e.stopPropagation();
        if (_connPopoverTimer) { clearTimeout(_connPopoverTimer); _connPopoverTimer = null; }
        _lastConnClick = { id: null, at: 0 };
        const connId = hitEl.dataset.connId;
        const conn = (state.connections || []).find((c) => c.id === connId);
        if (!conn) return;
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        closeAnyPopover();
        conn.bendX = 0;
        conn.bendY = 0;
        renderConnections();
        scheduleSave();
        showToast("İp kavisi sıfırlandı");
      });
      hitEl.addEventListener("contextmenu", (e) => {
        if (!detectiveMode) return;
        e.preventDefault();
        e.stopPropagation();
        if (_connPopoverTimer) { clearTimeout(_connPopoverTimer); _connPopoverTimer = null; }
        const connId = hitEl.dataset.connId;
        deleteConnectionById(connId);
      });
    });
  }

  function startStringBendDrag(e, conn) {
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origBendX = Number(conn.bendX) || 0;
    let baseBendY = Number(conn.bendY) || 0;
    const shape = conn.shape || "curve";
    const style = conn.style || "string";
    if (shape === "curve" && style === "string" && Math.abs(origBendX) <= 0.5 && Math.abs(baseBendY) <= 0.5) {
      const fW = getWidgetById(conn.fromId);
      const tW = getWidgetById(conn.toId);
      if (fW && tW) {
        let fSide = conn.fromSide || "pin", tSide = conn.toSide || "pin";
        if (fSide === "auto" || tSide === "auto") {
          const best = pickBestConnectionSides(fW, tW);
          if (fSide === "auto") fSide = best.fromSide;
          if (tSide === "auto") tSide = best.toSide;
        }
        const p1 = getWidgetAnchorPoint(fW, fSide);
        const p2 = getWidgetAnchorPoint(tW, tSide);
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const naturalSag = Math.min(110, Math.max(22, dist * 0.18));
        baseBendY = naturalSag / 1.333;
      }
    }
    let moved = false;

    function onMove(ev) {
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      if (!moved && Math.hypot(dx, dy) > 4) {
        moved = true;
        if (_connPopoverTimer) { clearTimeout(_connPopoverTimer); _connPopoverTimer = null; }
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        closeAnyPopover();
      }
      if (moved) {
        conn.bendX = Math.round(origBendX + dx);
        conn.bendY = Math.round(baseBendY + dy);
        renderConnections();
      }
    }

    function cleanup() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    }

    function onCancel() {
      cleanup();
      if (moved) scheduleSave();
    }

    function onUp(ev) {
      cleanup();
      if (moved) {
        scheduleSave();
        return;
      }
      const now = Date.now();
      if (_lastConnClick.id === conn.id && (now - _lastConnClick.at) < 320) {
        if (_connPopoverTimer) { clearTimeout(_connPopoverTimer); _connPopoverTimer = null; }
        _lastConnClick = { id: null, at: 0 };
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        closeAnyPopover();
        conn.bendX = 0;
        conn.bendY = 0;
        renderConnections();
        scheduleSave();
        showToast("İp kavisi sıfırlandı");
      } else {
        _lastConnClick = { id: conn.id, at: now };
        const cx = ev.clientX, cy = ev.clientY;
        if (_connPopoverTimer) clearTimeout(_connPopoverTimer);
        _connPopoverTimer = setTimeout(() => {
          _connPopoverTimer = null;
          if (detectiveMode) openConnectionPopover(conn, cx, cy);
        }, 230);
      }
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }

  function createConnection(fromId, fromSide, toId, toSide, opts) {
    if (!fromId || !toId || fromId === toId) return null;
    if (!Array.isArray(state.connections)) state.connections = [];
    const exists = state.connections.find((c) =>
      (c.fromId === fromId && c.toId === toId && c.fromSide === fromSide && c.toSide === toSide) ||
      (c.fromId === toId && c.toId === fromId && c.fromSide === toSide && c.toSide === fromSide)
    );
    if (exists) return exists;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    const conn = Object.assign({
      id: uid("conn"),
      fromId: fromId,
      fromSide: fromSide || "pin",
      toId: toId,
      toSide: toSide || "pin",
      color: "#FF2E4D",
      style: "string",
      shape: "curve",
      bendX: 0,
      bendY: 0,
      label: "",
    }, opts || {});
    state.connections.push(conn);
    renderConnections();
    scheduleSave();
    return conn;
  }

  function deleteConnectionById(connId) {
    if (!Array.isArray(state.connections)) return;
    const idx = state.connections.findIndex((c) => c.id === connId);
    if (idx === -1) return;
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    state.connections.splice(idx, 1);
    closeAnyPopover();
    renderConnections();
    scheduleSave();
    showToast("Bağlantı ipi kesildi (Geri al: Ctrl+Z)");
  }

  function openConnectionPopover(conn, clientX, clientY) {
    closeAnyPopover();
    const pop = document.createElement("div");
    pop.className = "popover detective-conn-popover";
    const swatchesHtml = DETECTIVE_STRING_COLORS.map((c) =>
      '<button type="button" class="dcp-color-swatch' + ((conn.color || "#FF2E4D").toUpperCase() === c.hex ? " active" : "") + '" data-color="' + c.hex + '" style="background:' + c.hex + '" title="' + c.label + '"></button>'
    ).join("");
    const curStyle = conn.style || "string";
    const curShape = conn.shape || "curve";
    pop.innerHTML =
      '<div class="panel-header"><span>Dedektif İpi Ayarları</span><button class="panel-close-btn">' + ICON.close + '</button></div>' +
      '<div class="dcp-row">' +
        '<input type="text" class="dcp-label-input" placeholder="İp etiketi (ör: Kanıt #1, Sebep)..." maxlength="32" value="' + escapeHtml(conn.label || "") + '">' +
      '</div>' +
      '<div class="dcp-row">' +
        '<span class="dcp-sub">İp Rengi</span>' +
        '<div class="dcp-swatches">' +
          swatchesHtml +
          '<input type="color" class="dcp-color-custom" value="' + (conn.color || "#FF2E4D") + '" title="Özel Renk">' +
        '</div>' +
      '</div>' +
      '<div class="dcp-row">' +
        '<span class="dcp-sub">İp Şekli (Ortadaki noktayı sürükleyerek bükebilirsin)</span>' +
        '<div class="dcp-shape-btns">' +
          '<button type="button" class="dcp-shape-btn' + (curShape === "curve" ? " active" : "") + '" data-shape="curve">Kavisli</button>' +
          '<button type="button" class="dcp-shape-btn' + (curShape === "straight" ? " active" : "") + '" data-shape="straight">Gergin / Kırık</button>' +
          '<button type="button" class="dcp-shape-btn' + (curShape === "step" ? " active" : "") + '" data-shape="step">Dik Açılı</button>' +
          '<button type="button" class="dcp-shape-btn' + (curShape === "wave" ? " active" : "") + '" data-shape="wave">S-Dalga</button>' +
        '</div>' +
      '</div>' +
      '<div class="dcp-row">' +
        '<span class="dcp-sub">Çizgi & Ok Stili</span>' +
        '<div class="dcp-style-btns">' +
          '<button type="button" class="dcp-style-btn' + (curStyle === "string" ? " active" : "") + '" data-style="string">İp (Düz)</button>' +
          '<button type="button" class="dcp-style-btn' + (curStyle === "arrow" ? " active" : "") + '" data-style="arrow">Tek Ok</button>' +
          '<button type="button" class="dcp-style-btn' + (curStyle === "both" ? " active" : "") + '" data-style="both">Çift Ok ⇄</button>' +
          '<button type="button" class="dcp-style-btn' + (curStyle === "dashed" ? " active" : "") + '" data-style="dashed">Kesikli</button>' +
        '</div>' +
      '</div>' +
      '<div class="dcp-row">' +
        '<span class="dcp-sub">Kalınlık & Akış</span>' +
        '<div class="dcp-style-btns">' +
          '<button type="button" class="dcp-width-btn' + ((Number(conn.width) || 2.2) <= 1.7 ? " active" : "") + '" data-width="1.5">İnce</button>' +
          '<button type="button" class="dcp-width-btn' + ((Number(conn.width) || 2.2) > 1.7 && (Number(conn.width) || 2.2) < 3.2 ? " active" : "") + '" data-width="2.4">Orta</button>' +
          '<button type="button" class="dcp-width-btn' + ((Number(conn.width) || 2.2) >= 3.2 ? " active" : "") + '" data-width="4">Kalın</button>' +
          '<button type="button" class="dcp-anim-btn' + (conn.animated ? " active" : "") + '">Akışkan</button>' +
        '</div>' +
      '</div>' +
      '<div class="dcp-actions">' +
        '<button type="button" class="dcp-reset-bend-btn" title="Elle yapılan bükülme/kavis şeklini sıfırla">' + ICON.undo + ' Şekli Sıfırla</button>' +
        '<button type="button" class="dcp-reverse-btn" title="Başlangıç ve bitiş yönünü değiştir">' + ICON.repeat + ' Yönü Çevir</button>' +
        '<button type="button" class="danger dcp-delete-btn">' + ICON.trash + ' İpi Kes</button>' +
      '</div>';

    positionPopoverAt(pop, clientX, clientY);
    pop.querySelector(".panel-close-btn").addEventListener("click", () => pop.remove());

    let pushedConnLabelUndo = false;
    const labelInp = pop.querySelector(".dcp-label-input");
    labelInp.addEventListener("input", (e) => {
      if (!pushedConnLabelUndo) {
        pushedConnLabelUndo = true;
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      }
      conn.label = e.target.value;
      renderConnections();
      scheduleSave();
    });
    labelInp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); pop.remove(); }
    });

    pop.querySelectorAll(".dcp-color-swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        conn.color = btn.dataset.color;
        pop.querySelectorAll(".dcp-color-swatch").forEach((b) => b.classList.toggle("active", b === btn));
        pop.querySelector(".dcp-color-custom").value = conn.color;
        renderConnections();
        scheduleSave();
      });
    });
    let pushedConnColorUndo = false;
    pop.querySelector(".dcp-color-custom").addEventListener("input", (e) => {
      if (!pushedConnColorUndo) {
        pushedConnColorUndo = true;
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      }
      conn.color = e.target.value;
      pop.querySelectorAll(".dcp-color-swatch").forEach((b) => b.classList.remove("active"));
      renderConnections();
      scheduleSave();
    });

    pop.querySelectorAll(".dcp-shape-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        conn.shape = btn.dataset.shape;
        pop.querySelectorAll(".dcp-shape-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderConnections();
        scheduleSave();
      });
    });

    pop.querySelectorAll(".dcp-style-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        conn.style = btn.dataset.style;
        pop.querySelectorAll(".dcp-style-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderConnections();
        scheduleSave();
      });
    });

    pop.querySelectorAll(".dcp-width-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        conn.width = parseFloat(btn.dataset.width) || 2.4;
        pop.querySelectorAll(".dcp-width-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderConnections();
        scheduleSave();
      });
    });

    const animBtn = pop.querySelector(".dcp-anim-btn");
    if (animBtn) {
      animBtn.addEventListener("click", () => {
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        conn.animated = !conn.animated;
        animBtn.classList.toggle("active", conn.animated);
        renderConnections();
        scheduleSave();
      });
    }

    pop.querySelector(".dcp-reset-bend-btn").addEventListener("click", () => {
      if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      conn.bendX = 0;
      conn.bendY = 0;
      renderConnections();
      scheduleSave();
      showToast("İp şekli sıfırlandı");
    });

    pop.querySelector(".dcp-reverse-btn").addEventListener("click", () => {
      if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
      const tmpId = conn.fromId, tmpSide = conn.fromSide;
      conn.fromId = conn.toId; conn.fromSide = conn.toSide;
      conn.toId = tmpId; conn.toSide = tmpSide;
      renderConnections();
      scheduleSave();
    });

    pop.querySelector(".dcp-delete-btn").addEventListener("click", () => {
      deleteConnectionById(conn.id);
    });
  }

  function startConnectionDrag(e, fromW, fromSide) {
    e.preventDefault();
    e.stopPropagation();
    closeAnyPopover();
    document.body.classList.add("is-dragging-connection");
    const p1 = getWidgetAnchorPoint(fromW, fromSide);
    let currentTarget = null;

    function clientToWorld(cx, cy) {
      const rect = canvasEl.getBoundingClientRect();
      return {
        x: cx - rect.left - camera.x,
        y: cy - rect.top - camera.y,
      };
    }

    function findTargetAtClient(cx, cy) {
      const elUnder = document.elementFromPoint(cx, cy);
      if (!elUnder) return null;
      const portEl = elUnder.closest(".conn-port, .widget-pin-tack");
      const widgetEl = elUnder.closest(".widget");
      if (!widgetEl || widgetEl.dataset.id === fromW.id) return null;
      const targetW = getWidgetById(widgetEl.dataset.id);
      if (!targetW) return null;
      if (portEl && portEl.dataset.side) {
        return { widget: targetW, widgetEl, side: portEl.dataset.side };
      }
      if (fromSide === "pin") {
        return { widget: targetW, widgetEl, side: "pin" };
      }
      const best = pickBestConnectionSides(fromW, targetW);
      return { widget: targetW, widgetEl, side: best.toSide };
    }

    function onMove(ev) {
      document.querySelectorAll(".widget.conn-drop-target").forEach((x) => x.classList.remove("conn-drop-target"));
      currentTarget = findTargetAtClient(ev.clientX, ev.clientY);
      let p2;
      if (currentTarget) {
        currentTarget.widgetEl.classList.add("conn-drop-target");
        p2 = getWidgetAnchorPoint(currentTarget.widget, currentTarget.side);
      } else {
        const wp = clientToWorld(ev.clientX, ev.clientY);
        p2 = { x: wp.x, y: wp.y, nx: 0, ny: 0, side: "pin" };
      }
      renderConnections({ p1, p2, color: "#FF2E4D" });
    }

    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      document.body.classList.remove("is-dragging-connection");
      document.querySelectorAll(".widget.conn-drop-target").forEach((x) => x.classList.remove("conn-drop-target"));
      if (currentTarget && currentTarget.widget && currentTarget.widget.id !== fromW.id) {
        createConnection(fromW.id, fromSide, currentTarget.widget.id, currentTarget.side);
        showToast("Dedektif ipi bağlandı (Düzenlemek için ipe tıkla)");
      } else {
        renderConnections();
      }
    }

    function onCancel() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      document.body.classList.remove("is-dragging-connection");
      document.querySelectorAll(".widget.conn-drop-target").forEach((x) => x.classList.remove("conn-drop-target"));
      renderConnections();
    }

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }

  function wireWidgetConnectionEvents(el, w) {
    const pinTack = el.querySelector(".widget-pin-tack");
    const ports = el.querySelectorAll(".conn-port");

    if (pinTack) {
      pinTack.addEventListener("pointerdown", (e) => {
        if (!detectiveMode || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startY = e.clientY;
        let startedDrag = false;

        function onCheckMove(ev) {
          if (!startedDrag && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 4) {
            startedDrag = true;
            window.removeEventListener("pointermove", onCheckMove);
            window.removeEventListener("pointerup", onCheckUp);
            window.removeEventListener("pointercancel", onCheckCancel);
            startConnectionDrag(ev, w, "pin");
          }
        }
        function onCheckCancel() {
          window.removeEventListener("pointermove", onCheckMove);
          window.removeEventListener("pointerup", onCheckUp);
          window.removeEventListener("pointercancel", onCheckCancel);
        }
        function onCheckUp() {
          onCheckCancel();
          if (!startedDrag) {
            w.pinned = !w.pinned;
            el.classList.toggle("is-pinned", w.pinned);
            scheduleSave();
            showToast(w.pinned ? "Raptiye takıldı" : "Raptiye çıkarıldı");
          }
        }
        window.addEventListener("pointermove", onCheckMove);
        window.addEventListener("pointerup", onCheckUp);
        window.addEventListener("pointercancel", onCheckCancel);
      });
    }

    ports.forEach((port) => {
      port.addEventListener("pointerdown", (e) => {
        if (!detectiveMode || e.button !== 0) return;
        startConnectionDrag(e, w, port.dataset.side || "top");
      });
    });
  }

  function clearPendingLinkMode() {
    pendingLinkSource = null;
    document.body.classList.remove("is-linking-mode");
    document.querySelectorAll(".widget.is-link-source").forEach((x) => x.classList.remove("is-link-source"));
  }
