"use strict";
/* 16-ayarlar-paneli.js — Renk seçici, genel ayarlar paneli, sürümler paneli
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ---- Gradient renk seçici yardımcıları ---- */
  let gpActiveTarget = "accent";
  function gpHexToRgb(hex) {
    let h = String(hex || "").replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    const n = parseInt(h, 16) || 0;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  function gpRgbToHex(r, g, b) {
    return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();
  }
  function gpHexToHsv(hex) {
    const c = gpHexToRgb(hex);
    const R = c.r / 255, G = c.g / 255, B = c.b / 255;
    const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
    let h = 0;
    if (d) {
      if (max === R) h = ((G - B) / d) % 6;
      else if (max === G) h = (B - R) / d + 2;
      else h = (R - G) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h: h, s: max ? d / max : 0, v: max };
  }
  function gpHsvToHex(h, s, v) {
    const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return gpRgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }
  function gpPushRecent(c) {
    if (!c) return;
    c = c.toUpperCase();
    if (!state.recentColors) state.recentColors = [];
    state.recentColors = state.recentColors.filter((x) => String(x).toUpperCase() !== c);
    state.recentColors.unshift(c);
    if (state.recentColors.length > 8) state.recentColors.length = 8;
  }
  function gpSwatchesHtml(list, isFav) {
    if (!list || !list.length) return '<div class="gp-empty">Henüz yok</div>';
    return list.slice(0, isFav ? 12 : 8).map((c) =>
      '<div class="gp-sw-wrap"><button type="button" class="gp-sw" data-color="' + escapeHtml(c) + '" style="background:' + escapeHtml(c) + '" title="' + escapeHtml(c) + '"></button>' +
      (isFav ? '<button type="button" class="gp-sw-del" data-color="' + escapeHtml(c) + '" title="Favoriden çıkar">' + ICON.close + '</button>' : "") +
      "</div>"
    ).join("");
  }

  function wireGradientPickers(pop) {
    pop.querySelectorAll(".gp-wrap").forEach((wrap) => {
      const packId = wrap.dataset.pack;
      const sv = wrap.querySelector(".gp-sv"), svThumb = wrap.querySelector(".gp-sv-thumb");
      const hue = wrap.querySelector(".gp-hue"), hueThumb = wrap.querySelector(".gp-hue-thumb");
      const hexIn = wrap.querySelector(".gp-hex"), preview = wrap.querySelector(".gp-preview");
      const recentsEl = wrap.querySelector(".gp-recents"), favsEl = wrap.querySelector(".gp-favs");

      const curAccent = (currentAccent() || "#6366F1").toUpperCase();
      const curAccent2 = (currentAccentSecondary() || curAccent || "#818CF8").toUpperCase();
      const curBg = (currentAppBgColor() || "#08050C").toUpperCase();
      const curGlow = (currentGlowColor() || curAccent || "#6366F1").toUpperCase();

      const colors = {
        accent: curAccent.startsWith("#") ? curAccent : colorStrToHex(curAccent),
        accent2: curAccent2.startsWith("#") ? curAccent2 : colorStrToHex(curAccent2),
        bg: curBg.startsWith("#") ? curBg : colorStrToHex(curBg),
        glow: curGlow.startsWith("#") ? curGlow : colorStrToHex(curGlow),
      };

      let target = gpActiveTarget || "accent";
      if (packId === "apple" && target !== "accent" && target !== "bg") target = "accent";
      if (!colors[target]) target = "accent";
      let hsv = gpHexToHsv(colors[target]);

      function render() {
        const hex = colors[target];
        sv.style.setProperty("--gp-hue", hsv.h);
        svThumb.style.left = (hsv.s * 100) + "%";
        svThumb.style.top = ((1 - hsv.v) * 100) + "%";
        svThumb.style.background = hex;
        hueThumb.style.left = (hsv.h / 360 * 100) + "%";
        hueThumb.style.background = "hsl(" + hsv.h + ",100%,50%)";
        if (document.activeElement !== hexIn) hexIn.value = hex;
        preview.style.background = hex;
        wrap.querySelectorAll(".gp-target").forEach((b) => {
          b.classList.toggle("active", b.dataset.target === target);
          const dot = b.querySelector(".gp-target-dot");
          if (dot && colors[b.dataset.target]) dot.style.background = colors[b.dataset.target];
        });
      }
      function renderSide() {
        recentsEl.innerHTML = gpSwatchesHtml(state.recentColors || [], false);
        favsEl.innerHTML = gpSwatchesHtml(state.favoriteColors || [], true);
      }
      function commitLive() {
        if (target === "accent") {
          state.accent = colors.accent;
          if (!state.customColors) state.customColors = {};
          state.customColors.accent = colors.accent;
          applyAccent();
          applyCustomColors();
          if (packId === "apple") {
            colors.accent2 = colors.accent;
            state.accentSecondary = colors.accent;
            applyAccentSecondary();
          }
        } else if (target === "accent2") {
          state.accentSecondary = colors.accent2;
          applyAccentSecondary();
        } else if (target === "bg") {
          state.appBackground = Object.assign({}, state.appBackground, { color: colors.bg });
          state.customColors = Object.assign({}, state.customColors, { "bg-app": colors.bg });
          applyAppBackground();
        } else if (target === "glow") {
          state.glow = Object.assign({}, state.glow, { color: colors.glow });
          applyGlow();
        }

        if (target !== "bg") {
          const obj = { accent: colors.accent, accent2: colors.accent2, glow: colors.glow || colors.accent };
          if (packId === "cyberpunk") { state.cyberCustomColor = obj; state.cyberColorPreset = "custom"; }
          else if (packId === "apple") { state.appleCustomColor = obj; state.appleColorPreset = "custom"; }
          else { state.linearCustomColor = obj; state.linearColorPreset = "custom"; }
          pop.querySelectorAll(".linear-preset-btn.active, .cyber-preset-btn.active, .apple-preset-btn.active").forEach((b) => b.classList.remove("active"));
        }
        noteManualDesignChange();
      }
      function finish() {
        gpPushRecent(colors[target]);
        scheduleSave();
        renderSide();
      }
      function setColor(hex) {
        colors[target] = hex.toUpperCase();
        hsv = gpHexToHsv(colors[target]);
        render();
        commitLive();
        finish();
      }
      function drag(el, onPos) {
        el.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          e.stopPropagation();
          try { el.setPointerCapture(e.pointerId); } catch (_) {}
          const move = (ev) => {
            const r = el.getBoundingClientRect();
            const rw = r.width || 1, rh = r.height || 1;
            const x = Math.max(0, Math.min(1, (ev.clientX - r.left) / rw));
            const y = Math.max(0, Math.min(1, (ev.clientY - r.top) / rh));
            onPos(x, y);
            colors[target] = gpHsvToHex(hsv.h, hsv.s, hsv.v);
            render();
            commitLive();
          };
          const up = () => {
            el.removeEventListener("pointermove", move);
            el.removeEventListener("pointerup", up);
            el.removeEventListener("pointercancel", up);
            finish();
          };
          move(e);
          el.addEventListener("pointermove", move);
          el.addEventListener("pointerup", up);
          el.addEventListener("pointercancel", up);
        });
      }
      drag(sv, (x, y) => { hsv.s = x; hsv.v = 1 - y; });
      drag(hue, (x) => { hsv.h = Math.min(359.9, x * 360); });

      wrap.querySelectorAll(".gp-target").forEach((b) => {
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          target = b.dataset.target;
          gpActiveTarget = target;
          hsv = gpHexToHsv(colors[target]);
          render();
        });
      });
      hexIn.addEventListener("keydown", (e) => { if (e.key === "Enter") hexIn.blur(); e.stopPropagation(); });
      hexIn.addEventListener("change", () => {
        let v = hexIn.value.trim();
        if (v[0] !== "#") v = "#" + v;
        if (/^#[0-9a-fA-F]{6}$/.test(v)) setColor(v);
        else hexIn.value = colors[target];
      });
      wrap.querySelector(".gp-side").addEventListener("click", (e) => {
        e.stopPropagation();
        const del = e.target.closest(".gp-sw-del");
        if (del) {
          state.favoriteColors = (state.favoriteColors || []).filter((x) => x !== del.dataset.color);
          scheduleSave();
          renderSide();
          return;
        }
        const sw = e.target.closest(".gp-sw");
        if (sw) { setColor(sw.dataset.color); return; }
        if (e.target.closest(".gp-fav-add")) {
          if (!state.favoriteColors) state.favoriteColors = [];
          const c = colors[target];
          if (!state.favoriteColors.some((x) => String(x).toUpperCase() === c)) state.favoriteColors.push(c);
          scheduleSave();
          renderSide();
        }
      });

      render();
      renderSide();
    });
  }

  let _skinFileListenerBound = false;
  function bindSkinFileInputOnce() {
    if (_skinFileListenerBound) return;
    _skinFileListenerBound = true;
    document.addEventListener("change", (e) => {
      const fIn = e.target && e.target.closest ? e.target.closest(".skin-pack-file-input") : null;
      if (!fIn) return;
      const file = fIn.files && fIn.files[0];
      if (!file) return;
      file.text().then((txt) => {
        try {
          const pack = window.NHTheme && window.NHTheme.importSkin ? window.NHTheme.importSkin(txt, file.name) : null;
          if (typeof showToast === "function") {
            showToast('"' + (pack ? pack.label : file.name) + '" skin paketi uygulandı');
          }
          const panel = fIn.closest(".global-settings-panel");
          const anchorEl = (panel && panel._anchorEl) ? panel._anchorEl : document.getElementById("cp-settings");
          if (typeof reopenGlobalSettings === "function") reopenGlobalSettings(anchorEl);
        } catch (err) {
          if (typeof showToast === "function") {
            showToast("Skin yüklenemedi: " + (err && err.message ? err.message : "Geçersiz dosya"), true);
          }
        }
      }).catch(() => {
        if (typeof showToast === "function") showToast("Skin dosyası okunamadı.", true);
      }).finally(() => {
        fIn.value = "";
      });
    });
  }

  function downloadSkinPackFile(skinObj) {
    if (!skinObj) return;
    const jsonText = JSON.stringify(skinObj, null, 2);
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = ((skinObj.id || "pantheon-skin").replace(/[^a-z0-9_-]+/gi, "-")) + ".pantheon-skin.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  function openSkinPasteModal(anchorEl) {
    const prev = document.querySelector(".skin-paste-overlay");
    if (prev) prev.remove();
    const overlay = document.createElement("div");
    overlay.className = "skin-paste-overlay";
    overlay.innerHTML =
      '<div class="skin-paste-modal" role="dialog" aria-modal="true" aria-label="AI Skin Kodu Yapıştır">' +
        '<div class="skin-paste-head">' +
          '<div>' +
            '<div class="skin-paste-title">AI Skin Paketi Yapıştır (.json / .css)</div>' +
            '<div class="skin-paste-sub">Başka bir AI’dan aldığınız pantheon-skin-v1 JSON veya @name başlık yorumlu CSS kodunu yapıştırın.</div>' +
          '</div>' +
          '<button type="button" class="skin-paste-close" title="Kapat">' + ICON.close + '</button>' +
        '</div>' +
        '<textarea class="skin-paste-textarea" spellcheck="false" placeholder=\'{\n  "schema": "pantheon-skin-v1",\n  "name": "Özel AI Skin",\n  "base": "linear",\n  "tone": "dark",\n  "tokens": { "--bg-app": "#09090B", "--accent": "#D71921" },\n  "customCss": ""\n}\'></textarea>' +
        '<div class="skin-paste-err" hidden></div>' +
        '<div class="skin-paste-actions">' +
          '<button type="button" class="skin-paste-cancel">İptal</button>' +
          '<button type="button" class="skin-paste-apply">Uygula ve Kaydet</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    const ta = overlay.querySelector(".skin-paste-textarea");
    const errEl = overlay.querySelector(".skin-paste-err");
    const closeModal = () => {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
    };
    const onKey = (ev) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        closeModal();
      }
    };
    document.addEventListener("keydown", onKey);
    overlay.addEventListener("click", (ev) => {
      if (ev.target === overlay || ev.target.closest(".skin-paste-close") || ev.target.closest(".skin-paste-cancel")) {
        closeModal();
        return;
      }
      if (ev.target.closest(".skin-paste-apply")) {
        errEl.hidden = true;
        errEl.textContent = "";
        try {
          const pack = window.NHTheme && window.NHTheme.importSkin
            ? window.NHTheme.importSkin(ta.value, "ai-pasted-skin")
            : null;
          closeModal();
          if (typeof showToast === "function") {
            showToast('"' + (pack ? pack.label : "Skin") + '" skin paketi uygulandı');
          }
          if (typeof reopenGlobalSettings === "function") reopenGlobalSettings(anchorEl);
        } catch (err) {
          errEl.textContent = err && err.message ? err.message : "Geçersiz skin kodu.";
          errEl.hidden = false;
        }
      }
    });
    if (ta) setTimeout(() => ta.focus(), 20);
  }

  function stylePackListHtml() {
    bindSkinFileInputOnce();
    normalizeStylePackState();
    const all = STYLE_PACKS.concat(state.customStylePacks || []);
    const exportSvg = '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2v8m0 0-3-3m3 3 3-3M3 13h10"/></svg>';
    const chips = all.map((p) => {
      const tip = p.label + (p.meta && p.meta.author ? " — " + p.meta.author : "");
      return '<div class="style-pack-chip' + (state.activeStylePack === p.id ? " active" : "") + (p.kind === "skin" ? " is-skin" : "") + '" data-id="' + escapeHtml(p.id) + '" title="' + escapeHtml(tip) + '">' +
        '<span class="spc-swatch" style="background:' + stylePackSwatchColor(p) + '"></span>' +
        '<span class="spc-label">' + escapeHtml(p.label) + '</span>' +
        (p.builtin ? "" : '<button type="button" class="spc-export" data-id="' + escapeHtml(p.id) + '" title="Skin Dışa Aktar (.json)">' + exportSvg + '</button>') +
        (p.builtin ? "" : '<button class="spc-delete" data-id="' + escapeHtml(p.id) + '" title="Sil">' + ICON.close + '</button>') +
      "</div>";
    }).join("");

    let variantHtml = "";
    if (state.activeStylePack === "apple") {
      const curLgBlur = state.liquidGlassBlur != null && Number.isFinite(Number(state.liquidGlassBlur)) ? Number(state.liquidGlassBlur) : 1;
      const lgBlurRowHtml = state.appleVariant === "glass"
        ? '<div class="set-row" data-search="liquid glass bulanıklık blur cam şeffaflık mat berrak">' +
            '<div class="set-row-label">' +
              '<span>Liquid Glass Bulanıklığı</span>' +
              '<span class="studio-val-badge lg-blur-val">' + (curLgBlur === 0 ? "0px · Kristal" : curLgBlur + "px") + '</span>' +
            '</div>' +
            '<div class="set-row-slider-wrap" style="display:flex;align-items:center;gap:8px;width:100%;margin-top:4px;">' +
              '<input type="range" class="lg-blur-slider" min="0" max="28" step="1" value="' + curLgBlur + '" style="flex:1 1 auto;">' +
              '<button type="button" class="sub-option-chip lg-blur-reset" title="Varsayılana (1px) döndür" style="padding:3px 9px;font-size:11px;">Sıfırla</button>' +
            '</div>' +
          '</div>'
        : "";
      variantHtml =
        '<div class="set-row" data-search="apple görünüm klasik liquid glass">' +
          '<div class="set-row-label"><span>Görünüm Tipi</span></div>' +
          '<div class="sub-options-row">' +
            '<button type="button" class="sub-option-chip apple-variant-btn' + (state.appleVariant === "classic" ? " active" : "") + '" data-variant="classic">Klasik (Varsayılan)</button>' +
            '<button type="button" class="sub-option-chip apple-variant-btn' + (state.appleVariant === "glass" ? " active" : "") + '" data-variant="glass">Liquid Glass</button>' +
          '</div>' +
        '</div>' +
        lgBlurRowHtml;
    }

    const styleGroupHtml =
      '<div class="set-group" data-search="temalar tema linear cyberpunk apple görünüm skin ai json css içe dışa aktar">' +
        '<div class="set-section-title">Temalar</div>' +
        (all.length
          ? '<div class="style-pack-list">' + chips + "</div>"
          : '<div class="set-empty">Henüz hiç tema yok.</div>') +
        variantHtml +
        '<div class="set-row set-row-action"><button class="style-pack-save-btn">Mevcut Görünümü Tema Olarak Kaydet</button></div>' +
        '<div class="set-row set-row-action skin-pack-bar" data-search="skin ai json css içe aktar dışa aktar yapıştır">' +
          '<label class="skin-pack-btn skin-pack-import-btn" title=".pantheon-skin.json veya .css dosyası yükle">' +
            '<input type="file" class="file-input-hidden skin-pack-file-input" accept=".json,.css,application/json,text/css">' +
            '<span>Skin Yükle (.json / .css)</span>' +
          '</label>' +
          '<button type="button" class="skin-pack-btn skin-pack-paste-btn" title="AI çıktısı JSON veya CSS kodunu yapıştır">Kod Yapıştır</button>' +
          '<button type="button" class="skin-pack-btn skin-pack-export-btn" title="Aktif görünümü .pantheon-skin.json olarak indir">Dışa Aktar</button>' +
        '</div>' +
      "</div>";

    let colorGroupHtml = "";
    if (state.activeStylePack === "linear") {
      colorGroupHtml = buildColorPresetSectionHtml("linear");
    } else if (state.activeStylePack === "cyberpunk") {
      colorGroupHtml = buildColorPresetSectionHtml("cyberpunk");
    } else if (state.activeStylePack === "apple") {
      colorGroupHtml = buildColorPresetSectionHtml("apple");
    } else {
      const sp = document.documentElement.dataset.stylePack || "";
      const basePack = sp.startsWith("apple-") ? "apple" : (sp === "linear-minimal" ? "linear" : "cyberpunk");
      colorGroupHtml = buildColorPresetSectionHtml(basePack);
    }

    return styleGroupHtml + colorGroupHtml;
  }

  let lastGlobalSettingsCat = "tasarim";
  let lastStudioAccordionOpen = false;
  function reopenGlobalSettings(anchorEl, forcedCat) {
    const existing = document.querySelector(".global-settings-panel");
    const sc = existing ? existing.querySelector(".settings-content") : null;
    const prevScroll = sc ? sc.scrollTop : 0;
    const studioDet = existing ? existing.querySelector(".studio-accordion") : null;
    if (studioDet) lastStudioAccordionOpen = !!studioDet.open;
    const cat = forcedCat || lastGlobalSettingsCat || "tasarim";
    openGlobalSettings(anchorEl, { initialCat: cat, scrollTop: prevScroll });
  }

  function buildAdvancedStyleStudioHtml() {
    const t = (state && state.customDesignTokens) || {};
    const c = (state && state.customColors) || {};
    const activeCount = typeof countActiveStudioOverrides === "function" ? countActiveStudioOverrides() : 0;
    const controls = typeof STUDIO_CONTROLS !== "undefined" ? STUDIO_CONTROLS : [];

    const slidersHtml = controls.map((ctrl) => {
      const hasVal = t[ctrl.key] != null;
      const curVal = hasVal ? t[ctrl.key] : ctrl.def;
      const badgeTxt = hasVal ? (curVal + ctrl.unit) : "Varsayılan";
      return (
        '<div class="set-row" data-search="' + escapeHtml(ctrl.search + " " + ctrl.label) + '">' +
          '<div class="set-row-label">' +
            '<span>' + escapeHtml(ctrl.label) + '</span>' +
            '<span class="set-val-badge studio-val-badge' + (hasVal ? "" : " is-default") + '" data-studio-key="' + ctrl.key + '" title="Sıfırlamak için çift tıkla">' + escapeHtml(badgeTxt) + '</span>' +
          '</div>' +
          '<input type="range" class="studio-range-inp" data-studio-key="' + ctrl.key + '" data-unit="' + escapeHtml(ctrl.unit) + '" data-def="' + ctrl.def + '" min="' + ctrl.min + '" max="' + ctrl.max + '" step="' + ctrl.step + '" value="' + curVal + '">' +
        '</div>'
      );
    }).join("");

    const detailedColorVars = [];
    (typeof COLOR_GROUPS !== "undefined" ? COLOR_GROUPS : []).forEach((g) => {
      (g.vars || []).forEach((v) => {
        if (v.key !== "accent") detailedColorVars.push(v);
      });
    });

    const colorGridHtml = detailedColorVars.map((v) => {
      const isCust = !!c[v.key];
      const hex = colorVarCurrentHex(v.key);
      return (
        '<div class="studio-color-cell' + (isCust ? " is-custom" : "") + '" data-color-key="' + v.key + '">' +
          '<input type="color" class="studio-color-inp" data-color-key="' + v.key + '" value="' + escapeHtml(hex) + '" title="' + escapeHtml(v.label) + '">' +
          '<span class="studio-color-lbl" title="' + escapeHtml(v.label) + '">' + escapeHtml(v.label) + '</span>' +
          (isCust ? '<button type="button" class="studio-color-rst" data-color-key="' + v.key + '" title="Varsayılana dön">↺</button>' : '') +
        '</div>'
      );
    }).join("");

    return (
      '<details class="set-group set-accordion studio-accordion" data-search="gelişmiş stil stüdyosu özelleştirme köşe yuvarlaklık radius blur cam opaklık kenarlık gölge ızgara nokta yazı ölçek yüzey renk"' + (lastStudioAccordionOpen ? " open" : "") + '>' +
        '<summary class="set-acc-summary">' +
          '<span>Gelişmiş Stil Stüdyosu</span>' +
          '<span class="set-acc-right">' +
            (activeCount > 0 ? '<span class="set-acc-pill studio-count-pill">' + activeCount + ' özel</span>' : '') +
            '<span class="set-acc-chev">▸</span>' +
          '</span>' +
        '</summary>' +
        '<div class="set-acc-body">' +
          '<div class="studio-subhead">Yüzey & Geometri</div>' +
          slidersHtml +
          '<div class="studio-subhead">Detaylı Yüzey & Durum Renkleri</div>' +
          '<div class="set-row" data-search="detaylı yüzey arka plan metin kenarlık tehlike başarı renk"><div class="studio-color-grid">' + colorGridHtml + '</div></div>' +
          '<div class="set-row set-row-action" data-search="gelişmiş stil sıfırla tema kaydet">' +
            '<button type="button" class="style-pack-save-btn">Tema Olarak Kaydet</button>' +
            '<button type="button" class="studio-reset-all-btn">Gelişmiş Stili Sıfırla</button>' +
          '</div>' +
        '</div>' +
      '</details>'
    );
  }

  function openGlobalSettings(anchorEl, opts) {
    const initialCat = (opts && opts.initialCat) || "tasarim";
    const initialScroll = (opts && opts.scrollTop) || 0;
    closeAnyPopover();
    const pop = document.createElement("div");
    pop.className = "popover global-settings-panel";
    pop._anchorEl = anchorEl;
    const bg = state.appBackground || {};
    const hiddenWidgets = state.widgets.filter((w) => w.hidden);
    const trashItems = state.trash || [];
    const activeStructural = document.documentElement.dataset.stylePack || "";
    const showGlowGroup = state.activeStylePack !== "apple" && !activeStructural.startsWith("apple-");

    const glowOpVal = state.glow ? state.glow.opacity : 0.35;
    const borderBrVal = state.borderBrightness != null ? state.borderBrightness : 0.7;
    const isAppleGlassActive = activeStructural === "apple-glass" || (state.activeStylePack === "apple" && state.appleVariant === "glass");
    const lgAmb = Object.assign({ enabled: true, brightness: 1, c1: "#0ea5e9", c2: "#8b5cf6", c3: "#38bdf8" }, (state && state.lgAmbientLights) || {});
    const lgBrPct = Math.round((lgAmb.brightness != null ? Number(lgAmb.brightness) : 1) * 100);
    const appleLightsGroupHtml = isAppleGlassActive
      ? '<details class="set-group set-accordion" data-search="arka plan ışıkları renk parlaklık aç kapat atmosferik liquid glass">' +
          '<summary class="set-acc-summary"><span>Arka Plan Işıkları</span><span class="set-acc-right"><span class="set-acc-pill">' + (lgAmb.enabled !== false ? ('%' + lgBrPct) : 'Kapalı') + '</span><span class="set-acc-chev">▸</span></span></summary>' +
          '<div class="set-acc-body">' +
            '<div class="set-row set-row-action" data-search="arka plan ışıkları aç kapat">' +
              '<span style="flex:1">Renkli Arka Plan Işıkları</span>' +
              '<button type="button" class="lg-lights-toggle' + (lgAmb.enabled !== false ? " is-on" : "") + '">' +
                (lgAmb.enabled !== false ? "Açık" : "Kapalı") +
              '</button>' +
            '</div>' +
            '<div class="set-row" data-search="arka plan ışıkları parlaklık yoğunluk">' +
              '<div class="set-row-label"><span>Işık Parlaklığı</span><span class="set-val-badge lg-lights-br-val">%' + lgBrPct + '</span></div>' +
              '<input type="range" class="lg-lights-brightness" min="0" max="2" step="0.05" value="' + (lgAmb.brightness != null ? lgAmb.brightness : 1) + '">' +
            '</div>' +
            '<div class="set-row" data-search="arka plan ışıkları hazır palet okyanus gün batımı zümrüt kızıl">' +
              '<div class="set-row-label"><span>Hazır Işık Paletleri</span></div>' +
              '<div class="sub-options-row">' +
                '<button type="button" class="sub-option-chip lg-light-preset" data-c1="#0ea5e9" data-c2="#8b5cf6" data-c3="#38bdf8">Okyanus</button>' +
                '<button type="button" class="sub-option-chip lg-light-preset" data-c1="#f97316" data-c2="#ec4899" data-c3="#a855f7">Gün Batımı</button>' +
                '<button type="button" class="sub-option-chip lg-light-preset" data-c1="#10b981" data-c2="#06b6d4" data-c3="#3b82f6">Zümrüt</button>' +
                '<button type="button" class="sub-option-chip lg-light-preset" data-c1="#ef4444" data-c2="#f59e0b" data-c3="#ec4899">Kızıl</button>' +
              '</div>' +
            '</div>' +
            '<div class="set-row" data-search="arka plan ışıkları renk seçici sol üst sağ üst alt">' +
              '<div class="set-row-label"><span>Özel Işık Renkleri</span></div>' +
              '<div class="lg-lights-colors-row" style="display:flex;gap:8px;align-items:center;width:100%;margin-top:4px;">' +
                '<label style="flex:1;display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-secondary);"><input type="color" class="lg-light-color" data-slot="c1" value="' + escapeHtml(lgAmb.c1) + '" style="width:24px;height:22px;padding:0;border:none;background:none;cursor:pointer;"><span>Sol Üst</span></label>' +
                '<label style="flex:1;display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-secondary);"><input type="color" class="lg-light-color" data-slot="c2" value="' + escapeHtml(lgAmb.c2) + '" style="width:24px;height:22px;padding:0;border:none;background:none;cursor:pointer;"><span>Sağ Üst</span></label>' +
                '<label style="flex:1;display:flex;align-items:center;gap:6px;font-size:11px;color:var(--text-secondary);"><input type="color" class="lg-light-color" data-slot="c3" value="' + escapeHtml(lgAmb.c3) + '" style="width:24px;height:22px;padding:0;border:none;background:none;cursor:pointer;"><span>Alt</span></label>' +
              '</div>' +
            '</div>' +
            '<div class="set-row set-row-action"><button type="button" class="lg-lights-reset-btn">Varsayılana Dön</button></div>' +
          '</div>' +
        '</details>'
      : "";
    const glowGroupHtml = showGlowGroup
      ? '<details class="set-group set-accordion" data-search="parıltı ışık neon kenarlık parlaklık border">' +
          '<summary class="set-acc-summary"><span>Parıltı & Kenarlık</span><span class="set-acc-right"><span class="set-acc-chev">▸</span></span></summary>' +
          '<div class="set-acc-body">' +
            '<div class="set-row set-row-action" data-search="parıltı sol üst ışık aç kapat">' +
              '<span style="flex:1">Sol Üst Parıltı Işığı</span>' +
              '<button type="button" class="glow-layer-toggle' + (state.glowLayerEnabled !== false ? " is-on" : "") + '">' +
                (state.glowLayerEnabled !== false ? "Açık" : "Kapalı") +
              '</button>' +
            '</div>' +
            '<div class="set-row" data-search="parıltı neon parlaklık"><div class="set-row-label"><span>Parlaklık Yoğunluğu</span><span class="set-val-badge glow-op-val">' + Math.round(glowOpVal * 100) + '%</span></div><input type="range" class="glow-opacity" min="0" max="0.8" step="0.02" value="' + glowOpVal + '"></div>' +
            '<div class="set-row" data-search="kenarlık parlaklığı kenar parlama border"><div class="set-row-label"><span>Kenarlık Parlaklığı</span><span class="set-val-badge border-br-val">' + Math.round(borderBrVal * 100) + '%</span></div><input type="range" class="border-brightness" min="0.1" max="1" step="0.05" value="' + borderBrVal + '"></div>' +
          '</div>' +
        '</details>'
      : appleLightsGroupHtml;

    const bgScaleVal = bg.scale || 100;
    const bgPosXVal = bg.posX != null ? bg.posX : 50;
    const bgPosYVal = bg.posY != null ? bg.posY : 50;
    const curAppIconSrc = (state && state.appIcon) ? state.appIcon : (typeof DEFAULT_APP_ICON !== "undefined" ? DEFAULT_APP_ICON : "assets/logo-900.png");
    const hasCustomAppIcon = !!(state && state.appIcon);
    const tasarimHtml =
      '<div class="settings-cat-pane" data-cat="tasarim">' +
        '<div class="set-pane-label">Tasarım</div>' +
        stylePackListHtml() +
        '<div class="set-group" data-search="font yazı tipi tipografi">' +
          '<div class="set-section-title">Font</div>' +
          '<div class="set-row" data-search="font hazır yazı tipi"><div class="set-row-label"><span>Hazır Font</span></div>' + fontSelectHtml(state.fontPreset) + "</div>" +
          '<div class="set-row" data-search="font kendi yazı tipi yükle"><div class="set-row-label"><span>Kendi Fontun</span></div>' + fileBtnHtml("font-upload", ".ttf,.otf,.woff,.woff2") + "</div>" +
          (state.customFont
            ? '<div class="set-row set-row-action" data-search="font kaldır"><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(state.customFont.name) + '</span><button class="font-clear-btn">Kaldır</button></div>'
            : "") +
        "</div>" +
        buildAdvancedStyleStudioHtml() +
        glowGroupHtml +
        '<details class="set-group set-accordion" data-search="arka plan görsel resim gif boyut konum"' + (bg.image ? " open" : "") + '>' +
          '<summary class="set-acc-summary"><span>Arka Plan Görseli</span><span class="set-acc-right">' + (bg.image ? '<span class="set-acc-pill">Aktif</span>' : '') + '<span class="set-acc-chev">▸</span></span></summary>' +
          '<div class="set-acc-body">' +
            '<div class="set-row" data-search="arka plan resim gif"><div class="set-row-label"><span>Resim / GIF</span></div>' + fileBtnHtml("app-bg-file", "image/*") + "</div>" +
            '<div class="set-row" data-search="arka plan resim boyutu"><div class="set-row-label"><span>Resim Boyutu</span><span class="set-val-badge bg-scale-val">' + bgScaleVal + '%</span></div><input type="range" class="app-bg-scale" min="50" max="300" step="5" value="' + bgScaleVal + '"></div>' +
            '<div class="set-row" data-search="arka plan resim konum x"><div class="set-row-label"><span>Resim Konum X</span><span class="set-val-badge bg-posx-val">' + bgPosXVal + '%</span></div><input type="range" class="app-bg-posx" min="0" max="100" step="1" value="' + bgPosXVal + '"></div>' +
            '<div class="set-row" data-search="arka plan resim konum y"><div class="set-row-label"><span>Resim Konum Y</span><span class="set-val-badge bg-posy-val">' + bgPosYVal + '%</span></div><input type="range" class="app-bg-posy" min="0" max="100" step="1" value="' + bgPosYVal + '"></div>' +
            '<div class="set-row set-row-action" data-search="arka plan varsayılan sıfırla kaldır"><button class="app-bg-reset">Görseli Kaldır</button></div>' +
          '</div>' +
        '</details>' +
        '<details class="set-group set-accordion" data-search="uygulama ikonu logo sembol favicon pantheon simge değiştir">' +
          '<summary class="set-acc-summary"><span>Uygulama İkonu</span><span class="set-acc-right">' + (hasCustomAppIcon ? '<span class="set-acc-pill app-icon-pill">Özel</span>' : '') + '<span class="set-acc-chev">▸</span></span></summary>' +
          '<div class="set-acc-body">' +
            '<div class="set-row" data-search="uygulama ikonu logo pantheon favicon">' +
              '<div class="app-icon-card">' +
                '<img class="app-icon-preview-img" src="' + escapeHtml(curAppIconSrc) + '" alt="Pantheon">' +
                '<div class="app-icon-meta">' +
                  '<span class="app-icon-name">Pantheon</span>' +
                  '<span class="app-icon-sub">' + (hasCustomAppIcon ? 'Özel ikon aktif (sekme & kilit ekranı)' : 'Varsayılan şeffaf siyah PNG aktif (900×900)') + '</span>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="set-row" data-search="uygulama ikonu yükle png svg"><div class="set-row-label"><span>Özel İkon (PNG / SVG)</span></div>' + fileBtnHtml("app-icon-file", "image/png,image/jpeg,image/webp,image/svg+xml", "İkon Seç") + '</div>' +
            '<div class="set-row set-row-action" data-search="uygulama ikonu varsayılan sıfırla"><button type="button" class="app-icon-reset"' + (hasCustomAppIcon ? '' : ' disabled') + '>Varsayılana Dön</button></div>' +
          '</div>' +
        '</details>' +
      "</div>";

    const rawIdleMin = state.idleHideMinutes != null ? Number(state.idleHideMinutes) : 2;
    const afkOn = state.afkEnabled !== undefined ? !!state.afkEnabled : rawIdleMin > 0;
    const idleMin = rawIdleMin > 0 ? rawIdleMin : 2;
    const idleOpts = [
      { v: 1, l: "1 dakika" },
      { v: 2, l: "2 dakika (Varsayılan)" },
      { v: 3, l: "3 dakika" },
      { v: 5, l: "5 dakika" },
      { v: 10, l: "10 dakika" },
      { v: 15, l: "15 dakika" },
      { v: 30, l: "30 dakika" },
    ];
    const hasScreenLock = !!(state.screenLock && state.screenLock.hash);
    const lb = state.lockBackground || { image: null, dim: 45, blur: 0, posX: 50, posY: 50 };
    const lbDimVal = lb.dim != null ? Number(lb.dim) : 45;
    const lbBlurVal = lb.blur != null ? Number(lb.blur) : 0;
    const lbPosXVal = lb.posX != null ? Number(lb.posX) : 50;
    const lbPosYVal = lb.posY != null ? Number(lb.posY) : 50;
    const wc = state.weatherConfig || { city: "", lat: null, lon: null, resolvedName: "" };
    const cachedW = (window.NHWeather && window.NHWeather.readCache()) || null;
    const weatherBadgeTxt = wc.city
      ? (wc.resolvedName || wc.city) + (cachedW && cachedW.lat === wc.lat && cachedW.temp != null ? (" · " + cachedW.temp + "°") : "")
      : "Kapalı";
    const lockFam = typeof getActiveLockFamily === "function" ? getActiveLockFamily() : "cyberpunk";
    const lockFamLabel = lockFam === "apple" ? "Apple" : (lockFam === "linear" ? "Linear" : "Cyberpunk");
    const lockOpts = (typeof LOCK_LAYOUT_OPTIONS !== "undefined" && LOCK_LAYOUT_OPTIONS[lockFam]) || [
      { id: "classic", label: "Klasik", desc: "Varsayılan" },
    ];
    const activeLockLayout = typeof getActiveLockLayout === "function" ? getActiveLockLayout(lockFam) : "classic";
    const activeLockClock = (state.lockClockStyle || "default");
    const clockStyleOpts = (typeof LOCK_CLOCK_STYLES !== "undefined" && LOCK_CLOCK_STYLES) || [
      { id: "default", label: "Varsayılan" },
      { id: "thin", label: "İnce" },
      { id: "bold", label: "Tok" },
      { id: "mono", label: "Mono" },
    ];
    const invisibleHtml =
      '<div class="settings-cat-pane" data-cat="invisible">' +
        '<div class="set-pane-label">Görünmez Mod</div>' +
        '<div class="set-group" data-search="kilit ekranı düzen saat stili ince tok mono stealth minimal sol-üst alt-sol">' +
          '<div class="set-section-title">Kilit Ekranı Görünümü <span class="set-val-badge">' + escapeHtml(lockFamLabel) + '</span></div>' +
          (lockOpts.length > 1
            ? '<div class="set-row" data-search="kilit ekranı düzen">' +
                '<div class="set-row-label"><span>Kilit Ekranı Düzeni</span></div>' +
                '<div class="lock-picker-grid">' +
                  lockOpts.map((o) =>
                    '<button type="button" class="lock-chip lock-layout-chip' + (activeLockLayout === o.id ? " active" : "") + '" data-layout="' + o.id + '" title="' + escapeHtml(o.desc || "") + '">' +
                      '<span class="lock-chip-title">' + escapeHtml(o.label) + '</span>' +
                      '<span class="lock-chip-desc">' + escapeHtml(o.desc || "") + '</span>' +
                    '</button>'
                  ).join("") +
                '</div>' +
              '</div>'
            : "") +
          '<div class="set-row" data-search="saat stili ince tok mono tipografi">' +
            '<div class="set-row-label"><span>Saat Stili</span></div>' +
            '<div class="lock-clock-grid">' +
              clockStyleOpts.map((o) =>
                '<button type="button" class="lock-chip lock-clock-chip' + (activeLockClock === o.id ? " active" : "") + '" data-clock-style="' + o.id + '">' +
                  escapeHtml(o.label) +
                '</button>'
              ).join("") +
            '</div>' +
          '</div>' +
          '<div class="set-row set-row-action" data-search="kilit ekranı önizle test et">' +
            '<button type="button" class="lock-quick-preview-btn">Kilit Ekranını Önizle</button>' +
          '</div>' +
        "</div>" +
        '<div class="set-group" data-search="görünmez mod otomatik gizle afk aç kapat süre zamanlayıcı">' +
          '<div class="set-section-title">Otomatik Gizleme (AFK) <span class="set-val-badge afk-status-badge" style="color:' + (afkOn ? "var(--success)" : "var(--text-secondary)") + '">' + (afkOn ? "Açık" : "Kapalı") + '</span></div>' +
          '<div class="set-row" data-search="afk modu aç kapat otomatik gizleme etkinleştir">' +
            '<label class="set-check-lbl"><input type="checkbox" class="afk-enabled-chk"' + (afkOn ? " checked" : "") + '> <span>AFK Modunu Etkinleştir</span></label>' +
          '</div>' +
          '<div class="set-row afk-duration-row" data-search="otomatik gizleme afk süre dakika hareketsizlik" style="' + (afkOn ? "" : "opacity:0.48;") + '">' +
            '<div class="set-row-label"><span>Hareketsizlik Süresi</span></div>' +
            '<select class="idle-hide-select"' + (afkOn ? "" : " disabled") + '>' +
              idleOpts.map((o) => '<option value="' + o.v + '"' + (idleMin === o.v ? " selected" : "") + ">" + o.l + "</option>").join("") +
            "</select>" +
          "</div>" +
          '<div class="set-row set-row-action" data-search="ekran kilidi şifre güvenlik">' +
            '<span style="flex:1">Ekran Kilidi: <strong style="color:' + (hasScreenLock ? "var(--success)" : "var(--text-secondary)") + '">' + (hasScreenLock ? "Açık" : "Kapalı") + '</strong></span>' +
            '<button type="button" class="goto-security-btn">Güvenlik Ayarları</button>' +
          '</div>' +
        "</div>" +
        '<div class="set-group" data-search="hava durumu sıcaklık derece şehir ilçe konum kilit ekranı afk weather">' +
          '<div class="set-section-title">Hava Durumu (Kilit Ekranı)</div>' +
          '<div class="set-row" data-search="hava durumu şehir ilçe konum">' +
            '<div class="set-row-label"><span>İlçe / Şehir</span><span class="set-val-badge weather-status-badge' + (wc.city ? "" : " is-default") + '">' + escapeHtml(weatherBadgeTxt) + '</span></div>' +
            '<input type="text" class="weather-city-input" placeholder="Örn: Kadıköy, Çankaya, İstanbul" value="' + escapeHtml(wc.resolvedName || wc.city || "") + '" autocomplete="off">' +
            '<div class="weather-loc-results"></div>' +
          '</div>' +
          '<div class="set-row set-row-action" data-search="hava durumu ara kaydet kaldır">' +
            '<button type="button" class="weather-city-save-btn">Konumu Ara & Seç</button>' +
            (wc.city ? '<button type="button" class="weather-city-clear-btn danger">Kaldır</button>' : '') +
          '</div>' +
        "</div>" +
        '<div class="set-group" data-search="kilit ekranı afk özel arka plan görsel resim duvar kağıdı wallpaper karartma bulanıklık">' +
          '<div class="set-section-title">Kilit / AFK Ekranı Arka Planı</div>' +
          '<div class="set-row" data-search="kilit ekranı resim gif duvar kağıdı"><div class="set-row-label"><span>Özel Görsel / GIF</span>' + (lb.image ? '<span class="set-val-badge">Aktif</span>' : '') + '</div>' + fileBtnHtml("lock-bg-file", "image/*") + "</div>" +
          '<div class="set-row" data-search="kilit ekranı karartma dim okunabilirlik"><div class="set-row-label"><span>Karartma</span><span class="set-val-badge lock-bg-dim-val">' + lbDimVal + '%</span></div><input type="range" class="lock-bg-dim" min="0" max="85" step="5" value="' + lbDimVal + '"></div>' +
          '<div class="set-row" data-search="kilit ekranı bulanıklık blur"><div class="set-row-label"><span>Bulanıklık</span><span class="set-val-badge lock-bg-blur-val">' + lbBlurVal + 'px</span></div><input type="range" class="lock-bg-blur" min="0" max="24" step="1" value="' + lbBlurVal + '"></div>' +
          '<div class="set-row" data-search="kilit ekranı konum x"><div class="set-row-label"><span>Konum X</span><span class="set-val-badge lock-bg-posx-val">' + lbPosXVal + '%</span></div><input type="range" class="lock-bg-posx" min="0" max="100" step="1" value="' + lbPosXVal + '"></div>' +
          '<div class="set-row" data-search="kilit ekranı konum y"><div class="set-row-label"><span>Konum Y</span><span class="set-val-badge lock-bg-posy-val">' + lbPosYVal + '%</span></div><input type="range" class="lock-bg-posy" min="0" max="100" step="1" value="' + lbPosYVal + '"></div>' +
          '<div class="set-row set-row-action" data-search="kilit ekranı arka plan kaldır önizle">' +
            '<button type="button" class="lock-bg-preview-btn">AFK Ekranını Önizle</button>' +
            (lb.image ? '<button type="button" class="lock-bg-reset danger">Görseli Kaldır</button>' : '') +
          '</div>' +
        "</div>" +
        ((typeof isCyberpunkPack === "function" ? isCyberpunkPack() : state.activeStylePack === "cyberpunk")
          ? '<div class="set-group" data-search="görünmez mod ekran yazısı disconnected afk">' +
              '<div class="set-section-title">Cyberpunk AFK Ekranı</div>' +
              '<div class="set-row" data-search="görünmez mod ekran yazısı disconnected afk">' +
                '<div class="set-row-label"><span>Ekran Yazısı</span></div>' +
                '<input type="text" class="disc-text-input" maxlength="40" value="' + escapeHtml(state.disconnectedText || "DISCONNECTED") + '">' +
              "</div>" +
            "</div>"
          : "") +
      "</div>";

    const securityHtml = buildSecurityPaneHtml();
    const backupFreq = state.backupReminderFreq || "off";
    const totalNotesCount = (state.widgets || []).filter((w) => w.type === "text" || w.type === "sticky").length;
    const totalWidgetsCount = (state.widgets || []).length;
    const totalStrokesCount = (state.strokes || []).length;
    const hafizaNeedsPrompt = hafizaPermissionState === "prompt" && !!hafizaFileHandle;
    const hafizaStatusText =
      hafizaPermissionState === "connected" && hafizaFileHandle
        ? "Bağlı: " + (hafizaFileHandle.name || "hafiza.txt") + " (Canlı Kayıt Aktif)"
        : hafizaNeedsPrompt
        ? "Beklemede: " + (hafizaFileHandle.name || "hafiza.txt") + " (İzin için tıkla)"
        : "Bağlı değil (Sadece tarayıcı hafızası aktif)";
    const syncCfg = (window.NHSync && window.NHSync.getConfig()) || { enabled: false, url: "", token: "", passphrase: "", lastRev: 0, lastSyncAt: 0, lastError: "" };
    const syncSt = (window.NHSync && window.NHSync.getStatus()) || { state: "idle", message: "" };
    const syncBadgeState = syncCfg.enabled ? (syncSt.state || "idle") : "off";
    let syncBadgeTxt = "Kapalı";
    if (syncCfg.enabled) {
      if (syncSt.state === "syncing") syncBadgeTxt = syncSt.message || "Eşitleniyor…";
      else if (syncSt.state === "error") syncBadgeTxt = syncSt.message || syncCfg.lastError || "Senkron hatası";
      else if (syncSt.state === "offline") syncBadgeTxt = "Çevrimdışı (beklemede)";
      else if (syncCfg.lastSyncAt) {
        const sd = new Date(syncCfg.lastSyncAt);
        syncBadgeTxt = "Eşitlendi · " + String(sd.getHours()).padStart(2, "0") + ":" + String(sd.getMinutes()).padStart(2, "0") + " (v" + (syncCfg.lastRev || 0) + ")";
      } else {
        syncBadgeTxt = "Hazır (henüz eşitlenmedi)";
      }
    }
    const cloudSyncHtml =
      '<div class="set-group sync-settings-group" data-search="bulut senkron cloud sync cloudflare d1 e2ee şifreli pc telefon mobil eşleştirme">' +
        '<div class="set-section-title">Bulut Senkron (PC ↔ Mobil · E2EE)</div>' +
        '<div class="set-row" data-search="bulut senkron durum">' +
          '<div class="sync-live-status" data-sync-state="' + escapeHtml(syncBadgeState) + '">' +
            '<span class="sync-live-dot"></span>' +
            '<span class="sync-live-txt">' + escapeHtml(syncBadgeTxt) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="set-row" data-search="bulut doluluk alan kota 5gb depolama yüzde">' +
          '<div class="sync-quota-box">' +
            '<div class="sync-quota-head"><span class="sync-quota-lbl">Bulut Doluluğu (5 GB)</span><span class="sync-quota-val">— / 5 GB</span></div>' +
            '<div class="sync-quota-bar"><div class="sync-quota-fill" data-level="ok"></div></div>' +
            '<div class="sync-quota-sub">Sunucu bağlandığında doluluk burada görünür</div>' +
          '</div>' +
        '</div>' +
        '<div class="set-row set-row-action" data-search="bulut senkron aç kapat etkinleştir">' +
          '<span style="flex:1">Otomatik Senkron</span>' +
          '<button type="button" class="sync-toggle-btn sound-master-toggle' + (syncCfg.enabled ? " is-on" : "") + '">' + (syncCfg.enabled ? "Açık" : "Kapalı") + '</button>' +
        '</div>' +
        '<div class="set-row" data-search="bulut senkron url token parola e2ee">' +
          '<div class="sync-field-stack">' +
            '<div class="sync-field-item"><label>Cloudflare Worker URL</label><input type="text" class="sync-url-inp" placeholder="https://pantheon-sync.kullanici.workers.dev" value="' + escapeHtml(syncCfg.url || "") + '"></div>' +
            '<div class="sync-field-item"><label>Erişim Anahtarı (SYNC_TOKEN)</label><input type="password" class="sync-token-inp" placeholder="Worker gizli anahtarı" value="' + escapeHtml(syncCfg.token || "") + '"></div>' +
            '<div class="sync-field-item"><label>Uçtan Uca Şifreleme Parolası (AES-256-GCM)</label><input type="password" class="sync-pass-inp" placeholder="Sadece senin bildiğin şifreleme parolası" value="' + escapeHtml(syncCfg.passphrase || "") + '"></div>' +
          '</div>' +
        '</div>' +
        '<div class="set-row set-row-action" data-search="bulut senkron test eşitle">' +
          '<button type="button" class="sync-test-btn">Bağlantıyı Test Et</button>' +
          '<button type="button" class="sync-now-btn nh-btn primary">Şimdi Eşitle</button>' +
        '</div>' +
        '<div class="set-row set-row-action" data-search="eşleştirme kodu telefon pc kopyala yapıştır">' +
          '<button type="button" class="sync-copy-pair-btn">Eşleştirme Kodu Kopyala</button>' +
          '<button type="button" class="sync-paste-pair-btn">Eşleştirme Kodu Yapıştır</button>' +
        '</div>' +
        '<div class="set-row"><div class="sync-hint-note">Veriler cihazdan çıkmadan önce AES-256-GCM ile şifrelenir. Kurulum rehberi: <code>sync-worker/KURULUM.md</code></div></div>' +
      '</div>';

    const generalHtml =
      '<div class="settings-cat-pane" data-cat="general">' +
        '<div class="set-pane-label">Genel</div>' +
        '<div class="set-group" data-search="genel uygulama güncelleme ota sürüm version apk exe autostart otomatik başlatma windows">' +
          '<div class="set-section-title">Uygulama &amp; Güncelleme <span class="set-val-badge">v' + escapeHtml((window.NHNative && window.NHNative.version) || "1.2.0") + ' · ' + escapeHtml((window.NHNative && window.NHNative.getPlatform()) || "web") + '</span></div>' +
          ((window.NHNative && window.NHNative.isTauri && window.NHNative.isTauri())
            ? '<div class="set-row" data-search="autostart otomatik başlatma windows açılış">' +
                '<label class="set-check-lbl"><input type="checkbox" class="tauri-autostart-chk"> <span class="set-check-copy"><span class="set-check-title">Windows açılışında başlat</span><span class="set-check-sub">Bilgisayar açıldığında Pantheon otomatik başlar</span></span></label>' +
              '</div>' +
              '<div class="set-row tauri-autostart-silent-row" data-search="autostart tepsi sessiz pencere gizli görünür açılış">' +
                '<label class="set-check-lbl"><input type="checkbox" class="tauri-autostart-silent-chk" checked> <span class="set-check-copy"><span class="set-check-title">Tepside sessiz başlat</span><span class="set-check-sub">Pencere açılmadan sistem tepsisinde hazır bekler</span></span></label>' +
              '</div>'
            : '') +
          '<div class="set-row" data-search="ota manifest url version.json güncelleme adresi kontrol et indir">' +
            '<div class="sync-field-stack">' +
              '<div class="sync-field-item"><label>Güncelleme Adresi <span class="set-field-hint">version.json</span></label>' +
                '<div class="ota-inline-row">' +
                  '<input type="text" class="ota-url-inp" placeholder="https://.../version.json" value="' + escapeHtml((window.NHNative && window.NHNative.getOtaManifestUrl()) || "") + '">' +
                  '<button type="button" class="ota-check-btn">Kontrol Et</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    const backupHtml =
      '<div class="settings-cat-pane" data-cat="backup">' +
        '<div class="set-pane-label">Yedekleme</div>' +
        '<div class="set-group" data-search="hafıza özet istatistik not widget çizim v2">' +
          '<div class="set-section-title">Çalışma Alanı Özeti (Hafıza V' + (state.schemaVersion || 2) + ')</div>' +
          '<div class="set-stats-grid">' +
            '<div class="set-stat-card"><span class="set-stat-val">' + totalNotesCount + '</span><span class="set-stat-lbl">Not</span></div>' +
            '<div class="set-stat-card"><span class="set-stat-val">' + totalWidgetsCount + '</span><span class="set-stat-lbl">Widget</span></div>' +
            '<div class="set-stat-card"><span class="set-stat-val">' + totalStrokesCount + '</span><span class="set-stat-lbl">Çizim</span></div>' +
          '</div>' +
        '</div>' +
        cloudSyncHtml +
        '<div class="set-group" data-search="yerel hafıza belgesi hafiza.txt dosya canlı kayıt">' +
          '<div class="set-section-title">Yerel Hafıza Belgesi (hafiza.txt)</div>' +
          '<div class="set-row" data-search="yerel hafıza txt dosya canlı kayıt">' +
            '<div class="hafiza-status-box' + (hafizaNeedsPrompt ? " is-clickable" : "") + '" title="' + (hafizaNeedsPrompt ? "Yazma izni vermek için tıkla" : "") + '">' +
              '<span class="hafiza-status-dot ' + hafizaPermissionState + '"></span>' +
              '<span style="flex:1">' + escapeHtml(hafizaStatusText) + "</span>" +
            "</div>" +
          "</div>" +
          '<div class="set-row set-row-action" data-search="hafiza.txt bağla seç oluştur canlı kayıt">' +
            '<button type="button" class="hafiza-connect-btn">hafiza.txt Bağla / Seç</button>' +
            '<button type="button" class="hafiza-read-btn">hafiza.txt\'den Yükle</button>' +
          "</div>" +
          '<div class="set-row set-row-action" data-search="hafiza.txt indir bağlantı kes">' +
            '<button type="button" class="hafiza-download-btn">hafiza.txt Olarak İndir</button>' +
            (hafizaFileHandle ? '<button type="button" class="hafiza-disconnect-btn danger">Bağlantıyı Kes</button>' : "") +
          "</div>" +
        "</div>" +
        '<div class="set-group" data-search="yedekleme hatırlatıcı sıklık gün">' +
          '<div class="set-section-title">Hatırlatıcı</div>' +
          '<div class="set-row" data-search="yedekleme hatırlatıcı sıklık"><div class="set-row-label"><span>Sıklık</span></div>' +
            '<select class="backup-freq-select">' +
              '<option value="off"' + (backupFreq === "off" ? " selected" : "") + '>Kapalı</option>' +
              '<option value="daily"' + (backupFreq === "daily" ? " selected" : "") + '>Her gün</option>' +
              '<option value="weekly"' + (backupFreq === "weekly" ? " selected" : "") + '>Haftalık</option>' +
              '<option value="monthly"' + (backupFreq === "monthly" ? " selected" : "") + '>Aylık</option>' +
            "</select>" +
          "</div>" +
          '<div class="set-row backup-weekday-row' + (backupFreq !== "weekly" ? " bk-hidden" : "") + '" data-search="yedekleme hatırlatıcı haftanın günü">' +
            '<div class="set-row-label"><span>Haftanın Günü</span></div>' +
            '<select class="backup-weekday-select">' +
              ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"].map((d, i) =>
                '<option value="' + i + '"' + ((state.backupReminderWeekday != null ? state.backupReminderWeekday : 6) === i ? " selected" : "") + '>' + d + "</option>"
              ).join("") +
            "</select>" +
          "</div>" +
          '<div class="set-row backup-monthday-row' + (backupFreq !== "monthly" ? " bk-hidden" : "") + '" data-search="yedekleme hatırlatıcı ayın günü">' +
            '<div class="set-row-label"><span>Ayın Günü</span></div>' +
            '<input type="number" class="backup-monthday-input" min="1" max="28" value="' + (state.backupReminderMonthday || 1) + '">' +
          "</div>" +
        "</div>" +
        '<div class="set-group snap-group" data-search="sürümler snapshot otomatik yedek geri yükle">' +
          '<div class="set-section-title snap-header-title">' +
            '<span>Sürümler (<span class="snap-count">0</span> • <span class="snap-total-size">0 KB</span>)</span>' +
            '<button type="button" class="snap-take-btn">Şimdi Sürüm Al</button>' +
          '</div>' +
          '<div class="snap-list-container">' +
            '<div class="set-empty snap-empty">Yükleniyor...</div>' +
          '</div>' +
          '<div class="snap-note">Sürümler tarayıcının içinde saklanır. Tarayıcı verisi silinirse onlar da gider; hafiza.txt\'e bağlı kalmak bunu korur.</div>' +
        '</div>' +
        '<div class="set-group" data-search="yedek dosyası şifreli dışa aktar içe aktar export import">' +
          '<div class="set-section-title">Yedek Dosyası (Şifreli)</div>' +
          '<div class="set-row set-row-action" data-search="yedekleme dışa aktar şifreli"><button class="export-btn">Dışa Aktar</button></div>' +
          '<div class="set-row" data-search="yedekleme içe aktar şifreli"><div class="set-row-label"><span>İçe Aktar</span></div>' + fileBtnHtml("import-input", ".txt") + "</div>" +
        "</div>" +
        (trashItems.length > 0
          ? '<div class="set-group" data-search="çöp kutusu silinen notlar geri yükle temizle">' +
              '<div class="set-section-title snap-header-title">' +
                '<span>Çöp Kutusu (' + trashItems.length + ')</span>' +
                '<button type="button" class="trash-clear-all-btn danger" title="Çöp kutusundaki tüm öğeleri kalıcı sil">Çöp Kutusunu Temizle</button>' +
              '</div>' +
              trashItems.map((tw) =>
                '<div class="set-row trash-row" data-search="çöp kutusu ' + escapeHtml(tw.title || "Not") + '"><span style="display:inline-flex;align-items:center;gap:6px;min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + getWidgetIconHtml(tw.emoji, tw.type) + " " + escapeHtml(tw.title || "Not") + "</span>" +
                '<button class="trash-restore-btn" data-id="' + tw.id + '" title="Geri Yükle">' + ICON.undo + '</button>' +
                '<button class="trash-purge-btn danger" data-id="' + tw.id + '" title="Kalıcı Sil">' + ICON.close + '</button></div>'
              ).join("") +
            "</div>"
          : "") +
        (hiddenWidgets.length > 0
          ? '<div class="set-group" data-search="gizli kayıp notlar geri getir">' +
              '<div class="set-section-title">Gizli/Kayıp Notlar (' + hiddenWidgets.length + ')</div>' +
              hiddenWidgets.map((hw) =>
                '<div class="set-row hidden-row" data-search="gizli kayıp notlar ' + escapeHtml(hw.title || "Not") + '"><span style="display:inline-flex;align-items:center;gap:6px;min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + getWidgetIconHtml(hw.emoji, hw.type) + " " + escapeHtml(hw.title || "Not") + "</span>" +
                '<button class="restore-hidden-btn" data-id="' + hw.id + '" title="Geri Getir">' + ICON.undo + '</button></div>'
              ).join("") +
            "</div>"
          : "") +
      "</div>";

    const soundCfg = (window.NHSounds && window.NHSounds.getConfig()) || { enabled: false, events: {} };
    const soundEventsList = (window.NHSounds && window.NHSounds.EVENTS) || [];
    const soundRowsHtml = soundEventsList.map((ev) => {
      const ec = (soundCfg.events && soundCfg.events[ev.id]) || { volume: ev.defVol, customAudio: null, customName: "" };
      const pct = Math.round((ec.volume != null ? ec.volume : ev.defVol) * 100);
      const hasCustom = !!ec.customAudio;
      return (
        '<div class="set-group sound-ev-card" data-sound-id="' + ev.id + '" data-search="ses mikro ses ' + escapeHtml(ev.label) + ' seviye özel yükle">' +
          '<div class="sound-ev-head">' +
            '<span class="sound-ev-title">' + escapeHtml(ev.label) + '</span>' +
            '<div class="sound-ev-btns">' +
              '<button type="button" class="sound-preview-btn" data-sound-id="' + ev.id + '" title="Önizle">▶ Dinle</button>' +
              '<button type="button" class="sound-reset-btn" data-sound-id="' + ev.id + '" title="Varsayılan sentetik sese dön">↺</button>' +
            '</div>' +
          '</div>' +
          '<div class="set-row" data-search="ses seviye yükseklik ' + escapeHtml(ev.label) + '">' +
            '<div class="set-row-label"><span>Ses Seviyesi</span><span class="set-val-badge sound-vol-val" data-sound-id="' + ev.id + '">%' + pct + '</span></div>' +
            '<input type="range" class="sound-vol-inp" data-sound-id="' + ev.id + '" min="0" max="100" step="5" value="' + pct + '">' +
          '</div>' +
          '<div class="set-row" data-search="özel ses dosyası mp3 wav ogg ' + escapeHtml(ev.label) + '">' +
            '<div class="set-row-label"><span>Ses Dosyası</span><span class="set-val-badge' + (hasCustom ? '' : ' is-default') + '">' + escapeHtml(hasCustom ? (ec.customName || "Özel ses") : "Sentetik (Varsayılan)") + '</span></div>' +
            fileBtnHtml('sound-file-inp" data-sound-id="' + ev.id, "audio/*", "Özel Ses Seç") +
          '</div>' +
        '</div>'
      );
    }).join("");

    const rawNotifPrefs = (window.NHNative && typeof window.NHNative.getNotificationPrefs === "function")
      ? window.NHNative.getNotificationPrefs()
      : null;
    const notifPrefs = Object.assign({
      sound: false,
      vibrate: true,
      haptics: true,
      dndEnabled: false,
      dndStart: "23:00",
      dndEnd: "08:00",
      types: { reminders: true, timeblock: true, habits: true, countdown: true },
    }, rawNotifPrefs || {});
    const notifTypes = Object.assign({ reminders: true, timeblock: true, habits: true, countdown: true }, notifPrefs.types || {});
    const notifSettingsGroupHtml =
      '<div class="set-group" data-search="bildirim sesi titreşim dokunsal haptic izin ses aç kapat pc telefon sessiz mod">' +
        '<div class="set-section-title">Bildirim Ayarları <span class="set-val-badge notif-perm-badge is-default">İzin: …</span></div>' +
        '<div class="set-row set-row-action" data-search="bildirim sesi aç kapat pc telefon">' +
          '<span style="flex:1">Bildirim Sesi (PC &amp; Telefon)</span>' +
          '<button type="button" class="notif-sound-toggle' + (notifPrefs.sound ? " is-on" : "") + '">' + (notifPrefs.sound ? "Açık" : "Kapalı") + '</button>' +
        '</div>' +
        '<div class="set-row set-row-action" data-search="bildirim titreşim telefon mobil">' +
          '<span style="flex:1">Bildirim Titreşimi (Telefon)</span>' +
          '<button type="button" class="notif-vibrate-toggle' + (notifPrefs.vibrate !== false ? " is-on" : "") + '">' + (notifPrefs.vibrate !== false ? "Açık" : "Kapalı") + '</button>' +
        '</div>' +
        '<div class="set-row set-row-action" data-search="dokunsal geri bildirim haptic titreşim dokunma mobil">' +
          '<span style="flex:1">Dokunsal Geri Bildirim (Mobil Haptic)</span>' +
          '<button type="button" class="notif-haptics-toggle' + (notifPrefs.haptics !== false ? " is-on" : "") + '">' + (notifPrefs.haptics !== false ? "Açık" : "Kapalı") + '</button>' +
        '</div>' +
        '<div class="set-row"><div class="sync-hint-note">Telefonun sessiz, titreşim veya sesli modundan bağımsız olarak bu tercihlere göre çalışır.</div></div>' +
        '<div class="set-row set-row-action" data-search="bildirim test et izin">' +
          '<button type="button" class="notif-prefs-test-btn">Bildirimi Test Et</button>' +
          '<button type="button" class="notif-perm-btn">Bildirim İzni İste</button>' +
        '</div>' +
      '</div>' +
      '<div class="set-group" data-search="sessiz saatler rahatsız etme dnd gece sustur başlangıç bitiş">' +
        '<div class="set-section-title">Sessiz Saatler (Rahatsız Etme) <span class="set-val-badge notif-dnd-badge' + (notifPrefs.dndEnabled ? "" : " is-default") + '">' + (notifPrefs.dndEnabled ? ("Açık · " + escapeHtml(notifPrefs.dndStart) + "–" + escapeHtml(notifPrefs.dndEnd)) : "Kapalı") + '</span></div>' +
        '<div class="set-row set-row-action" data-search="sessiz saatler aç kapat rahatsız etme dnd">' +
          '<span style="flex:1">Sessiz Saatleri Etkinleştir</span>' +
          '<button type="button" class="notif-dnd-toggle' + (notifPrefs.dndEnabled ? " is-on" : "") + '">' + (notifPrefs.dndEnabled ? "Açık" : "Kapalı") + '</button>' +
        '</div>' +
        '<div class="set-row notif-dnd-times-row" data-search="sessiz saatler başlangıç bitiş saat aralık" style="' + (notifPrefs.dndEnabled ? "" : "opacity:0.48;") + '">' +
          '<div class="notif-dnd-time-grid">' +
            '<label class="notif-dnd-time-field"><span>Başlangıç</span><input type="time" class="notif-dnd-start" value="' + escapeHtml(notifPrefs.dndStart) + '"' + (notifPrefs.dndEnabled ? "" : " disabled") + '></label>' +
            '<label class="notif-dnd-time-field"><span>Bitiş</span><input type="time" class="notif-dnd-end" value="' + escapeHtml(notifPrefs.dndEnd) + '"' + (notifPrefs.dndEnabled ? "" : " disabled") + '></label>' +
          '</div>' +
        '</div>' +
        '<div class="set-row"><div class="sync-hint-note">Bu saatler arasında bildirim sesi ve titreşimi susturulur; saat alarmları yine çalar.</div></div>' +
      '</div>' +
      '<div class="set-group" data-search="akıllı bildirim türleri filtre hatırlatıcı zaman bloğu alışkanlık geri sayım">' +
        '<div class="set-section-title">Akıllı Bildirim Türleri</div>' +
        '<div class="set-row notif-types-list" data-search="not takvim hatırlatıcı zaman bloğu alışkanlık geri sayım bildirim">' +
          '<label class="set-check-lbl"><input type="checkbox" class="notif-type-chk" data-notif-type="reminders"' + (notifTypes.reminders !== false ? " checked" : "") + '> <span>Not &amp; Takvim Hatırlatıcıları</span></label>' +
          '<label class="set-check-lbl"><input type="checkbox" class="notif-type-chk" data-notif-type="timeblock"' + (notifTypes.timeblock !== false ? " checked" : "") + '> <span>24 Saat Zaman Bloğu Geçişleri</span></label>' +
          '<label class="set-check-lbl"><input type="checkbox" class="notif-type-chk" data-notif-type="habits"' + (notifTypes.habits !== false ? " checked" : "") + '> <span>Akşam Alışkanlık Hatırlatıcısı (21:00)</span></label>' +
          '<label class="set-check-lbl"><input type="checkbox" class="notif-type-chk" data-notif-type="countdown"' + (notifTypes.countdown !== false ? " checked" : "") + '> <span>Geri Sayım Hedef Bildirimi</span></label>' +
        '</div>' +
      '</div>';

    const soundsHtml =
      '<div class="settings-cat-pane" data-cat="sounds">' +
        '<div class="set-pane-label">Ses &amp; Bildirim</div>' +
        notifSettingsGroupHtml +
        '<div class="set-group" data-search="mikro sesler ses efektleri aç kapat genel">' +
          '<div class="set-section-title">Opsiyonel Mikro-Sesler</div>' +
          '<div class="set-row set-row-action" data-search="mikro sesler genel aç kapat">' +
            '<span style="flex:1">Mikro-Sesleri Etkinleştir</span>' +
            '<button type="button" class="sound-master-toggle' + (soundCfg.enabled ? " is-on" : "") + '">' + (soundCfg.enabled ? "Açık" : "Kapalı") + '</button>' +
          '</div>' +
        '</div>' +
        soundRowsHtml +
      '</div>';

    const isTauriApp = !!(window.NHNative && window.NHNative.isTauri && window.NHNative.isTauri());
    const visibleWidgetsCount = (state.widgets || []).filter((w) => !w.hidden).length;
    const widgetsHtml =
      '<div class="settings-cat-pane" data-cat="widgets">' +
        '<div class="set-pane-label">Widget\'lar</div>' +
        '<div class="set-group" data-search="masaüstü widget windows tauri geri sayım yapışkan not alışkanlık 24 saat takvim hızlı yakalama">' +
          '<div class="set-section-title">Masaüstü Widget\'ları <span class="set-val-badge' + (isTauriApp ? '' : ' is-default') + '">' + (isTauriApp ? 'Aktif · Windows' : 'Windows .exe') + '</span></div>' +
          '<div class="set-row" data-search="masaüstü widget aç geri sayım yapışkan not alışkanlık 24 saat takvim hızlı yakalama">' +
            '<div class="osw-launcher-grid">' +
              '<button type="button" class="osw-launch-btn" data-osw-kind="countdown">Geri Sayım</button>' +
              '<button type="button" class="osw-launch-btn" data-osw-kind="sticky">Yapışkan Not</button>' +
              '<button type="button" class="osw-launch-btn" data-osw-kind="habits">Alışkanlık</button>' +
              '<button type="button" class="osw-launch-btn" data-osw-kind="timeblock">24 Saat Bloğu</button>' +
              '<button type="button" class="osw-launch-btn" data-osw-kind="calendar">Takvim (Küçük)</button>' +
              '<button type="button" class="osw-launch-btn" data-osw-kind="calendar_lg">Takvim (Büyük)</button>' +
              '<button type="button" class="osw-launch-btn" data-osw-kind="quickcapture">Hızlı Yakalama</button>' +
            '</div>' +
          '</div>' +
          '<div class="set-row set-row-action" data-search="widget kapat eşitle senkronla">' +
            '<button type="button" class="osw-sync-now-btn">Widget Verilerini Eşitle</button>' +
            (isTauriApp ? '<button type="button" class="osw-close-all-btn danger">Tümünü Kapat</button>' : '') +
          '</div>' +
          (!isTauriApp ? '<div class="set-row"><div class="sync-hint-note">Masaüstü widget pencereleri Windows (.exe) uygulamasında şeffaf pencere olarak açılır; Android\'de ana ekrana uzun basıp Pantheon widget\'larını ekleyebilirsin.</div></div>' : '') +
        '</div>' +
        '<div class="set-group" data-search="tuval widget yönetim gizli ekle">' +
          '<div class="set-section-title">Tuval Widget\'ları</div>' +
          '<div class="widget-stats-grid">' +
            '<div class="widget-stat-card"><span class="set-stat-val">' + visibleWidgetsCount + '</span><span class="set-stat-lbl">Aktif</span></div>' +
            '<div class="widget-stat-card"><span class="set-stat-val">' + hiddenWidgets.length + '</span><span class="set-stat-lbl">Gizli</span></div>' +
            '<div class="widget-stat-card"><span class="set-stat-val">' + trashItems.length + '</span><span class="set-stat-lbl">Çöp</span></div>' +
          '</div>' +
          '<div class="set-row set-row-action" data-search="yeni widget ekle gizli göster">' +
            '<button type="button" class="widgets-open-add-btn">+ Yeni Widget Ekle</button>' +
            (hiddenWidgets.length > 0 ? '<button type="button" class="widgets-show-all-hidden-btn">Gizlileri Göster (' + hiddenWidgets.length + ')</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';

    const generalIcoSvg = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><circle cx="9" cy="7" r="2.2"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="15" cy="17" r="2.2"/></svg>';
    const soundIcoSvg = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 010 7.07"/><path d="M19.07 4.93a10 10 0 010 14.14"/></svg>';
    const widgetsIcoSvg = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>';

    pop.innerHTML =
      '<div class="settings-head">' +
        '<span class="settings-title">Ayarlar</span>' +
        '<div class="settings-search-wrap">' +
          '<input type="text" class="settings-search" placeholder="Ayarlarda ara...">' +
          '<button type="button" class="settings-search-clear" title="Temizle" aria-label="Temizle">×</button>' +
        '</div>' +
        '<button class="settings-close" title="Kapat (Esc)" aria-label="Kapat">' + ICON.close + '</button>' +
      "</div>" +
      '<div class="settings-body">' +
        '<div class="settings-sidebar">' +
          '<button class="set-cat active" data-cat="tasarim">' + ICON.palette + '<span>Tasarım</span></button>' +
          '<button class="set-cat" data-cat="general">' + generalIcoSvg + '<span>Genel</span></button>' +
          '<button class="set-cat" data-cat="widgets">' + widgetsIcoSvg + '<span>Widget\'lar</span></button>' +
          '<button class="set-cat" data-cat="sounds">' + soundIcoSvg + '<span>Ses &amp; Bildirim</span></button>' +
          '<button class="set-cat" data-cat="invisible">' + ICON.eye + '<span>Görünmez Mod</span></button>' +
          '<button class="set-cat" data-cat="security">' + ICON.lock + '<span>Güvenlik</span></button>' +
          '<button class="set-cat" data-cat="backup">' + ICON.save + '<span>Yedekleme</span></button>' +
        "</div>" +
        '<div class="settings-content">' + tasarimHtml + generalHtml + widgetsHtml + soundsHtml + invisibleHtml + securityHtml + backupHtml + '<div class="set-empty settings-empty-search" style="display:none;padding:20px 8px;text-align:center;">Aramanızla eşleşen ayar bulunamadı.</div></div>' +
      "</div>";

    document.body.appendChild(pop);
    let attachListenersTimer = null;
    function closeSettingsPanel() {
      if (attachListenersTimer) { clearTimeout(attachListenersTimer); attachListenersTimer = null; }
      document.querySelectorAll(".nh-select-menu").forEach((m) => {
        if (typeof m._cleanup === "function") m._cleanup();
        else m.remove();
      });
      pop.remove();
      document.removeEventListener("click", outsideCloser);
      document.removeEventListener("keydown", onEscClose);
    }
    function outsideCloser(e) {
      if (e.target && e.target.closest && e.target.closest(".skin-paste-overlay")) return;
      if (!popHas(pop, e) && !(anchorEl && anchorEl.contains(e.target))) closeSettingsPanel();
    }
    function onEscClose(e) {
      if (e.key !== "Escape") return;
      if (document.querySelector(".nh-modal-backdrop, .nh-cmd-palette-backdrop, .skin-paste-overlay")) return;
      e.preventDefault();
      closeSettingsPanel();
    }
    attachListenersTimer = setTimeout(() => {
      attachListenersTimer = null;
      if (!pop.isConnected) return;
      document.addEventListener("click", outsideCloser);
      document.addEventListener("keydown", onEscClose);
    }, 0);
    pop._cleanup = () => {
      if (attachListenersTimer) { clearTimeout(attachListenersTimer); attachListenersTimer = null; }
      document.querySelectorAll(".nh-select-menu").forEach((m) => {
        if (typeof m._cleanup === "function") m._cleanup();
        else m.remove();
      });
      document.removeEventListener("click", outsideCloser);
      document.removeEventListener("keydown", onEscClose);
    };
    pop.querySelector(".settings-close").addEventListener("click", closeSettingsPanel);

    // kategori gezinmesi + arama filtresi (akordeon oto-açma & temizleme butonu)
    const sidebar = pop.querySelector(".settings-sidebar");
    const searchInput = pop.querySelector(".settings-search");
    const searchClearBtn = pop.querySelector(".settings-search-clear");
    const contentEl = pop.querySelector(".settings-content");
    const emptySearchEl = pop.querySelector(".settings-empty-search");
    const panes = pop.querySelectorAll(".settings-cat-pane");
    function showCategory(catId) {
      lastGlobalSettingsCat = catId;
      panes.forEach((p) => {
        p.style.display = p.dataset.cat === catId ? "" : "none";
        const lbl = p.querySelector(".set-pane-label");
        if (lbl) lbl.style.display = "none";
      });
      sidebar.querySelectorAll(".set-cat").forEach((b) => b.classList.toggle("active", b.dataset.cat === catId));
      if (emptySearchEl) emptySearchEl.style.display = "none";
    }
    function runSettingsSearch() {
      const q = searchInput.value.trim().toLocaleLowerCase("tr-TR");
      if (searchClearBtn) searchClearBtn.classList.toggle("show", q.length > 0);
      if (!q) {
        pop.querySelectorAll(".set-group, .set-row").forEach((el) => { el.style.display = ""; });
        pop.querySelectorAll("details.set-accordion").forEach((d) => {
          if (d.dataset.searchAutoOpened === "1") {
            d.open = false;
            delete d.dataset.searchAutoOpened;
          }
        });
        showCategory(lastGlobalSettingsCat);
        return;
      }
      sidebar.querySelectorAll(".set-cat").forEach((b) => b.classList.remove("active"));
      let anyPaneMatch = false;
      panes.forEach((pane) => {
        let paneHasMatch = false;
        pane.querySelectorAll(".set-group").forEach((group) => {
          const titleEl = group.querySelector(".set-section-title, summary.set-acc-summary");
          const groupHay = ((group.dataset.search || "") + " " + (titleEl ? titleEl.textContent : "")).toLocaleLowerCase("tr-TR");
          const groupTitleMatches = groupHay.includes(q);
          let groupHasMatch = groupTitleMatches;
          group.querySelectorAll(".set-row").forEach((row) => {
            if (row.classList.contains("bk-hidden")) return;
            const hay = ((row.dataset.search || "") + " " + row.textContent).toLocaleLowerCase("tr-TR");
            const match = groupTitleMatches || hay.includes(q);
            row.style.display = match ? "" : "none";
            if (match) groupHasMatch = true;
          });
          if (!groupHasMatch) {
            const extraText = (group.textContent || "").toLocaleLowerCase("tr-TR");
            if (extraText.includes(q)) {
              groupHasMatch = true;
              group.querySelectorAll(".set-row").forEach((row) => {
                if (!row.classList.contains("bk-hidden")) row.style.display = "";
              });
            }
          }
          group.style.display = groupHasMatch ? "" : "none";
          if (groupHasMatch) {
            paneHasMatch = true;
            if (group.tagName === "DETAILS" && !group.open) {
              group.open = true;
              group.dataset.searchAutoOpened = "1";
            }
          }
        });
        pane.style.display = paneHasMatch ? "" : "none";
        const lbl = pane.querySelector(".set-pane-label");
        if (lbl) lbl.style.display = paneHasMatch ? "" : "none";
        if (paneHasMatch) anyPaneMatch = true;
      });
      if (emptySearchEl) emptySearchEl.style.display = anyPaneMatch ? "none" : "";
    }
    sidebar.querySelectorAll(".set-cat").forEach((btn) => {
      btn.addEventListener("click", () => {
        searchInput.value = "";
        runSettingsSearch();
        showCategory(btn.dataset.cat);
        if (contentEl) contentEl.scrollTop = 0;
      });
    });
    searchInput.addEventListener("input", runSettingsSearch);
    if (searchClearBtn) {
      searchClearBtn.addEventListener("click", () => {
        searchInput.value = "";
        runSettingsSearch();
        searchInput.focus();
      });
    }
    const gotoSecBtn = pop.querySelector(".goto-security-btn");
    if (gotoSecBtn) {
      gotoSecBtn.addEventListener("click", () => {
        searchInput.value = "";
        runSettingsSearch();
        showCategory("security");
        if (contentEl) contentEl.scrollTop = 0;
      });
    }
    showCategory(initialCat);
    if (contentEl && initialScroll > 0) {
      requestAnimationFrame(() => { contentEl.scrollTop = initialScroll; });
    }
    wireGradientPickers(pop);

    // Gelişmiş Stil Stüdyosu olayları (Yüzey/Geometri + 11 Detaylı Renk + Sıfırlama)
    function refreshStudioCountPill() {
      const cnt = typeof countActiveStudioOverrides === "function" ? countActiveStudioOverrides() : 0;
      const rightWrap = pop.querySelector(".studio-accordion .set-acc-right");
      if (!rightWrap) return;
      let pill = rightWrap.querySelector(".studio-count-pill");
      if (cnt > 0) {
        if (!pill) {
          pill = document.createElement("span");
          pill.className = "set-acc-pill studio-count-pill";
          rightWrap.prepend(pill);
        }
        pill.textContent = cnt + " özel";
      } else if (pill) {
        pill.remove();
      }
    }
    pop.querySelectorAll(".studio-range-inp").forEach((inp) => {
      const key = inp.dataset.studioKey;
      const unit = inp.dataset.unit || "";
      const defVal = parseFloat(inp.dataset.def);
      const badge = pop.querySelector('.studio-val-badge[data-studio-key="' + key + '"]');
      inp.addEventListener("input", () => {
        const val = parseFloat(inp.value);
        if (window.NHTheme) window.NHTheme.setStudioToken(key, val);
        if (badge) {
          badge.textContent = val + unit;
          badge.classList.remove("is-default");
        }
        refreshStudioCountPill();
        scheduleSave();
      });
      const resetOne = () => {
        if (window.NHTheme) window.NHTheme.setStudioToken(key, null);
        inp.value = defVal;
        if (badge) {
          badge.textContent = "Varsayılan";
          badge.classList.add("is-default");
        }
        refreshStudioCountPill();
        scheduleSave();
      };
      inp.addEventListener("dblclick", resetOne);
      if (badge) badge.addEventListener("dblclick", resetOne);
    });
    pop.querySelectorAll(".studio-color-inp").forEach((inp) => {
      const key = inp.dataset.colorKey;
      inp.addEventListener("input", () => {
        if (!state.customColors) state.customColors = {};
        state.customColors[key] = inp.value;
        if (key === "bg-app") {
          state.appBackground = Object.assign({}, state.appBackground, { color: inp.value });
          applyAppBackground();
        }
        applyCustomColors();
        const cell = inp.closest(".studio-color-cell");
        if (cell && !cell.classList.contains("is-custom")) {
          cell.classList.add("is-custom");
          if (!cell.querySelector(".studio-color-rst")) {
            const rst = document.createElement("button");
            rst.type = "button";
            rst.className = "studio-color-rst";
            rst.dataset.colorKey = key;
            rst.title = "Varsayılana dön";
            rst.textContent = "↺";
            cell.appendChild(rst);
          }
        }
        refreshStudioCountPill();
        scheduleSave();
      });
    });
    pop.addEventListener("click", (ev) => {
      const rstBtn = ev.target.closest(".studio-color-rst");
      if (rstBtn) {
        ev.stopPropagation();
        const key = rstBtn.dataset.colorKey;
        if (state.customColors) delete state.customColors[key];
        if (key === "bg-app" && state.appBackground) {
          state.appBackground.color = null;
          applyAppBackground();
        }
        applyCustomColors();
        scheduleSave();
        const cell = rstBtn.closest(".studio-color-cell");
        if (cell) {
          cell.classList.remove("is-custom");
          const inp = cell.querySelector(".studio-color-inp");
          if (inp) inp.value = colorVarCurrentHex(key);
        }
        rstBtn.remove();
        refreshStudioCountPill();
        return;
      }
      const resetAllStudio = ev.target.closest(".studio-reset-all-btn");
      if (resetAllStudio) {
        ev.stopPropagation();
        if (window.NHTheme) window.NHTheme.resetStudio();
        scheduleSave();
        showToast("Gelişmiş stil ayarları varsayılana sıfırlandı.");
        reopenGlobalSettings(anchorEl, "tasarim");
      }
    });

    const glowToggleBtn = pop.querySelector(".glow-layer-toggle");
    if (glowToggleBtn) {
      glowToggleBtn.addEventListener("click", () => {
        state.glowLayerEnabled = state.glowLayerEnabled === false ? true : false;
        applyGlow();
        scheduleSave();
        glowToggleBtn.classList.toggle("is-on", state.glowLayerEnabled !== false);
        glowToggleBtn.textContent = state.glowLayerEnabled !== false ? "Açık" : "Kapalı";
      });
    }

    const ensureLgAmb = () => {
      if (!state.lgAmbientLights || typeof state.lgAmbientLights !== "object") {
        state.lgAmbientLights = { enabled: true, brightness: 1, c1: "#0ea5e9", c2: "#8b5cf6", c3: "#38bdf8" };
      }
      return state.lgAmbientLights;
    };
    const lgLightsToggle = pop.querySelector(".lg-lights-toggle");
    if (lgLightsToggle) {
      lgLightsToggle.addEventListener("click", () => {
        const cfg = ensureLgAmb();
        cfg.enabled = cfg.enabled === false ? true : false;
        if (typeof applyAmbientLights === "function") applyAmbientLights();
        scheduleSave();
        lgLightsToggle.classList.toggle("is-on", cfg.enabled !== false);
        lgLightsToggle.textContent = cfg.enabled !== false ? "Açık" : "Kapalı";
      });
    }
    const lgLightsBr = pop.querySelector(".lg-lights-brightness");
    if (lgLightsBr) {
      lgLightsBr.addEventListener("input", () => {
        const cfg = ensureLgAmb();
        cfg.brightness = parseFloat(lgLightsBr.value) || 0;
        if (typeof applyAmbientLights === "function") applyAmbientLights();
        const badge = pop.querySelector(".lg-lights-br-val");
        if (badge) badge.textContent = "%" + Math.round(cfg.brightness * 100);
        scheduleSave();
      });
    }
    pop.querySelectorAll(".lg-light-color").forEach((inp) => {
      inp.addEventListener("input", () => {
        const cfg = ensureLgAmb();
        cfg[inp.dataset.slot] = inp.value;
        cfg.enabled = true;
        if (typeof applyAmbientLights === "function") applyAmbientLights();
        scheduleSave();
      });
    });
    pop.querySelectorAll(".lg-light-preset").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cfg = ensureLgAmb();
        cfg.enabled = true;
        cfg.c1 = btn.dataset.c1;
        cfg.c2 = btn.dataset.c2;
        cfg.c3 = btn.dataset.c3;
        if (typeof applyAmbientLights === "function") applyAmbientLights();
        pop.querySelectorAll(".lg-light-color").forEach((inp) => {
          if (cfg[inp.dataset.slot]) inp.value = cfg[inp.dataset.slot];
        });
        if (lgLightsToggle) {
          lgLightsToggle.classList.add("is-on");
          lgLightsToggle.textContent = "Açık";
        }
        scheduleSave();
      });
    });
    const lgLightsReset = pop.querySelector(".lg-lights-reset-btn");
    if (lgLightsReset) {
      lgLightsReset.addEventListener("click", () => {
        state.lgAmbientLights = { enabled: true, brightness: 1, c1: "#0ea5e9", c2: "#8b5cf6", c3: "#38bdf8" };
        if (typeof applyAmbientLights === "function") applyAmbientLights();
        scheduleSave();
        reopenGlobalSettings(anchorEl, "tasarim");
      });
    }

    // stil paketleri, renk presetleri ve dosya adı senk.
    pop.addEventListener("click", async (e) => {
      const spcExport = e.target.closest(".spc-export");
      if (spcExport) {
        e.stopPropagation();
        if (window.NHTheme && window.NHTheme.exportSkin) {
          const skinObj = window.NHTheme.exportSkin(spcExport.dataset.id);
          downloadSkinPackFile(skinObj);
          if (typeof showToast === "function") showToast('"' + skinObj.name + '" dışa aktarıldı');
        }
        return;
      }
      const spcDelete = e.target.closest(".spc-delete");
      if (spcDelete) {
        deleteCustomStylePack(spcDelete.dataset.id);
        if (window.NHTheme && typeof window.NHTheme.applyActiveSkinCss === "function") {
          const curPack = typeof getStylePackById === "function" ? getStylePackById(state.activeStylePack) : null;
          window.NHTheme.applyActiveSkinCss(curPack && !curPack.builtin ? curPack : null);
        }
        reopenGlobalSettings(anchorEl);
        return;
      }
      const spcChip = e.target.closest(".style-pack-chip");
      if (spcChip) {
        applyStylePack(spcChip.dataset.id);
        reopenGlobalSettings(anchorEl);
        return;
      }
      const skinPasteBtn = e.target.closest(".skin-pack-paste-btn");
      if (skinPasteBtn) {
        openSkinPasteModal(anchorEl);
        return;
      }
      const skinExportBtn = e.target.closest(".skin-pack-export-btn");
      if (skinExportBtn) {
        if (window.NHTheme && window.NHTheme.exportSkin) {
          const skinObj = window.NHTheme.exportSkin(state.activeStylePack);
          downloadSkinPackFile(skinObj);
          if (typeof showToast === "function") showToast('"' + skinObj.name + '" dışa aktarıldı');
        }
        return;
      }
      const delPreset = e.target.closest(".preset-chip-del");
      if (delPreset) {
        e.stopPropagation();
        const delId = delPreset.dataset.delPreset;
        state.customColorPresets = (state.customColorPresets || []).filter((p) => p.id !== delId);
        if (state.linearColorPreset === delId) state.linearColorPreset = "indigo";
        if (state.cyberColorPreset === delId) state.cyberColorPreset = "arasaka";
        if (state.appleColorPreset === delId) state.appleColorPreset = "blue";
        syncActiveStylePackConfig();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
        return;
      }
      const savePresetBtn = e.target.closest(".preset-builder-save-btn");
      if (savePresetBtn) {
        const packId = savePresetBtn.dataset.pack;
        const nameInput = pop.querySelector('.preset-builder-name[data-pack="' + packId + '"]');
        const label = (nameInput && nameInput.value.trim()) || "Özel Renk " + ((state.customColorPresets || []).length + 1);
        const curAcc = currentAccent();
        const curAcc2 = currentAccentSecondary();
        const curGlow = currentGlowColor();
        const newId = "cp_" + Date.now().toString(36);
        if (!state.customColorPresets) state.customColorPresets = [];
        state.customColorPresets.push({ id: newId, pack: packId, label: label, accent: curAcc, accent2: curAcc2, glow: curGlow, builtin: false });
        if (packId === "cyberpunk") state.cyberColorPreset = newId;
        else if (packId === "apple") state.appleColorPreset = newId;
        else state.linearColorPreset = newId;
        syncActiveStylePackConfig();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
        return;
      }
      const resetColorBtn = e.target.closest(".colors-reset-to-default-btn");
      if (resetColorBtn) {
        const packId = resetColorBtn.dataset.pack;
        if (packId === "cyberpunk") {
          state.activeStylePack = "cyberpunk";
          state.cyberColorPreset = "arasaka";
          state.cyberCustomColor = null;
        } else if (packId === "apple") {
          state.activeStylePack = "apple";
          state.appleColorPreset = "blue";
          state.appleCustomColor = null;
        } else {
          state.activeStylePack = "linear";
          state.linearColorPreset = "indigo";
          state.linearCustomColor = null;
        }
        state.customColors = {};
        state.accent = null;
        state.accentSecondary = null;
        if (state.appBackground) state.appBackground.color = null;
        syncActiveStylePackConfig({ resetGlow: true });
        applyAppBackground();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
        return;
      }
      const linearPresetBtn = e.target.closest(".linear-preset-btn");
      if (linearPresetBtn) {
        state.activeStylePack = "linear";
        state.linearColorPreset = linearPresetBtn.dataset.preset;
        syncActiveStylePackConfig();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
        return;
      }
      const cyberVariantBtn = e.target.closest(".cyber-variant-btn");
      if (cyberVariantBtn) {
        state.activeStylePack = "cyberpunk";
        state.cyberVariant = cyberVariantBtn.dataset.variant;
        syncActiveStylePackConfig({ resetTypography: true });
        scheduleSave();
        reopenGlobalSettings(anchorEl);
        return;
      }
      const cyberPresetBtn = e.target.closest(".cyber-preset-btn");
      if (cyberPresetBtn) {
        state.activeStylePack = "cyberpunk";
        state.cyberColorPreset = cyberPresetBtn.dataset.preset;
        syncActiveStylePackConfig();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
        return;
      }
      const applePresetBtn = e.target.closest(".apple-preset-btn");
      if (applePresetBtn) {
        state.activeStylePack = "apple";
        state.appleColorPreset = applePresetBtn.dataset.preset;
        syncActiveStylePackConfig();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
        return;
      }
      const appleVariantBtn = e.target.closest(".apple-variant-btn");
      if (appleVariantBtn) {
        state.activeStylePack = "apple";
        state.appleVariant = appleVariantBtn.dataset.variant;
        syncActiveStylePackConfig();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
        return;
      }
      const lgBlurRst = e.target.closest(".lg-blur-reset");
      if (lgBlurRst) {
        const defB = (window.NHLiquidGlass && window.NHLiquidGlass.DEFAULT_BLUR != null) ? window.NHLiquidGlass.DEFAULT_BLUR : 1;
        state.liquidGlassBlur = defB;
        if (window.NHLiquidGlass && window.NHLiquidGlass.setBlur) window.NHLiquidGlass.setBlur(defB);
        const sl = pop.querySelector(".lg-blur-slider");
        const bd = pop.querySelector(".lg-blur-val");
        if (sl) sl.value = String(defB);
        if (bd) bd.textContent = defB <= 0 ? "0px · Kristal" : (defB + "px");
        scheduleSave();
        return;
      }
      const spcSave = e.target.closest(".style-pack-save-btn");
      if (spcSave) {
        const name = await nhPrompt({
          title: "Stil Paketini Kaydet",
          message: "Bu stile bir isim ver:",
          placeholder: "Örn: Gece Mavisi",
          confirmText: "Kaydet"
        });
        if (name && name.trim()) {
          saveCurrentAsStylePack(name.trim());
          scheduleSave();
          reopenGlobalSettings(anchorEl);
        }
        return;
      }
    });
    pop.addEventListener("change", (e) => {
      if (e.target.classList.contains("file-input-hidden")) {
        const fileBtn = e.target.closest(".file-btn");
        const textEl = fileBtn ? fileBtn.querySelector(".file-btn-text") : null;
        if (textEl) {
          const name = e.target.files && e.target.files[0] ? e.target.files[0].name : "dosya seç";
          textEl.textContent = name;
        }
      }
    });

    const fontPresetSel = pop.querySelector(".font-preset-native");
    if (fontPresetSel) {
      fontPresetSel.addEventListener("change", () => {
        state.customFont = null;
        state.fontPreset = fontPresetSel.value;
        applyFont();
        scheduleSave();
      });
    }
    const lgBlurSlider = pop.querySelector(".lg-blur-slider");
    if (lgBlurSlider) {
      lgBlurSlider.addEventListener("input", (e) => {
        const val = Math.max(0, Math.min(28, parseInt(e.target.value, 10) || 0));
        state.liquidGlassBlur = val;
        if (window.NHLiquidGlass && window.NHLiquidGlass.setBlur) {
          window.NHLiquidGlass.setBlur(val);
        }
        const badge = pop.querySelector(".lg-blur-val");
        if (badge) badge.textContent = val === 0 ? "0px · Kristal" : val + "px";
        scheduleSave();
      });
    }
    const appBgFileInput = pop.querySelector(".app-bg-file");
    if (appBgFileInput) {
      appBgFileInput.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        state.appBackground = state.appBackground || {};
        state.appBackground.image = await fileToDataURL(file);
        applyAppBackground();
        scheduleSave();
      });
    }
    const appBgScaleInput = pop.querySelector(".app-bg-scale");
    if (appBgScaleInput) {
      appBgScaleInput.addEventListener("input", (e) => {
        state.appBackground = state.appBackground || {};
        state.appBackground.scale = parseFloat(e.target.value);
        const b = pop.querySelector(".bg-scale-val");
        if (b) b.textContent = Math.round(state.appBackground.scale) + "%";
        applyAppBackground();
        scheduleSave();
      });
    }
    const appBgPosxInput = pop.querySelector(".app-bg-posx");
    if (appBgPosxInput) {
      appBgPosxInput.addEventListener("input", (e) => {
        state.appBackground = state.appBackground || {};
        state.appBackground.posX = parseFloat(e.target.value);
        const b = pop.querySelector(".bg-posx-val");
        if (b) b.textContent = Math.round(state.appBackground.posX) + "%";
        applyAppBackground();
        scheduleSave();
      });
    }
    const appBgPosyInput = pop.querySelector(".app-bg-posy");
    if (appBgPosyInput) {
      appBgPosyInput.addEventListener("input", (e) => {
        state.appBackground = state.appBackground || {};
        state.appBackground.posY = parseFloat(e.target.value);
        const b = pop.querySelector(".bg-posy-val");
        if (b) b.textContent = Math.round(state.appBackground.posY) + "%";
        applyAppBackground();
        scheduleSave();
      });
    }
    const appBgResetBtn = pop.querySelector(".app-bg-reset");
    if (appBgResetBtn) {
      appBgResetBtn.addEventListener("click", () => {
        if (state.appBackground) {
          state.appBackground.image = null;
          state.appBackground.scale = 100;
          state.appBackground.posX = 50;
          state.appBackground.posY = 50;
        }
        applyAppBackground();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
      });
    }
    const appIconFileInput = pop.querySelector(".app-icon-file");
    if (appIconFileInput) {
      appIconFileInput.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const dataUrl = typeof prepareSquareAppIcon === "function"
            ? await prepareSquareAppIcon(file)
            : await fileToDataURL(file);
          state.appIcon = dataUrl;
          if (typeof applyAppIcon === "function") applyAppIcon();
          scheduleSave();
          showToast("Uygulama ikonu güncellendi.");
          reopenGlobalSettings(anchorEl);
        } catch (err) {
          showToast("İkon yüklenemedi: " + (err && err.message ? err.message : "hata"));
        }
      });
    }
    const appIconResetBtn = pop.querySelector(".app-icon-reset");
    if (appIconResetBtn) {
      appIconResetBtn.addEventListener("click", () => {
        state.appIcon = null;
        if (typeof applyAppIcon === "function") applyAppIcon();
        scheduleSave();
        showToast("Varsayılan Pantheon ikonuna dönüldü.");
        reopenGlobalSettings(anchorEl);
      });
    }

    // Opsiyonel Mikro-Sesler kontrolleri
    const soundMasterBtn = pop.querySelector(".sound-master-toggle");
    if (soundMasterBtn && window.NHSounds) {
      soundMasterBtn.addEventListener("click", () => {
        const cfg = window.NHSounds.getConfig();
        cfg.enabled = !cfg.enabled;
        soundMasterBtn.classList.toggle("is-on", cfg.enabled);
        soundMasterBtn.textContent = cfg.enabled ? "Açık" : "Kapalı";
        scheduleSave();
        if (cfg.enabled) window.NHSounds.play("check", { forcePreview: true });
      });
    }
    pop.querySelectorAll(".sound-preview-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (window.NHSounds) window.NHSounds.play(btn.dataset.soundId, { forcePreview: true });
      });
    });
    pop.querySelectorAll(".sound-vol-inp").forEach((inp) => {
      inp.addEventListener("input", () => {
        if (!window.NHSounds) return;
        const id = inp.dataset.soundId;
        const pct = Math.max(0, Math.min(100, parseInt(inp.value, 10) || 0));
        const cfg = window.NHSounds.getConfig();
        if (cfg.events[id]) cfg.events[id].volume = pct / 100;
        const b = pop.querySelector('.sound-vol-val[data-sound-id="' + id + '"]');
        if (b) b.textContent = "%" + pct;
        scheduleSave();
      });
    });
    pop.querySelectorAll(".sound-file-inp").forEach((inp) => {
      inp.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !window.NHSounds) return;
        if (file.size > 2 * 1024 * 1024) {
          showToast("Ses dosyası en fazla 2 MB olabilir.");
          return;
        }
        const id = inp.dataset.soundId;
        try {
          const dataUrl = await fileToDataURL(file);
          const cfg = window.NHSounds.getConfig();
          if (cfg.events[id]) {
            cfg.events[id].customAudio = dataUrl;
            cfg.events[id].customName = Array.from(file.name || "").slice(0, 28).join("");
          }
          scheduleSave();
          window.NHSounds.play(id, { forcePreview: true });
          showToast("Özel ses kaydedildi: " + file.name);
          if (pop.isConnected) reopenGlobalSettings(anchorEl, "sounds");
        } catch (_) {
          showToast("Ses dosyası okunamadı.");
        }
      });
    });
    pop.querySelectorAll(".sound-reset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!window.NHSounds) return;
        const id = btn.dataset.soundId;
        window.NHSounds.resetEvent(id);
        scheduleSave();
        window.NHSounds.play(id, { forcePreview: true });
        showToast("Varsayılan sentetik sese dönüldü.");
        if (pop.isConnected) reopenGlobalSettings(anchorEl, "sounds");
      });
    });
    const fontUploadInput = pop.querySelector(".font-upload");
    if (fontUploadInput) {
      fontUploadInput.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const prevFont = state.customFont;
        try {
          const dataUrl = await fileToDataURL(file);
          state.customFont = { name: file.name, dataUrl: dataUrl };
          const ok = await applyFont();
          if (!ok) {
            state.customFont = prevFont;
            await applyFont();
            showToast("Font dosyası geçersiz veya bozuk.");
            return;
          }
          scheduleSave();
          if (pop.isConnected) reopenGlobalSettings(anchorEl);
        } catch (_) {
          state.customFont = prevFont;
          showToast("Font dosyası okunamadı.");
        }
      });
    }
    const fontClearBtn = pop.querySelector(".font-clear-btn");
    if (fontClearBtn) {
      fontClearBtn.addEventListener("click", () => {
        state.customFont = null;
        applyFont();
        scheduleSave();
        reopenGlobalSettings(anchorEl);
      });
    }
    const afkChk = pop.querySelector(".afk-enabled-chk");
    const afkBadge = pop.querySelector(".afk-status-badge");
    const afkDurRow = pop.querySelector(".afk-duration-row");
    const idleHideSel = pop.querySelector(".idle-hide-select");
    if (afkChk) {
      afkChk.addEventListener("change", () => {
        const on = !!afkChk.checked;
        state.afkEnabled = on;
        if (on && (!state.idleHideMinutes || state.idleHideMinutes <= 0)) {
          state.idleHideMinutes = 2;
          if (idleHideSel) idleHideSel.value = "2";
        }
        if (afkBadge) {
          afkBadge.textContent = on ? "Açık" : "Kapalı";
          afkBadge.style.color = on ? "var(--success)" : "var(--text-secondary)";
        }
        if (afkDurRow) afkDurRow.style.opacity = on ? "" : "0.48";
        if (idleHideSel) idleHideSel.disabled = !on;
        if (typeof resetIdleTimer === "function") resetIdleTimer();
        scheduleSave();
        if (typeof showToast === "function") {
          showToast(on ? ("AFK modu açıldı (" + (state.idleHideMinutes || 2) + " dk)") : "AFK modu kapatıldı.");
        }
      });
    }
    if (idleHideSel) {
      idleHideSel.addEventListener("change", () => {
        const v = parseInt(idleHideSel.value, 10);
        state.idleHideMinutes = isNaN(v) ? 2 : Math.max(1, v);
        if (typeof resetIdleTimer === "function") resetIdleTimer();
        scheduleSave();
      });
    }
    pop.querySelectorAll(".lock-layout-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fam = typeof getActiveLockFamily === "function" ? getActiveLockFamily() : "cyberpunk";
        const val = btn.dataset.layout || "classic";
        if (!state.lockLayouts || typeof state.lockLayouts !== "object") {
          state.lockLayouts = { apple: "classic", linear: "classic", cyberpunk: "classic" };
        }
        state.lockLayouts[fam] = val;
        if (typeof applyLockAppearance === "function") applyLockAppearance();
        pop.querySelectorAll(".lock-layout-chip").forEach((b) => b.classList.toggle("active", b === btn));
        scheduleSave();
      });
    });
    pop.querySelectorAll(".lock-clock-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.clockStyle || "default";
        state.lockClockStyle = val;
        if (typeof applyLockAppearance === "function") applyLockAppearance();
        pop.querySelectorAll(".lock-clock-chip").forEach((b) => b.classList.toggle("active", b === btn));
        scheduleSave();
      });
    });
    const lockQuickPreviewBtn = pop.querySelector(".lock-quick-preview-btn");
    if (lockQuickPreviewBtn) {
      lockQuickPreviewBtn.addEventListener("click", () => {
        if (typeof closeAnyPopover === "function") closeAnyPopover();
        if (typeof enterInvisibleMode === "function") enterInvisibleMode(false);
      });
    }
    const discTextInput = pop.querySelector(".disc-text-input");
    if (discTextInput) {
      discTextInput.addEventListener("input", (e) => {
        state.disconnectedText = e.target.value || "DISCONNECTED";
        applyDisconnectedText();
        scheduleSave();
      });
    }
    const ensureLockBgObj = () => {
      if (!state.lockBackground || typeof state.lockBackground !== "object") {
        state.lockBackground = { image: null, dim: 45, blur: 0, posX: 50, posY: 50 };
      }
      return state.lockBackground;
    };
    const lockBgFile = pop.querySelector(".lock-bg-file");
    if (lockBgFile) {
      lockBgFile.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const lbObj = ensureLockBgObj();
          lbObj.image = await fileToDataURL(file);
          if (typeof applyLockBackground === "function") applyLockBackground();
          scheduleSave();
          showToast("Kilit ekranı arka planı kaydedildi.");
          if (pop.isConnected) reopenGlobalSettings(anchorEl, "invisible");
        } catch (_) {
          showToast("Görsel okunamadı.");
        }
      });
    }
    const lockBgDim = pop.querySelector(".lock-bg-dim");
    if (lockBgDim) {
      lockBgDim.addEventListener("input", (e) => {
        const v = parseFloat(e.target.value);
        ensureLockBgObj().dim = v;
        const b = pop.querySelector(".lock-bg-dim-val");
        if (b) b.textContent = Math.round(v) + "%";
        if (typeof applyLockBackground === "function") applyLockBackground();
        scheduleSave();
      });
    }
    const lockBgBlur = pop.querySelector(".lock-bg-blur");
    if (lockBgBlur) {
      lockBgBlur.addEventListener("input", (e) => {
        const v = parseFloat(e.target.value);
        ensureLockBgObj().blur = v;
        const b = pop.querySelector(".lock-bg-blur-val");
        if (b) b.textContent = Math.round(v) + "px";
        if (typeof applyLockBackground === "function") applyLockBackground();
        scheduleSave();
      });
    }
    const lockBgPosX = pop.querySelector(".lock-bg-posx");
    if (lockBgPosX) {
      lockBgPosX.addEventListener("input", (e) => {
        const v = parseFloat(e.target.value);
        ensureLockBgObj().posX = v;
        const b = pop.querySelector(".lock-bg-posx-val");
        if (b) b.textContent = Math.round(v) + "%";
        if (typeof applyLockBackground === "function") applyLockBackground();
        scheduleSave();
      });
    }
    const lockBgPosY = pop.querySelector(".lock-bg-posy");
    if (lockBgPosY) {
      lockBgPosY.addEventListener("input", (e) => {
        const v = parseFloat(e.target.value);
        ensureLockBgObj().posY = v;
        const b = pop.querySelector(".lock-bg-posy-val");
        if (b) b.textContent = Math.round(v) + "%";
        if (typeof applyLockBackground === "function") applyLockBackground();
        scheduleSave();
      });
    }
    const lockBgReset = pop.querySelector(".lock-bg-reset");
    if (lockBgReset) {
      lockBgReset.addEventListener("click", () => {
        state.lockBackground = { image: null, dim: 45, blur: 0, posX: 50, posY: 50 };
        if (typeof applyLockBackground === "function") applyLockBackground();
        scheduleSave();
        showToast("Kilit ekranı arka planı kaldırıldı.");
        reopenGlobalSettings(anchorEl, "invisible");
      });
    }
    const lockBgPreview = pop.querySelector(".lock-bg-preview-btn");
    if (lockBgPreview) {
      lockBgPreview.addEventListener("click", () => {
        closeSettingsPanel();
        if (typeof enterInvisibleMode === "function") enterInvisibleMode(false);
      });
    }
    const weatherSaveBtn = pop.querySelector(".weather-city-save-btn");
    const weatherCityInp = pop.querySelector(".weather-city-input");
    const weatherResultsEl = pop.querySelector(".weather-loc-results");
    if (weatherSaveBtn && weatherCityInp) {
      const applyPickedLocation = async (loc) => {
        state.weatherConfig = { city: loc.city, resolvedName: loc.resolvedName, lat: loc.lat, lon: loc.lon };
        if (window.NHWeather) {
          window.NHWeather.writeCache(null);
          await window.NHWeather.fetchCurrent(true);
          window.NHWeather.updateLockUI(false);
        }
        scheduleSave();
        showToast("Konum ayarlandı: " + loc.resolvedName);
        reopenGlobalSettings(anchorEl, "invisible");
      };
      const doSearchCity = async () => {
        const city = weatherCityInp.value.trim();
        if (!city) {
          state.weatherConfig = { city: "", lat: null, lon: null, resolvedName: "" };
          if (window.NHWeather) { window.NHWeather.writeCache(null); window.NHWeather.updateLockUI(false); }
          scheduleSave();
          reopenGlobalSettings(anchorEl, "invisible");
          return;
        }
        weatherSaveBtn.disabled = true;
        weatherSaveBtn.textContent = "Aranıyor...";
        if (weatherResultsEl) weatherResultsEl.innerHTML = "";
        try {
          const list = window.NHWeather ? await window.NHWeather.searchLocations(city) : [];
          if (!list.length) {
            showToast("İlçe veya şehir bulunamadı — adını kontrol et.");
            return;
          }
          if (list.length === 1 || !weatherResultsEl) {
            await applyPickedLocation(list[0]);
            return;
          }
          weatherResultsEl.innerHTML = list.map((item, idx) =>
            '<button type="button" class="weather-loc-option" data-loc-idx="' + idx + '">' +
              '<span>' + escapeHtml(item.resolvedName) + '</span>' +
              (item.subLabel ? '<span class="weather-loc-sub">' + escapeHtml(item.subLabel) + '</span>' : '') +
            '</button>'
          ).join("");
          weatherResultsEl.querySelectorAll(".weather-loc-option").forEach((optBtn) => {
            optBtn.addEventListener("click", async () => {
              const chosen = list[parseInt(optBtn.dataset.locIdx, 10)];
              if (chosen) await applyPickedLocation(chosen);
            });
          });
        } catch (err) {
          showToast("Konum alınamadı (internet bağlantısını kontrol et).");
        } finally {
          weatherSaveBtn.disabled = false;
          weatherSaveBtn.textContent = "Konumu Ara & Seç";
        }
      };
      weatherSaveBtn.addEventListener("click", doSearchCity);
      weatherCityInp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doSearchCity(); } });
    }
    const weatherClearBtn = pop.querySelector(".weather-city-clear-btn");
    if (weatherClearBtn) {
      weatherClearBtn.addEventListener("click", () => {
        state.weatherConfig = { city: "", lat: null, lon: null, resolvedName: "" };
        if (window.NHWeather) { window.NHWeather.writeCache(null); window.NHWeather.updateLockUI(false); }
        scheduleSave();
        showToast("Hava durumu kaldırıldı.");
        reopenGlobalSettings(anchorEl, "invisible");
      });
    }
    const glowOpacityInput = pop.querySelector(".glow-opacity");
    if (glowOpacityInput) {
      glowOpacityInput.addEventListener("input", (e) => {
        state.glow = state.glow || {};
        state.glow.opacity = parseFloat(e.target.value);
        const b = pop.querySelector(".glow-op-val");
        if (b) b.textContent = Math.round(state.glow.opacity * 100) + "%";
        applyGlow();
        scheduleSave();
      });
    }
    const borderBrightnessInput = pop.querySelector(".border-brightness");
    if (borderBrightnessInput) {
      borderBrightnessInput.addEventListener("input", (e) => {
        state.borderBrightness = parseFloat(e.target.value);
        const b = pop.querySelector(".border-br-val");
        if (b) b.textContent = Math.round(state.borderBrightness * 100) + "%";
        applyBorderBrightness();
        scheduleSave();
      });
    }
    pop.querySelectorAll(".restore-hidden-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const restored = getWidgetById(btn.dataset.id);
        if (restored) {
          restored.hidden = false;
          restored.workspaceId = state.activeWorkspaceId || "home";
          const center = viewportCenterWorld();
          restored.x = center.x;
          restored.y = center.y;
          restored.z = ++state.nextZ;
          const rhEl = buildWidgetEl(restored);
          rhEl.classList.add("widget-boot");
          canvasInner.appendChild(rhEl);
          if (typeof redrawStrokes === "function") redrawStrokes();
          if (typeof renderConnections === "function") renderConnections();
          if ((restored.type === "habit" || restored.type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
          scheduleSave();
          renderAllNotesList();
          showToast("Not geri getirildi.");
        }
        reopenGlobalSettings(anchorEl, "backup");
      });
    });
    pop.querySelector(".backup-freq-select").addEventListener("change", (e) => {
      state.backupReminderFreq = e.target.value;
      scheduleSave();
      const weekdayRow = pop.querySelector(".backup-weekday-row");
      const monthdayRow = pop.querySelector(".backup-monthday-row");
      if (weekdayRow) weekdayRow.classList.toggle("bk-hidden", e.target.value !== "weekly");
      if (monthdayRow) monthdayRow.classList.toggle("bk-hidden", e.target.value !== "monthly");
    });
    pop.querySelector(".backup-weekday-select").addEventListener("change", (e) => {
      state.backupReminderWeekday = parseInt(e.target.value, 10);
      scheduleSave();
    });
    pop.querySelector(".backup-monthday-input").addEventListener("change", (e) => {
      let v = parseInt(e.target.value, 10);
      if (isNaN(v)) v = 1;
      v = Math.min(28, Math.max(1, v));
      e.target.value = v;
      state.backupReminderMonthday = v;
      scheduleSave();
    });
    pop.querySelector(".export-btn").addEventListener("click", async () => { await exportData(); });
    const autostartChk = pop.querySelector(".tauri-autostart-chk");
    const autostartSilentRow = pop.querySelector(".tauri-autostart-silent-row");
    const autostartSilentChk = pop.querySelector(".tauri-autostart-silent-chk");
    const syncAutostartSubState = (enabled) => {
      if (autostartSilentChk) autostartSilentChk.disabled = !enabled;
      if (autostartSilentRow) autostartSilentRow.style.opacity = enabled ? "" : "0.48";
    };
    if (autostartChk && window.NHNative && typeof window.NHNative.getAutostartEnabled === "function") {
      syncAutostartSubState(false);
      window.NHNative.getAutostartEnabled().then((en) => {
        autostartChk.checked = !!en;
        syncAutostartSubState(!!en);
      });
      if (autostartSilentChk && typeof window.NHNative.getAutostartSilent === "function") {
        window.NHNative.getAutostartSilent().then((s) => { autostartSilentChk.checked = s !== false; });
        autostartSilentChk.addEventListener("change", async () => {
          const ok = await window.NHNative.setAutostartSilent(autostartSilentChk.checked);
          if (ok) {
            showToast(autostartSilentChk.checked
              ? "Windows açılışında tepside sessiz başlatılacak."
              : "Windows açılışında ana pencere görünür açılacak.");
          } else {
            autostartSilentChk.checked = !autostartSilentChk.checked;
            showToast("Başlangıç pencere modu kaydedilemedi.");
          }
        });
      }
      autostartChk.addEventListener("change", async () => {
        const ok = await window.NHNative.setAutostartEnabled(autostartChk.checked);
        if (ok) {
          syncAutostartSubState(autostartChk.checked);
          showToast(autostartChk.checked
            ? (autostartSilentChk && !autostartSilentChk.checked
              ? "Windows açılışında otomatik başlatma açıldı (pencere görünür)."
              : "Windows açılışında sessiz başlatma açıldı.")
            : "Otomatik başlatma kapatıldı.");
        } else {
          autostartChk.checked = !autostartChk.checked;
          syncAutostartSubState(autostartChk.checked);
          showToast("Otomatik başlatma ayarlanamadı.");
        }
      });
    }
    pop.querySelectorAll(".osw-launch-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const kind = btn.dataset.oswKind;
        if (!(window.NHNative && window.NHNative.isTauri && window.NHNative.isTauri())) {
          showToast("Masaüstü widget'ları yalnızca Windows (.exe) uygulamasında açılır.");
          return;
        }
        if (window.NHOSWidgets && typeof window.NHOSWidgets.openDesktopWidget === "function") {
          const ok = await window.NHOSWidgets.openDesktopWidget(kind);
          showToast(ok ? "Masaüstü widget'ı açıldı ✓" : "Masaüstü widget'ı açılamadı.", !ok);
        }
      });
    });
    const oswCloseAllBtn = pop.querySelector(".osw-close-all-btn");
    if (oswCloseAllBtn) {
      oswCloseAllBtn.addEventListener("click", async () => {
        if (window.NHOSWidgets && typeof window.NHOSWidgets.closeAllDesktopWidgets === "function") {
          const count = await window.NHOSWidgets.closeAllDesktopWidgets();
          showToast(count > 0 ? count + " masaüstü widget'ı kapatıldı." : "Açık masaüstü widget'ı yok.");
        }
      });
    }
    const oswSyncNowBtn = pop.querySelector(".osw-sync-now-btn");
    if (oswSyncNowBtn) {
      oswSyncNowBtn.addEventListener("click", async () => {
        if (window.NHOSWidgets && typeof window.NHOSWidgets.pushSnapshot === "function") {
          await window.NHOSWidgets.pushSnapshot(true);
          showToast("Widget verileri eşitlendi ✓");
        }
      });
    }
    const widgetsOpenAddBtn = pop.querySelector(".widgets-open-add-btn");
    if (widgetsOpenAddBtn) {
      widgetsOpenAddBtn.addEventListener("click", () => {
        closeSettingsPanel();
        const addBtn = document.getElementById("cp-add");
        if (addBtn) addBtn.click();
      });
    }
    const widgetsShowAllHiddenBtn = pop.querySelector(".widgets-show-all-hidden-btn");
    if (widgetsShowAllHiddenBtn) {
      widgetsShowAllHiddenBtn.addEventListener("click", () => {
        (state.widgets || []).forEach((w) => { if (w.hidden) w.hidden = false; });
        renderAll();
        scheduleSave();
        showToast("Tüm gizli widget'lar geri getirildi.");
        reopenGlobalSettings(anchorEl, "widgets");
      });
    }
    const otaUrlInp = pop.querySelector(".ota-url-inp");
    if (otaUrlInp && window.NHNative) {
      otaUrlInp.addEventListener("change", () => {
        window.NHNative.setOtaManifestUrl(otaUrlInp.value);
        showToast("OTA güncelleme adresi kaydedildi.");
      });
    }
    const otaCheckBtn = pop.querySelector(".ota-check-btn");
    if (otaCheckBtn && window.NHNative) {
      otaCheckBtn.addEventListener("click", async () => {
        otaCheckBtn.disabled = true;
        try { await window.NHNative.checkForUpdates(true); } finally { otaCheckBtn.disabled = false; }
      });
    }
    const refreshNotifPermBadge = async () => {
      const badge = pop.querySelector(".notif-perm-badge");
      if (!badge || !window.NHNative || typeof window.NHNative.getNotificationPermissionStatus !== "function") return;
      try {
        const st = await window.NHNative.getNotificationPermissionStatus();
        if (!pop.isConnected || !badge.isConnected) return;
        badge.classList.remove("is-ok", "is-warn", "is-err", "is-default");
        if (st === "granted") {
          badge.textContent = "İzin: Verildi";
          badge.classList.add("is-ok");
        } else if (st === "denied") {
          badge.textContent = "İzin: Reddedildi";
          badge.classList.add("is-err");
        } else if (st === "default" || st === "prompt") {
          badge.textContent = "İzin: Sorulmadı";
          badge.classList.add("is-warn");
        } else {
          badge.textContent = "İzin: Desteklenmiyor";
          badge.classList.add("is-default");
        }
      } catch (_) {}
    };
    refreshNotifPermBadge();

    const notifSoundToggle = pop.querySelector(".notif-sound-toggle");
    if (notifSoundToggle && window.NHNative && typeof window.NHNative.setNotificationPrefs === "function") {
      notifSoundToggle.addEventListener("click", () => {
        const cur = window.NHNative.getNotificationPrefs();
        const next = window.NHNative.setNotificationPrefs({ sound: !cur.sound });
        notifSoundToggle.classList.toggle("is-on", !!next.sound);
        notifSoundToggle.textContent = next.sound ? "Açık" : "Kapalı";
        showToast(next.sound ? "Bildirim sesi açıldı" : "Bildirim sesi kapatıldı");
      });
    }
    const notifVibrateToggle = pop.querySelector(".notif-vibrate-toggle");
    if (notifVibrateToggle && window.NHNative && typeof window.NHNative.setNotificationPrefs === "function") {
      notifVibrateToggle.addEventListener("click", () => {
        const cur = window.NHNative.getNotificationPrefs();
        const next = window.NHNative.setNotificationPrefs({ vibrate: !cur.vibrate });
        notifVibrateToggle.classList.toggle("is-on", !!next.vibrate);
        notifVibrateToggle.textContent = next.vibrate ? "Açık" : "Kapalı";
        showToast(next.vibrate ? "Bildirim titreşimi açıldı" : "Bildirim titreşimi kapatıldı");
      });
    }
    const notifHapticsToggle = pop.querySelector(".notif-haptics-toggle");
    if (notifHapticsToggle && window.NHNative && typeof window.NHNative.setNotificationPrefs === "function") {
      notifHapticsToggle.addEventListener("click", () => {
        const cur = window.NHNative.getNotificationPrefs();
        const next = window.NHNative.setNotificationPrefs({ haptics: !(cur.haptics !== false) });
        notifHapticsToggle.classList.toggle("is-on", next.haptics !== false);
        notifHapticsToggle.textContent = next.haptics !== false ? "Açık" : "Kapalı";
        if (next.haptics !== false && typeof window.NHNative.haptic === "function") {
          window.NHNative.haptic("light");
        }
        showToast(next.haptics !== false ? "Dokunsal geri bildirim açıldı" : "Dokunsal geri bildirim kapatıldı");
      });
    }

    const notifDndToggle = pop.querySelector(".notif-dnd-toggle");
    const notifDndBadge = pop.querySelector(".notif-dnd-badge");
    const notifDndRow = pop.querySelector(".notif-dnd-times-row");
    const notifDndStart = pop.querySelector(".notif-dnd-start");
    const notifDndEnd = pop.querySelector(".notif-dnd-end");
    const syncNotifDndUi = (prefs) => {
      if (!prefs) return;
      const on = !!prefs.dndEnabled;
      if (notifDndToggle) {
        notifDndToggle.classList.toggle("is-on", on);
        notifDndToggle.textContent = on ? "Açık" : "Kapalı";
      }
      if (notifDndBadge) {
        notifDndBadge.textContent = on ? ("Açık · " + prefs.dndStart + "–" + prefs.dndEnd) : "Kapalı";
        notifDndBadge.classList.toggle("is-default", !on);
      }
      if (notifDndRow) notifDndRow.style.opacity = on ? "" : "0.48";
      if (notifDndStart) {
        notifDndStart.disabled = !on;
        if (document.activeElement !== notifDndStart) notifDndStart.value = prefs.dndStart;
      }
      if (notifDndEnd) {
        notifDndEnd.disabled = !on;
        if (document.activeElement !== notifDndEnd) notifDndEnd.value = prefs.dndEnd;
      }
    };
    if (notifDndToggle && window.NHNative && typeof window.NHNative.setNotificationPrefs === "function") {
      notifDndToggle.addEventListener("click", () => {
        const cur = window.NHNative.getNotificationPrefs();
        const next = window.NHNative.setNotificationPrefs({ dndEnabled: !cur.dndEnabled });
        syncNotifDndUi(next);
        showToast(next.dndEnabled ? ("Sessiz saatler açıldı (" + next.dndStart + "–" + next.dndEnd + ")") : "Sessiz saatler kapatıldı");
      });
    }
    if (notifDndStart && window.NHNative && typeof window.NHNative.setNotificationPrefs === "function") {
      notifDndStart.addEventListener("change", () => {
        const next = window.NHNative.setNotificationPrefs({ dndStart: notifDndStart.value });
        syncNotifDndUi(next);
      });
    }
    if (notifDndEnd && window.NHNative && typeof window.NHNative.setNotificationPrefs === "function") {
      notifDndEnd.addEventListener("change", () => {
        const next = window.NHNative.setNotificationPrefs({ dndEnd: notifDndEnd.value });
        syncNotifDndUi(next);
      });
    }
    pop.querySelectorAll(".notif-type-chk").forEach((chk) => {
      chk.addEventListener("change", () => {
        const typeKey = chk.dataset.notifType;
        if (!typeKey || !window.NHNative || typeof window.NHNative.setNotificationPrefs !== "function") return;
        const patchTypes = {};
        patchTypes[typeKey] = !!chk.checked;
        window.NHNative.setNotificationPrefs({ types: patchTypes });
      });
    });

    const notifPrefsTestBtn = pop.querySelector(".notif-prefs-test-btn");
    if (notifPrefsTestBtn && window.NHNative && typeof window.NHNative.notify === "function") {
      notifPrefsTestBtn.addEventListener("click", async () => {
        const prefs = window.NHNative.getNotificationPrefs();
        if (typeof window.NHNative.ensureNotificationPermission === "function") {
          await window.NHNative.ensureNotificationPermission();
        }
        await refreshNotifPermBadge();
        const sent = await window.NHNative.notify(
          "Pantheon Bildirim Testi",
          "Ses: " + (prefs.sound ? "Açık" : "Kapalı") + " · Titreşim: " + (prefs.vibrate ? "Açık" : "Kapalı"),
          { ignoreDnd: true }
        );
        if (!sent && typeof window.NHNative.triggerAlert === "function") {
          await window.NHNative.triggerAlert(Object.assign({}, prefs, { ignoreDnd: true }));
        }
        showToast(sent ? "Test bildirimi gönderildi ✓" : "Önizleme oynatıldı (sistem izni kapalı olabilir)");
      });
    }
    const notifPermBtn = pop.querySelector(".notif-perm-btn");
    if (notifPermBtn && window.NHNative && typeof window.NHNative.ensureNotificationPermission === "function") {
      notifPermBtn.addEventListener("click", async () => {
        const granted = await window.NHNative.ensureNotificationPermission();
        await refreshNotifPermBadge();
        showToast(granted ? "Bildirim izni etkin ✓" : "Bildirim izni verilmedi / sistem ayarlarından açın.");
      });
    }
    pop.querySelector(".import-input").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (file) importData(file);
      closeAnyPopover();
    });
    wireSecurityPane(pop, anchorEl);
    const hafizaStatusBox = pop.querySelector(".hafiza-status-box.is-clickable");
    if (hafizaStatusBox && hafizaFileHandle) {
      hafizaStatusBox.addEventListener("click", async () => {
        try {
          const perm = await hafizaFileHandle.requestPermission({ mode: "readwrite" });
          if (perm === "granted") {
            hafizaPermissionState = "connected";
            updateHafizaReconnectPill();
            await writeStateToHafizaFile();
            showToast("hafiza.txt canlı kaydı yeniden etkinleştirildi.");
            reopenGlobalSettings(anchorEl, "backup");
          }
        } catch (err) {
          showToast("Dosya izni alınamadı.");
        }
      });
    }
    const hafizaConnectBtn = pop.querySelector(".hafiza-connect-btn");
    if (hafizaConnectBtn) {
      hafizaConnectBtn.addEventListener("click", async () => {
        await connectHafizaFile();
        reopenGlobalSettings(anchorEl, "backup");
      });
    }
    const hafizaReadBtn = pop.querySelector(".hafiza-read-btn");
    if (hafizaReadBtn) {
      hafizaReadBtn.addEventListener("click", async () => {
        await loadFromHafizaFile();
        closeAnyPopover();
      });
    }
    const hafizaDownloadBtn = pop.querySelector(".hafiza-download-btn");
    if (hafizaDownloadBtn) {
      hafizaDownloadBtn.addEventListener("click", () => {
        downloadHafizaTxt();
      });
    }
    const hafizaDisconnectBtn = pop.querySelector(".hafiza-disconnect-btn");
    if (hafizaDisconnectBtn) {
      hafizaDisconnectBtn.addEventListener("click", async () => {
        await disconnectHafizaFile();
        reopenGlobalSettings(anchorEl, "backup");
      });
    }
    pop.querySelectorAll(".trash-restore-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        restoreFromTrash(btn.dataset.id);
        showToast("Not çöp kutusundan geri yüklendi.");
        reopenGlobalSettings(anchorEl, "backup");
      });
    });
    const trashClearAllBtn = pop.querySelector(".trash-clear-all-btn");
    if (trashClearAllBtn) {
      trashClearAllBtn.addEventListener("click", async () => {
        const count = (state.trash || []).length;
        if (!count) return;
        const ok = await nhConfirm({
          title: "Çöp Kutusunu Temizle",
          message: "Çöp kutusundaki tüm " + count + " öğe kalıcı olarak silinecek ve geri alınamayacak. Devam edilsin mi?",
          confirmText: "Tümünü Temizle",
          danger: true,
        });
        if (!ok) return;
        state.trash = [];
        scheduleSave();
        showToast("Çöp kutusu temizlendi.");
        reopenGlobalSettings(anchorEl, "backup");
      });
    }
    pop.querySelectorAll(".trash-purge-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const ok = await nhConfirm({
          title: "Kalıcı Olarak Sil",
          message: "Bu not kalıcı olarak silinecek ve geri alınamayacak. Devam edilsin mi?",
          confirmText: "Kalıcı Sil",
          danger: true,
        });
        if (!ok) return;
        purgeFromTrash(btn.dataset.id);
        showToast("Not kalıcı olarak silindi.");
        reopenGlobalSettings(anchorEl, "backup");
      });
    });
    wireSnapshotsPane(pop, anchorEl);

    // Bulut Senkron (Cloudflare Workers + D1 + E2EE) kontrolleri
    if (window.NHSync) {
      const initSyncCfg = window.NHSync.getConfig();
      if (window.NHSync.updateQuotaBoxes) window.NHSync.updateQuotaBoxes(initSyncCfg.lastUsage || null);
      if (initSyncCfg.url && initSyncCfg.token && window.NHSync.fetchUsage) {
        window.NHSync.fetchUsage().catch(() => {});
      }
      const syncUrlInp = pop.querySelector(".sync-url-inp");
      const syncTokInp = pop.querySelector(".sync-token-inp");
      const syncPassInp = pop.querySelector(".sync-pass-inp");
      const syncToggleBtn = pop.querySelector(".sync-toggle-btn");
      const syncTestBtn = pop.querySelector(".sync-test-btn");
      const syncNowBtn = pop.querySelector(".sync-now-btn");
      const syncCopyBtn = pop.querySelector(".sync-copy-pair-btn");
      const syncPasteBtn = pop.querySelector(".sync-paste-pair-btn");

      const saveSyncFields = () => {
        window.NHSync.updateConfig({
          url: syncUrlInp ? syncUrlInp.value.trim() : "",
          token: syncTokInp ? syncTokInp.value.trim() : "",
          passphrase: syncPassInp ? syncPassInp.value : "",
        });
      };
      [syncUrlInp, syncTokInp, syncPassInp].forEach((inp) => {
        if (inp) inp.addEventListener("change", saveSyncFields);
      });

      if (syncToggleBtn) {
        syncToggleBtn.addEventListener("click", () => {
          saveSyncFields();
          const cur = window.NHSync.getConfig();
          const nextOn = !cur.enabled;
          if (nextOn && (!cur.url || !cur.token || !cur.passphrase)) {
            showToast("Senkronu açmak için URL, erişim anahtarı ve şifreleme parolasını doldur.");
            return;
          }
          window.NHSync.updateConfig({ enabled: nextOn });
          syncToggleBtn.classList.toggle("is-on", nextOn);
          syncToggleBtn.textContent = nextOn ? "Açık" : "Kapalı";
          if (nextOn) {
            showToast("Bulut senkron etkinleştirildi.");
            window.NHSync.syncNow({ pushChanges: true });
          } else {
            showToast("Bulut senkron kapatıldı.");
          }
        });
      }

      if (syncTestBtn) {
        syncTestBtn.addEventListener("click", async () => {
          saveSyncFields();
          syncTestBtn.disabled = true;
          syncTestBtn.textContent = "Test ediliyor…";
          try {
            const res = await window.NHSync.testConnection();
            if (res.ok) {
              const bCount = (res.info && res.info.blobCount) || 0;
              const rev = (res.info && res.info.rev) || 0;
              showToast("Bağlantı başarılı! (v" + rev + " · " + bCount + " medya)");
            } else {
              showToast("Bağlantı hatası: " + (res.error || "bilinmiyor"));
            }
          } finally {
            if (syncTestBtn.isConnected) {
              syncTestBtn.disabled = false;
              syncTestBtn.textContent = "Bağlantıyı Test Et";
            }
          }
        });
      }

      if (syncNowBtn) {
        syncNowBtn.addEventListener("click", async () => {
          saveSyncFields();
          const cur = window.NHSync.getConfig();
          if (!cur.url || !cur.token || !cur.passphrase) {
            showToast("Önce URL, erişim anahtarı ve şifreleme parolasını gir.");
            return;
          }
          syncNowBtn.disabled = true;
          syncNowBtn.textContent = "Eşitleniyor…";
          try {
            const res = await window.NHSync.syncNow({ force: true, pushChanges: true });
            if (res.ok) {
              showToast("Eşitleme tamamlandı (v" + res.rev + ").");
              if (window.NHSync.fetchUsage) window.NHSync.fetchUsage().catch(() => {});
            } else {
              showToast("Eşitleme hatası: " + (res.error || "bilinmiyor"));
            }
          } finally {
            if (syncNowBtn.isConnected) {
              syncNowBtn.disabled = false;
              syncNowBtn.textContent = "Şimdi Eşitle";
            }
          }
        });
      }

      if (syncCopyBtn) {
        syncCopyBtn.addEventListener("click", async () => {
          saveSyncFields();
          try {
            const code = window.NHSync.exportPairingCode();
            if (navigator.clipboard && navigator.clipboard.writeText) {
              await navigator.clipboard.writeText(code);
              showToast("Eşleştirme kodu panoya kopyalandı! Telefona yapıştırabilirsin.");
            } else {
              await nhPrompt({ title: "Eşleştirme Kodu", message: "Bu kodu kopyalayıp diğer cihaza yapıştır:", defaultValue: code, confirmText: "Tamam" });
            }
          } catch (err) {
            showToast(err.message || "Eşleştirme kodu üretilemedi.");
          }
        });
      }

      if (syncPasteBtn) {
        syncPasteBtn.addEventListener("click", async () => {
          const code = await nhPrompt({
            title: "Eşleştirme Kodu Yapıştır",
            message: "Diğer cihazdan kopyaladığın PANTHEON-SYNC:... kodunu yapıştır:",
            placeholder: "PANTHEON-SYNC:...",
            confirmText: "Eşleştir",
          });
          if (!code) return;
          try {
            window.NHSync.importPairingCode(code);
            showToast("Cihaz eşleştirildi! Veriler çekiliyor…");
            reopenGlobalSettings(anchorEl, "backup");
            const res = await window.NHSync.syncNow({ force: true, pullOnly: false });
            if (res.ok) showToast("Senkron tamamlandı (v" + res.rev + ")!");
            else if (res.error) showToast("Eşitleme uyarısı: " + res.error);
          } catch (err) {
            showToast(err.message || "Geçersiz eşleştirme kodu.");
          }
        });
      }
    }
  }

  function wireSnapshotsPane(pop, anchorEl) {
    const container = pop.querySelector(".snap-list-container");
    const countEl = pop.querySelector(".snap-count");
    const sizeEl = pop.querySelector(".snap-total-size");
    const takeBtn = pop.querySelector(".snap-take-btn");

    async function refreshList() {
      if (!pop.isConnected) return;
      const snapshots = await getAllSnapshots();
      snapshots.sort((a, b) => b.at - a.at);

      const totalSize = snapshots.reduce((acc, s) => acc + (s.size || 0), 0);
      if (countEl) countEl.textContent = snapshots.length;
      if (sizeEl) sizeEl.textContent = formatBytes(totalSize);

      if (!container) return;
      if (snapshots.length === 0) {
        container.innerHTML = '<div class="set-empty snap-empty">Henüz sürüm yok</div>';
        return;
      }

      container.innerHTML = snapshots.map((s) => {
        const dateStr = formatDateTime(s.at);
        const sizeStr = formatBytes(s.size);
        const labelSafe = escapeHtml(s.label);
        const labelClass = labelSafe.replace(/\s+/g, "-");
        return (
          '<div class="set-row snap-row" data-id="' + s.id + '">' +
            '<div class="snap-row-main">' +
              '<span class="snap-date">' + dateStr + '</span>' +
              '<span class="snap-badge snap-badge-' + labelClass + '">' + labelSafe + '</span>' +
              '<span class="snap-size">' + sizeStr + '</span>' +
            '</div>' +
            '<div class="snap-row-actions">' +
              '<button type="button" class="snap-restore-btn" data-id="' + s.id + '">Geri Yükle</button>' +
              '<button type="button" class="snap-del-btn danger" data-id="' + s.id + '">Sil</button>' +
            '</div>' +
          '</div>'
        );
      }).join("");

      container.querySelectorAll(".snap-restore-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const snapId = Number(btn.dataset.id) || btn.dataset.id;
          const ok = await nhConfirm({
            title: "Sürüme Geri Yükle",
            message: "Bu sürüme dönülsün mü? Mevcut hâlin ayrıca bir sürüm olarak saklanacak.",
            danger: true,
            confirmText: "Geri Yükle",
            cancelText: "Vazgeç"
          });
          if (!ok) return;

          const snap = await getSnapshotById(snapId);
          if (!snap || !snap.data) {
            showToast("Sürüm bulunamadı.");
            return;
          }

          try {
            const parsed = JSON.parse(snap.data);
            await takeSnapshot("geri yükleme öncesi");
            await applyImportedStateObject(parsed);
            showToast("Sürüm geri yüklendi!");
            reopenGlobalSettings(anchorEl, "backup");
          } catch (err) {
            showToast("Sürüm verisi bozuk: " + (err.message || err));
          }
        });
      });

      container.querySelectorAll(".snap-del-btn").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const snapId = Number(btn.dataset.id) || btn.dataset.id;
          const ok = await nhConfirm({
            title: "Sürümü Sil",
            message: "Bu sürüm silinsin mi?",
            danger: true,
            confirmText: "Sil",
            cancelText: "Vazgeç"
          });
          if (!ok) return;

          await deleteSnapshotById(snapId);
          showToast("Sürüm silindi");
          await refreshList();
        });
      });
    }

    if (takeBtn) {
      takeBtn.addEventListener("click", async () => {
        takeBtn.disabled = true;
        try {
          await takeSnapshot("elle");
          showToast("Sürüm alındı");
          await refreshList();
        } finally {
          takeBtn.disabled = false;
        }
      });
    }

    refreshList();
  }
