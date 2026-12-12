"use strict";
/* 15-popoverlar.js — Widget ayarları ve ekleme popover'ları
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Popover'lar ================= */
  function closeAnyPopover() {
    document.querySelectorAll(".popover").forEach((p) => {
      if (typeof p._cleanup === "function") p._cleanup();
      p.remove();
    });
    document.querySelectorAll(".nh-select-menu").forEach((m) => {
      if (typeof m._cleanup === "function") m._cleanup();
      else m.remove();
    });
    document.querySelectorAll(".nh-select.open").forEach((w) => w.classList.remove("open"));
    document.querySelectorAll(".tb-left-extra.open").forEach((ex) => ex.classList.remove("open"));
    document.querySelectorAll(".tb-more-btn.active").forEach((b) => b.classList.remove("active"));
    if (typeof hideFloatingFormatBar === "function") hideFloatingFormatBar();
  }

  function positionPopoverNear(pop, anchorEl) {
    document.body.appendChild(pop);
    const rect = anchorEl.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    let left = rect.left - popRect.width + rect.width;
    let top = rect.bottom + 6;
    left = Math.max(8, Math.min(left, window.innerWidth - popRect.width - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - popRect.height - 8));
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    function outsideCloser(e) {
      if (!popHas(pop, e) && !(anchorEl && anchorEl.contains(e.target))) {
        if (typeof pop._cleanup === "function") pop._cleanup();
        pop.remove();
      }
    }
    pop._cleanup = () => document.removeEventListener("click", outsideCloser);
    setTimeout(() => { if (pop.isConnected) document.addEventListener("click", outsideCloser); }, 0);
  }

  function wireAccordion(pop, onToggle) {
    pop.querySelectorAll(".section-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const content = pop.querySelector("#" + btn.dataset.target);
        const isOpen = content.classList.toggle("open");
        btn.classList.toggle("open", isOpen);
        if (typeof onToggle === "function") requestAnimationFrame(onToggle);
      });
    });
  }

  function imageOverlayListHtml(w) {
    const overlays = w.imageOverlays || [];
    if (!overlays.length) return '<div class="set-empty">Henüz resim eklenmedi.</div>';
    return overlays.map((ov) =>
      '<div class="img-overlay-list-item" data-id="' + ov.id + '">' +
        '<img src="' + ov.src + '">' +
        '<span>Resim</span>' +
        '<button class="img-overlay-item-delete" data-id="' + ov.id + '" title="Sil">' + ICON.close + '</button>' +
      "</div>"
    ).join("");
  }

  function openSettingsPanel(w, el, bgLayerEl, titlebarEl) {
    closeAnyPopover();
    const isSpotify = w.type === "spotify";
    const pop = document.createElement("div");
    pop.className = "popover widget-settings-panel";
    pop.dataset.widgetId = w.id;
    pop.innerHTML =
      '<div class="panel-header"><span>Widget Ayarları</span><button class="panel-close-btn">' + ICON.close + '</button></div>' +
      (!isSpotify
        ? '<label>Kenarlık <span style="display:inline-flex;align-items:center;gap:6px;"><input type="color" class="border-color-input" value="' + (w.borderColor || "#3a3a3c") + '"><button type="button" class="border-clear-btn" style="padding:2px 6px;font-size:10px;">Sıfırla</button></span></label><hr>'
        : "") +
      (w.type === "clock"
        ? '<label>Ofset (saat) <input type="number" step="0.5" class="clock-offset-setting" value="' + (w.clockOffset || 0) + '"></label>' +
          '<label>Etiket <input type="text" class="clock-label-setting" value="' + escapeHtml(w.clockLabel || "") + '" placeholder="Los Angeles"></label><hr>'
        : "") +
      (w.type === "money"
        ? '<label>Gelen/Mevcut Rengi <input type="color" class="money-color-plus-setting" value="' + (w.moneyColorPlus || "#4ADE80") + '"></label>' +
          '<label>Harcanan Rengi <input type="color" class="money-color-minus-setting" value="' + (w.moneyColorMinus || "#F87171") + '"></label><hr>'
        : "") +
      (w.type === "habit"
        ? '<label>Alışkanlık Rengi <input type="color" class="habit-color-setting" value="' + (w.habitColor || "#4ADE80") + '"></label>' +
          '<label><input type="checkbox" class="habit-notify-setting"' + (w.notifyEvening ? " checked" : "") + '> 21:00\'de tamamlanmadıysa hatırlat</label><hr>'
        : "") +
      (w.type === "timepie"
        ? '<label><input type="checkbox" class="timepie-notify-setting"' + (w.notifyBlockSwitch ? " checked" : "") + '> Blok geçişlerinde bildirim gönder</label><hr>'
        : "") +
      (w.type === "today"
        ? '<label>Görünüm <select class="today-period-setting">' +
            ["day", "week", "month"].map((p) => '<option value="' + p + '"' + ((w.todayPeriod || "day") === p ? " selected" : "") + '>' + (p === "day" ? "Gün" : p === "week" ? "Hafta" : "Ay") + "</option>").join("") +
          "</select></label><hr>"
        : "") +
      (w.type === "countdown"
        ? '<label>Başlangıç Tarihi <input type="datetime-local" class="cd-start-setting" value="' + (w.countdownStart || "") + '"></label>' +
          '<label>Hedef Tarih <input type="datetime-local" class="cd-target-setting" value="' + (w.countdownTarget || "") + '"></label>' +
          '<label>Format <select class="cd-precision-setting">' +
            '<option value="hour"' + (w.countdownPrecision === "hour" ? " selected" : "") + '>Saat (sa:dk:sn)</option>' +
            '<option value="day"' + (w.countdownPrecision === "day" || !w.countdownPrecision ? " selected" : "") + '>Gün (gün+sa+dk)</option>' +
            '<option value="week"' + (w.countdownPrecision === "week" ? " selected" : "") + '>Hafta/Ay (sadece gün)</option>' +
          "</select></label><hr>"
        : "") +
      (w.type === "text"
        ? '<button class="section-toggle" data-target="sec-pw"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.lock + ' Şifre</span></button>' +
          '<div class="section-content" id="sec-pw">' +
            (w.password
              ? '<button class="pw-lock-now-btn">Şimdi Kilitle</button><button class="danger pw-remove-btn">Şifreyi Kaldır</button>'
              : '<input type="password" class="pw-set-input" placeholder="Yeni şifre"><button class="pw-set-btn">Şifre Ekle</button>') +
          "</div>" +
          '<hr>'
        : "") +
      (isSpotify
        ? '<button class="section-toggle open" data-target="sec-spotify-theme"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.palette + ' Widget Teması</span></button>' +
          '<div class="section-content open" id="sec-spotify-theme">' +
            '<div class="sp-theme-grid">' +
              ((window.NHSpotify && window.NHSpotify.getThemes()) || []).map((t) => {
                const curTid = (window.NHSpotify && window.NHSpotify.getThemes().some((x) => x.id === w.spotifyTheme)) ? w.spotifyTheme : "default";
                const isAct = curTid === t.id;
                return (
                  '<button type="button" class="sp-theme-card' + (isAct ? " active" : "") + '" data-sp-theme-id="' + escapeHtml(t.id) + '" title="' + escapeHtml(t.desc || t.label) + '">' +
                    '<span class="sp-theme-swatch" style="background:' + escapeHtml(t.swatch || "#6366f1") + '"></span>' +
                    '<span class="sp-theme-meta">' +
                      '<span class="sp-theme-name">' + escapeHtml(t.label) + '</span>' +
                      '<span class="sp-theme-desc">' + escapeHtml(t.desc || "") + '</span>' +
                    '</span>' +
                  '</button>'
                );
              }).join("") +
            '</div>' +
            '<label class="sp-lock-sync-row"><input type="checkbox" class="sp-vinyl-toggle"' + (w.spotifyVinyl ? " checked" : "") + '><span>Plak (Vinyl) modu (dönen yuvarlak kapak)</span></label>' +
            '<label class="sp-lock-sync-row"><input type="checkbox" class="sp-sync-lock-theme"' + (state.spotifyLockTheme && state.spotifyLockTheme === (w.spotifyTheme || "default") ? " checked" : "") + '><span>Kilit ekranı oynatıcısına da uygula</span></label>' +
          '</div>' +
          '<hr>' +
          '<button class="section-toggle" data-target="sec-spotify"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.spotify + ' Spotify Web API Bağlantısı</span></button>' +
          '<div class="section-content" id="sec-spotify">' +
            '<label style="flex-direction:column;align-items:stretch;gap:4px;"><span>Spotify Client ID</span><input type="text" class="sp-client-id-setting" placeholder="Spotify Developer Client ID..." value="' + escapeHtml((state.spotifyAuth && state.spotifyAuth.clientId) || "") + '"></label>' +
            '<label style="flex-direction:column;align-items:stretch;gap:4px;margin-top:4px;"><span>veya Hızlı Access Token</span><input type="password" class="sp-token-setting" placeholder="Bearer Access Token (opsiyonel)..." value="' + escapeHtml((state.spotifyAuth && state.spotifyAuth.accessToken) || "") + '"></label>' +
            '<div style="display:flex;gap:6px;margin-top:6px;">' +
              '<button type="button" class="pw-set-btn sp-oauth-btn" style="flex:1;">OAuth ile Bağlan</button>' +
              '<button type="button" class="danger sp-disconnect-btn">Bağlantıyı Kes</button>' +
            '</div>' +
          '</div>' +
          '<hr>'
        : "") +
      (!isSpotify
        ? '<button class="section-toggle" data-target="sec-titlebar"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.sliders + ' Üst Bar</span></button>' +
          '<div class="section-content" id="sec-titlebar">' +
            '<label>Renk <input type="color" class="tb-color-input" value="' + (w.titlebarColor || "#1b1b1e") + '"></label>' +
            '<label>Saydamlık <input type="range" class="tb-opacity-input" min="0.1" max="1" step="0.05" value="' + (w.titlebarOpacity != null ? w.titlebarOpacity : 1) + '"></label>' +
            '<label>Bulanıklık <input type="range" class="tb-blur-input" min="0" max="100" step="1" value="' + (w.titlebarBlur || 0) + '"></label>' +
            '<button class="tb-clear-btn">Varsayılana Dön</button>' +
          "</div>" +
          '<hr>' +
          '<button class="section-toggle" data-target="sec-bg"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.palette + ' Arka Plan</span></button>' +
          '<div class="section-content" id="sec-bg">' +
            '<label>Renk <input type="color" class="bg-color-input" value="' + (w.bgColor || "#202023") + '"></label>' +
            '<label>Resim <input type="file" class="bg-image-input" accept="image/*"></label>' +
            '<label>Resim boyutu <input type="range" class="bg-scale-input" min="50" max="300" step="5" value="' + (w.bgImageScale || 100) + '"></label>' +
            '<label>Resim X <input type="range" class="bg-posx-input" min="0" max="100" step="1" value="' + (w.bgImagePosX != null ? w.bgImagePosX : 50) + '"></label>' +
            '<label>Resim Y <input type="range" class="bg-posy-input" min="0" max="100" step="1" value="' + (w.bgImagePosY != null ? w.bgImagePosY : 50) + '"></label>' +
            '<label>Saydamlık <input type="range" class="opacity-input" min="0.1" max="1" step="0.05" value="' + (w.opacity != null ? w.opacity : 1) + '"></label>' +
            '<label>Bulanıklık <input type="range" class="blur-input" min="0" max="100" step="1" value="' + (w.blur || 0) + '"></label>' +
            '<button class="bg-clear-btn">Varsayılana Dön</button>' +
          "</div>" +
          '<hr>' +
          (!(w.type === "text" && typeof isNoteLocked === "function" && isNoteLocked(w))
            ? '<button class="section-toggle" data-target="sec-img"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.image + ' Resim Katmanları</span></button>' +
              '<div class="section-content" id="sec-img">' +
                '<label>Resim Ekle <input type="file" class="img-overlay-add-input" accept="image/*"></label>' +
                '<div class="img-overlay-list">' + imageOverlayListHtml(w) + "</div>" +
              "</div>" +
              '<hr>'
            : "")
        : "") +
      (["text", "sticky", "money", "calendar"].includes(w.type)
        ? '<button class="section-toggle" data-target="sec-export"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.download + ' Dışa / İçe Aktar</span></button>' +
          '<div class="section-content" id="sec-export">' +
            '<div class="export-md-wrap">' +
              '<button type="button" class="pw-set-btn export-md-btn"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.download + ' Markdown Olarak İndir (.md)</span></button>' +
              '<button type="button" class="pw-set-btn import-md-btn" style="margin-top:2px;"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.upload + ' Markdown İçe Aktar (.md)</span></button>' +
              '<input type="file" class="import-md-file-input" accept=".md,.markdown,text/markdown,text/plain" style="display:none;">' +
            '</div>' +
          '</div>' +
          '<hr>'
        : "") +
      (isSpotify ? '<button class="hide-widget-btn">Gizle</button>' : "") +
      '<button class="danger delete-btn">Widget\'ı Sil</button>';
    document.body.appendChild(pop);

    function positionSettingsPop() {
      if (!pop.isConnected) return;
      const elRect = el.getBoundingClientRect();
      const popRect = pop.getBoundingClientRect();
      let screenLeft = elRect.right + 12;
      if (screenLeft + popRect.width > window.innerWidth - 10) {
        if (elRect.left - 12 - popRect.width >= 10) {
          screenLeft = elRect.left - 12 - popRect.width;
        } else {
          screenLeft = Math.max(10, window.innerWidth - popRect.width - 10);
        }
      }
      const screenTop = Math.max(10, Math.min(elRect.top, window.innerHeight - popRect.height - 10));
      pop.style.left = screenLeft + "px";
      pop.style.top = screenTop + "px";
    }
    wireAccordion(pop, positionSettingsPop);
    requestAnimationFrame(positionSettingsPop);

    function closePop() {
      if (typeof pop._cleanup === "function") pop._cleanup();
      pop.remove();
    }
    pop.querySelector(".panel-close-btn").addEventListener("click", closePop);
    function outsideCloser(e) {
      if (!popHas(pop, e) && !el.contains(e.target)) closePop();
    }
    pop._cleanup = () => document.removeEventListener("click", outsideCloser);
    setTimeout(() => { if (pop.isConnected) document.addEventListener("click", outsideCloser); }, 0);

    const borderInp = pop.querySelector(".border-color-input");
    if (borderInp) {
      borderInp.addEventListener("input", (e) => {
        w.borderColor = e.target.value;
        el.style.borderColor = w.borderColor;
        scheduleSave();
      });
    }
    const borderClearBtn = pop.querySelector(".border-clear-btn");
    if (borderClearBtn) {
      borderClearBtn.addEventListener("click", () => {
        w.borderColor = null;
        el.style.borderColor = "";
        if (borderInp) borderInp.value = "#3a3a3c";
        scheduleSave();
      });
    }
    if (w.type === "clock") {
      pop.querySelector(".clock-offset-setting").addEventListener("change", (e) => {
        w.clockOffset = parseFloat(e.target.value) || 0;
        scheduleSave();
        updateClockDisplay(el, w);
        if (typeof refreshClockAlarmPill === "function") refreshClockAlarmPill(el, w);
      });
      pop.querySelector(".clock-label-setting").addEventListener("input", (e) => {
        w.clockLabel = e.target.value;
        scheduleSave();
        updateClockDisplay(el, w);
      });
    }
    if (w.type === "money") {
      pop.querySelector(".money-color-plus-setting").addEventListener("input", (e) => {
        w.moneyColorPlus = e.target.value;
        scheduleSave();
        if (el._moneyRerender) el._moneyRerender();
      });
      pop.querySelector(".money-color-minus-setting").addEventListener("input", (e) => {
        w.moneyColorMinus = e.target.value;
        scheduleSave();
        if (el._moneyRerender) el._moneyRerender();
      });
    }
    if (w.type === "habit") {
      pop.querySelector(".habit-color-setting").addEventListener("input", (e) => {
        w.habitColor = e.target.value;
        scheduleSave();
        if (el._habitRerender) el._habitRerender();
        if (typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
      });
      const habNotif = pop.querySelector(".habit-notify-setting");
      if (habNotif) {
        habNotif.addEventListener("change", (e) => {
          w.notifyEvening = !!e.target.checked;
          scheduleSave();
          if (window.NHNative && typeof window.NHNative.scheduleNotificationSync === "function") window.NHNative.scheduleNotificationSync();
          if (typeof showToast === "function") showToast(w.notifyEvening ? "21:00 alışkanlık hatırlatıcısı açıldı." : "Alışkanlık hatırlatıcısı kapatıldı.");
        });
      }
    }
    if (w.type === "timepie") {
      const tpNotif = pop.querySelector(".timepie-notify-setting");
      if (tpNotif) {
        tpNotif.addEventListener("change", (e) => {
          w.notifyBlockSwitch = !!e.target.checked;
          scheduleSave();
          if (window.NHNative && typeof window.NHNative.scheduleNotificationSync === "function") window.NHNative.scheduleNotificationSync();
          if (typeof showToast === "function") showToast(w.notifyBlockSwitch ? "24 Saat blok geçiş bildirimi açıldı." : "Blok geçiş bildirimi kapatıldı.");
        });
      }
    }
    if (w.type === "today") {
      pop.querySelector(".today-period-setting").addEventListener("change", (e) => {
        w.todayPeriod = e.target.value;
        scheduleSave();
        if (el._todayRerender) el._todayRerender();
      });
    }
    if (w.type === "countdown") {
      const startInp = pop.querySelector(".cd-start-setting");
      if (startInp) {
        startInp.addEventListener("change", (e) => {
          w.countdownStart = e.target.value;
          scheduleSave();
          updateCountdownDisplay(el, w);
        });
      }
      pop.querySelector(".cd-target-setting").addEventListener("change", (e) => {
        if (!w.countdownStart && typeof toLocalDatetimeInputStr === "function") {
          w.countdownStart = toLocalDatetimeInputStr(new Date());
          if (startInp) startInp.value = w.countdownStart;
        }
        w.countdownTarget = e.target.value;
        w._cdNotified = false;
        scheduleSave();
        updateCountdownDisplay(el, w);
        if (typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
      });
      pop.querySelector(".cd-precision-setting").addEventListener("change", (e) => {
        w.countdownPrecision = e.target.value;
        scheduleSave();
        updateCountdownDisplay(el, w);
      });
    }
    if (!isSpotify) {
      const tbColorInp = pop.querySelector(".tb-color-input");
      const tbOpInp = pop.querySelector(".tb-opacity-input");
      const tbBlurInp = pop.querySelector(".tb-blur-input");
      tbColorInp.addEventListener("input", (e) => {
        w.titlebarColor = e.target.value;
        applyTitlebarStyle(w, titlebarEl);
        scheduleSave();
      });
      tbOpInp.addEventListener("input", (e) => {
        w.titlebarOpacity = parseFloat(e.target.value);
        applyTitlebarStyle(w, titlebarEl);
        scheduleSave();
      });
      tbBlurInp.addEventListener("input", (e) => {
        w.titlebarBlur = parseFloat(e.target.value);
        applyTitlebarStyle(w, titlebarEl);
        scheduleSave();
      });
      pop.querySelector(".tb-clear-btn").addEventListener("click", () => {
        w.titlebarColor = null;
        w.titlebarOpacity = 1;
        w.titlebarBlur = 0;
        tbColorInp.value = "#1b1b1e";
        tbOpInp.value = "1";
        tbBlurInp.value = "0";
        applyTitlebarStyle(w, titlebarEl);
        scheduleSave();
      });
      const bgColorInp = pop.querySelector(".bg-color-input");
      const bgImgInp = pop.querySelector(".bg-image-input");
      const bgScaleInp = pop.querySelector(".bg-scale-input");
      const bgPosXInp = pop.querySelector(".bg-posx-input");
      const bgPosYInp = pop.querySelector(".bg-posy-input");
      const opInp = pop.querySelector(".opacity-input");
      const blurInp = pop.querySelector(".blur-input");
      bgColorInp.addEventListener("input", (e) => {
        w.bgColor = e.target.value;
        applyWidgetBgLayer(w, bgLayerEl);
        scheduleSave();
      });
      bgImgInp.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        w.bgImage = await fileToDataURL(file);
        applyWidgetBgLayer(w, bgLayerEl);
        scheduleSave();
      });
      bgScaleInp.addEventListener("input", (e) => {
        w.bgImageScale = parseFloat(e.target.value);
        applyWidgetBgLayer(w, bgLayerEl);
        scheduleSave();
      });
      bgPosXInp.addEventListener("input", (e) => {
        w.bgImagePosX = parseFloat(e.target.value);
        applyWidgetBgLayer(w, bgLayerEl);
        scheduleSave();
      });
      bgPosYInp.addEventListener("input", (e) => {
        w.bgImagePosY = parseFloat(e.target.value);
        applyWidgetBgLayer(w, bgLayerEl);
        scheduleSave();
      });
      opInp.addEventListener("input", (e) => {
        w.opacity = parseFloat(e.target.value);
        applyWidgetBgLayer(w, bgLayerEl);
        scheduleSave();
      });
      blurInp.addEventListener("input", (e) => {
        w.blur = parseFloat(e.target.value);
        applyWidgetBgLayer(w, bgLayerEl);
        scheduleSave();
      });
      pop.querySelector(".bg-clear-btn").addEventListener("click", () => {
        w.bgColor = null; w.bgImage = null;
        w.bgImageScale = 100; w.bgImagePosX = 50; w.bgImagePosY = 50;
        w.opacity = 1; w.blur = 0;
        bgColorInp.value = "#202023"; bgImgInp.value = "";
        bgScaleInp.value = "100"; bgPosXInp.value = "50"; bgPosYInp.value = "50";
        opInp.value = "1"; blurInp.value = "0";
        applyWidgetBgLayer(w, bgLayerEl);
        scheduleSave();
      });
      function refreshImageOverlayList() {
        const listEl = pop.querySelector(".img-overlay-list");
        if (listEl) listEl.innerHTML = imageOverlayListHtml(w);
        wireImageOverlayListButtons();
      }
      function wireImageOverlayListButtons() {
        pop.querySelectorAll(".img-overlay-item-delete").forEach((btn) => {
          btn.addEventListener("click", () => {
            deleteImageOverlay(w, el, btn.dataset.id);
            refreshImageOverlayList();
          });
        });
      }
      wireImageOverlayListButtons();
      const imgOverlayAddInp = pop.querySelector(".img-overlay-add-input");
      if (imgOverlayAddInp) {
        imgOverlayAddInp.addEventListener("change", async (e) => {
          const file = e.target.files[0];
          if (!file) return;
          await addImageOverlayToWidget(w, el, file);
          refreshImageOverlayList();
          e.target.value = "";
        });
      }
    }
    const hideBtn = pop.querySelector(".hide-widget-btn");
    if (hideBtn) {
      hideBtn.addEventListener("click", () => {
        hideWidget(w.id);
        closePop();
      });
    }
    pop.querySelector(".delete-btn").addEventListener("click", async () => {
      if (w.locked) {
        showToast("Kilitli widget silinemez.");
        return;
      }
      if (w.type === "text" && isNoteLocked(w)) {
        const pw = await nhPrompt({ title: "Kilitli Notu Sil", message: "Silmek için not şifresini gir:", placeholder: "Şifre", password: true, confirmText: "Sil" });
        if (pw === null) return;
        if (!checkNotePassword(w, pw)) { showToast("Yanlış şifre."); return; }
      }
      deleteWidget(w.id);
      closePop();
    });

    const exportWrap = pop.querySelector(".export-md-wrap");
    if (exportWrap) {
      function renderExportInitialBtns() {
        exportWrap.innerHTML =
          '<button type="button" class="pw-set-btn export-md-btn"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.download + ' Markdown Olarak İndir (.md)</span></button>' +
          '<button type="button" class="pw-set-btn import-md-btn" style="margin-top:2px;"><span style="display:inline-flex;align-items:center;gap:6px;">' + ICON.upload + ' Markdown İçe Aktar (.md)</span></button>' +
          '<input type="file" class="import-md-file-input" accept=".md,.markdown,text/markdown,text/plain" style="display:none;">';
        wireExportBtns();
      }

      function wireExportBtns() {
        const exportBtn = exportWrap.querySelector(".export-md-btn");
        const importBtn = exportWrap.querySelector(".import-md-btn");
        const curFileInput = exportWrap.querySelector(".import-md-file-input");

        if (exportBtn) {
          exportBtn.addEventListener("click", () => handleProtectedAction(() => {
            const md = widgetToMarkdown(w);
            const fn = generateExportFileName(w.title);
            (window.downloadMarkdownFile || downloadMarkdownFile)(fn, md);
          }));
        }

        if (importBtn && curFileInput) {
          importBtn.addEventListener("click", () => handleProtectedAction(() => {
            const liveInp = exportWrap.querySelector(".import-md-file-input") || curFileInput;
            if (liveInp) liveInp.click();
          }));

          curFileInput.addEventListener("change", (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              importMarkdownIntoWidget(w, reader.result, file.name);
              closePop();
            };
            reader.readAsText(file, "utf-8");
          });
        }
      }

      function handleProtectedAction(actionCallback) {
        if (w.type === "text" && isNoteLocked(w)) {
          exportWrap.innerHTML =
            '<div class="export-pw-box">' +
              '<input type="password" class="export-pw-input" placeholder="Şifre">' +
              '<button type="button" class="pw-set-btn export-pw-confirm-btn">Onayla</button>' +
              '<div class="export-pw-error" style="display:none;">Yanlış şifre</div>' +
            '</div>';
          const pwInput = exportWrap.querySelector(".export-pw-input");
          const confirmBtn = exportWrap.querySelector(".export-pw-confirm-btn");
          const errorEl = exportWrap.querySelector(".export-pw-error");

          function doConfirm() {
            if (checkNotePassword(w, pwInput.value)) {
              errorEl.style.display = "none";
              renderExportInitialBtns();
              actionCallback();
            } else {
              errorEl.style.display = "block";
              pwInput.value = "";
              pwInput.focus();
            }
          }

          if (confirmBtn) confirmBtn.addEventListener("click", doConfirm);
          if (pwInput) {
            pwInput.addEventListener("keydown", (e) => {
              if (e.key === "Enter") doConfirm();
            });
            pwInput.focus();
          }
        } else {
          actionCallback();
        }
      }

      wireExportBtns();
    }

    if (w.type === "text") {
      const pwSetInput = pop.querySelector(".pw-set-input");
      const pwSetBtn = pwSetInput ? pwSetInput.parentElement.querySelector(".pw-set-btn") : null;
      function applyNewPw() {
        const val = pwSetInput.value;
        if (!val) { showToast("Şifre boş olamaz."); return; }
        w.password = hashPassword(val);
        w.pwLocked = true;
        scheduleSave();
        refreshWidgetLock(w, el);
        closePop();
        showToast("Not şifrelendi.");
      }
      if (pwSetBtn) pwSetBtn.addEventListener("click", applyNewPw);
      if (pwSetInput) pwSetInput.addEventListener("keydown", (e) => { if (e.key === "Enter") applyNewPw(); });
      const pwRemoveBtn = pop.querySelector(".pw-remove-btn");
      if (pwRemoveBtn) {
        pwRemoveBtn.addEventListener("click", async () => {
          if (isNoteLocked(w)) {
            const pw = await nhPrompt({ title: "Şifreyi Kaldır", message: "Şifreyi kaldırmak için mevcut şifreyi gir:", placeholder: "Mevcut şifre", password: true, confirmText: "Kaldır" });
            if (pw === null) return;
            if (!checkNotePassword(w, pw)) { showToast("Yanlış şifre."); return; }
          }
          w.password = null;
          w.pwLocked = false;
          scheduleSave();
          refreshWidgetLock(w, el);
          closePop();
          showToast("Not şifresi kaldırıldı.");
        });
      }
      const pwLockNowBtn = pop.querySelector(".pw-lock-now-btn");
      if (pwLockNowBtn) {
        pwLockNowBtn.addEventListener("click", () => {
          w.pwLocked = true;
          scheduleSave();
          refreshWidgetLock(w, el);
          closePop();
        });
      }
    }

    if (w.type === "spotify") {
      if (!state.spotifyAuth) state.spotifyAuth = { clientId: "", accessToken: "", refreshToken: "", expiresAt: 0 };

      // Spotify Alternatif Tema Seçici & Vinyl Checkbox
      const vinylChk = pop.querySelector(".sp-vinyl-toggle");
      const syncLockChk = pop.querySelector(".sp-sync-lock-theme");
      pop.querySelectorAll(".sp-theme-card").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const tid = btn.dataset.spThemeId || "default";
          w.spotifyTheme = tid;
          pop.querySelectorAll(".sp-theme-card").forEach((b) => b.classList.toggle("active", b === btn));
          if (window.NHSpotify) {
            window.NHSpotify.applyThemeToEl(el, tid, !!w.spotifyVinyl);
            const tDef = window.NHSpotify.getThemes().find((x) => x.id === tid);
            if (tDef && tDef.defaultW && tDef.defaultH) {
              w.w = tDef.defaultW;
              w.h = tDef.defaultH;
              el.style.width = w.w + "px";
              el.style.height = w.h + "px";
            }
          }
          if (syncLockChk && syncLockChk.checked) {
            state.spotifyLockTheme = tid;
            state.spotifyLockVinyl = !!w.spotifyVinyl;
            const lockEl = document.getElementById("lock-spotify-player");
            if (lockEl && window.NHSpotify) window.NHSpotify.applyThemeToEl(lockEl, tid, !!w.spotifyVinyl);
          }
          scheduleSave();
        });
      });
      if (vinylChk) {
        vinylChk.addEventListener("change", () => {
          w.spotifyVinyl = !!vinylChk.checked;
          if (window.NHSpotify) window.NHSpotify.applyThemeToEl(el, w.spotifyTheme || "default", w.spotifyVinyl);
          if (syncLockChk && syncLockChk.checked) {
            state.spotifyLockVinyl = w.spotifyVinyl;
            const lockEl = document.getElementById("lock-spotify-player");
            if (lockEl && window.NHSpotify) window.NHSpotify.applyThemeToEl(lockEl, state.spotifyLockTheme || "default", w.spotifyVinyl);
          }
          scheduleSave();
        });
      }
      if (syncLockChk) {
        syncLockChk.addEventListener("change", () => {
          const tid = syncLockChk.checked ? (w.spotifyTheme || "default") : "default";
          const von = syncLockChk.checked ? !!w.spotifyVinyl : false;
          state.spotifyLockTheme = tid;
          state.spotifyLockVinyl = von;
          const lockEl = document.getElementById("lock-spotify-player");
          if (lockEl && window.NHSpotify) window.NHSpotify.applyThemeToEl(lockEl, tid, von);
          scheduleSave();
        });
      }

      const clientIdInp = pop.querySelector(".sp-client-id-setting");
      const tokenInp = pop.querySelector(".sp-token-setting");
      const oauthBtn = pop.querySelector(".sp-oauth-btn");
      const discBtn = pop.querySelector(".sp-disconnect-btn");
      if (clientIdInp) {
        clientIdInp.addEventListener("input", (e) => {
          state.spotifyAuth.clientId = e.target.value.trim();
          scheduleSave();
        });
      }
      if (tokenInp) {
        tokenInp.addEventListener("change", (e) => {
          const raw = e.target.value.trim();
          const val = typeof cleanSpotifyTokenString === "function" ? cleanSpotifyTokenString(raw) : raw.replace(/^Bearer\s+/i, "");
          state.spotifyAuth.accessToken = val;
          if (val) {
            state.spotifyAuth.expiresAt = Date.now() + 3600 * 1000;
          } else {
            state.spotifyAuth.refreshToken = "";
            state.spotifyAuth.expiresAt = 0;
          }
          scheduleSave();
          if (typeof refreshAllSpotifyWidgets === "function") refreshAllSpotifyWidgets(true);
        });
      }
      if (oauthBtn) {
        oauthBtn.addEventListener("click", () => {
          if (clientIdInp && clientIdInp.value.trim()) {
            state.spotifyAuth.clientId = clientIdInp.value.trim();
            scheduleSave();
          }
          if (typeof startSpotifyPKCEAuth === "function") startSpotifyPKCEAuth();
        });
      }
      if (discBtn) {
        discBtn.addEventListener("click", () => {
          if (typeof disconnectSpotifyAccount === "function") disconnectSpotifyAccount();
          pop.remove();
        });
      }
    }
  }

  function refreshWidgetLock(w, el) {
    const locked = isNoteLocked(w);
    const overlay = el.querySelector(".pw-lock-overlay");
    if (overlay) overlay.style.display = locked ? "flex" : "none";
    const relockBtn = el.querySelector(".pw-relock-btn");
    if (relockBtn) {
      relockBtn.style.display = (w && w.password && !locked) ? "inline-flex" : "none";
    }
    if (locked) {
      if (typeof activeNoteFind !== "undefined" && activeNoteFind && activeNoteFind.widgetEl === el && typeof closeNoteFindBar === "function") {
        closeNoteFindBar(false);
      }
      if (typeof hideFloatingFormatBar === "function") hideFloatingFormatBar();
    }
  }

  const ICON_LABELS_TR = {
    note: "Not", today: "Bugün", calendar: "Takvim", check: "Görev / Alışkanlık",
    money: "Para", timepie: "24 Saat", countdown: "Geri Sayım", clock: "Saat",
    sticky: "Yapışkan Not", image: "Görsel", spotify: "Spotify", weather: "Hava Durumu", bookmarks: "Yer İmleri", series: "Dizi Takip", pencil: "Kalem",
    box: "Kutu", star: "Yıldız", bulb: "Fikir", flame: "Ateş", heart: "Kalp",
    target: "Hedef", bookmark: "Yer İmi", folder: "Klasör", tag: "Etiket",
    code: "Kod", music: "Müzik", lock: "Kilit", bell: "Hatırlatıcı",
  };

  function openEmojiPopover(w, anchorEl) {
    closeAnyPopover();
    const pop = document.createElement("div");
    pop.className = "popover";
    const grid = document.createElement("div");
    grid.className = "icon-picker-grid";
    const currentKey = LEGACY_EMOJI_TO_ICON[w.emoji] || w.emoji;
    ICON_CHOICES.forEach((key) => {
      const b = document.createElement("button");
      if (key === currentKey) b.classList.add("active");
      b.innerHTML = ICON[key] || ICON.note;
      b.title = ICON_LABELS_TR[key] || key;
      b.addEventListener("click", () => {
        w.emoji = key;
        anchorEl.innerHTML = getWidgetIconHtml(key, w.type);
        scheduleSave();
        renderAllNotesList();
        closeAnyPopover();
      });
      grid.appendChild(b);
    });
    pop.appendChild(grid);
    positionPopoverNear(pop, anchorEl);
  }

  function worldPointFromClient(clientX, clientY) {
    const rect = canvasEl.getBoundingClientRect();
    return {
      x: clientX - rect.left - camera.x - 110,
      y: clientY - rect.top - camera.y - 75,
    };
  }
  let _addMenuSpawnOffset = 0;
  function openAddMenu(anchorEl, atClient) {
    closeAnyPopover();
    let spawnPoint;
    if (atClient) {
      spawnPoint = worldPointFromClient(atClient.x, atClient.y);
    } else {
      const c = viewportCenterWorld();
      const step = (_addMenuSpawnOffset % 6) * 24;
      _addMenuSpawnOffset++;
      spawnPoint = { x: c.x + step, y: Math.max(-camera.y + 8, c.y + step) };
    }
    const BUILTIN_ADD_TYPES = new Set([
      "text", "today", "calendar", "habit", "money", "timepie", "countdown",
      "clock", "sticky", "image", "spotify", "weather", "bookmarks", "series", "pensettings"
    ]);
    const extraRegMap = Object.create(null);
    let extraMenuHtml = "";
    if (window.NHWidgets && typeof window.NHWidgets.list === "function") {
      window.NHWidgets.list().forEach((reg) => {
        if (!reg || !reg.type || BUILTIN_ADD_TYPES.has(reg.type)) return;
        if (!reg.label || reg.showInAddMenu !== true) return;
        extraRegMap[reg.type] = reg;
        const ico = (reg.icon && ICON[reg.icon]) ? ICON[reg.icon] : (reg.iconSvg || ICON.note);
        const safeLabel = typeof escapeHtml === "function" ? escapeHtml(String(reg.label)) : String(reg.label);
        const safeType = typeof escapeHtml === "function" ? escapeHtml(String(reg.type)) : String(reg.type);
        extraMenuHtml += '<button class="add-menu-item" data-type="' + safeType + '">' + ico + '<span>' + safeLabel + '</span></button>';
      });
    }

    const pop = document.createElement("div");
    pop.className = "popover add-widget-popover";
    pop.innerHTML =
      '<div class="add-menu-header">Widget Ekle</div>' +
      '<button class="add-menu-item" data-type="text">' + ICON.note + '<span>Not</span></button>' +
      '<button class="add-menu-item" data-type="today">' + ICON.today + '<span>Bugün</span></button>' +
      '<button class="add-menu-item" data-type="calendar">' + ICON.calendar + '<span>Takvim</span></button>' +
      '<button class="add-menu-item" data-type="habit">' + ICON.check + '<span>Alışkanlık</span></button>' +
      '<button class="add-menu-item" data-type="money">' + ICON.money + '<span>Para</span></button>' +
      '<button class="add-menu-item" data-type="timepie">' + ICON.timepie + '<span>24 Saat</span></button>' +
      '<button class="add-menu-item" data-type="countdown">' + ICON.countdown + '<span>Geri Sayım</span></button>' +
      '<button class="add-menu-item" data-type="clock">' + ICON.clock + '<span>Saat</span></button>' +
      '<button class="add-menu-item" data-type="sticky">' + ICON.sticky + '<span>Yapışkan Not</span></button>' +
      '<button class="add-menu-item" data-type="image">' + ICON.image + '<span>Görsel Kartı</span></button>' +
      '<button class="add-menu-item" data-type="spotify">' + ICON.spotify + '<span>Spotify</span></button>' +
      '<button class="add-menu-item" data-type="weather">' + ICON.weather + '<span>Hava Durumu</span></button>' +
      '<button class="add-menu-item" data-type="bookmarks">' + ICON.bookmarks + '<span>Yer İmleri</span></button>' +
      '<button class="add-menu-item" data-type="series">' + ICON.series + '<span>Dizi Takip</span></button>' +
      '<button class="add-menu-item" data-type="pensettings">' + ICON.pencil + '<span>Kalem Ayarları</span></button>' +
      extraMenuHtml +
      '<hr>' +
      '<button class="add-menu-item add-menu-import-md" type="button">' + ICON.upload + '<span>Markdown İçe Aktar</span></button>' +
      '<input type="file" class="add-menu-import-file-input" accept=".md,.markdown,text/markdown,text/plain" style="display:none;">';
    if (atClient) positionPopoverAt(pop, atClient.x, atClient.y);
    else if (anchorEl) positionPopoverNear(pop, anchorEl);
    else positionPopoverAt(pop, Math.round(window.innerWidth / 2 - 100), 80);
    pop.querySelectorAll(".add-menu-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!btn.dataset.type) return;
        const center = spawnPoint;
        const type = btn.dataset.type;
        const reg = extraRegMap[type] || (window.NHWidgets && typeof window.NHWidgets.get === "function" ? window.NHWidgets.get(type) : null);
        const now = new Date();
        pushUndoSnapshot();
        const typeProps = type === "clock"
          ? { clockAlarms: [] }
          : (type === "text" || type === "sticky" || type === "today")
          ? { noteReminders: [] }
          : type === "calendar"
          ? {
              calYear: now.getFullYear(),
              calMonth: now.getMonth(),
              calNotes: {},
              calExtras: {},
              calNoteCats: {},
              calCategories: DEFAULT_CAL_CATEGORIES.slice(),
              calCatHidden: [],
              calViewMode: "month",
            }
          : type === "timepie"
          ? { timeEntries: [] }
          : {};
        const fallbackTitle = (reg && reg.label) || (type === "text" ? "Not" : type === "calendar" ? "Takvim" : type === "sticky" ? "Yapışkan Not" : type === "image" ? "Görsel Kartı" : type === "spotify" ? "Spotify" : type === "weather" ? "Hava Durumu" : type === "bookmarks" ? "Yer İmleri" : type === "series" ? "Dizi Takip" : type === "pensettings" ? "Kalem Ayarları" : type === "timepie" ? "24 Saat" : type === "clock" ? "Saat" : type === "money" ? "Para" : type === "habit" ? "Alışkanlık" : type === "countdown" ? "Geri Sayım" : type === "today" ? "Bugün" : "Not");
        const fallbackEmoji = (reg && reg.icon) || (type === "calendar" ? "calendar" : type === "sticky" ? "sticky" : type === "image" ? "image" : type === "spotify" ? "spotify" : type === "weather" ? "weather" : type === "bookmarks" ? "bookmarks" : type === "series" ? "series" : type === "pensettings" ? "pencil" : type === "timepie" ? "timepie" : type === "clock" ? "clock" : type === "money" ? "money" : type === "habit" ? "check" : type === "countdown" ? "countdown" : type === "today" ? "today" : "note");
        const defaultW = (reg && reg.defaultSize && reg.defaultSize.w) || (type === "calendar" ? 205 : type === "sticky" ? 190 : type === "image" ? 240 : type === "spotify" ? 355 : type === "weather" ? 480 : type === "bookmarks" ? 360 : type === "series" ? 290 : type === "pensettings" ? 215 : type === "timepie" ? 230 : type === "clock" ? 210 : type === "money" ? 255 : type === "habit" ? 225 : type === "countdown" ? 220 : type === "today" ? 240 : 250);
        const defaultH = (reg && reg.defaultSize && reg.defaultSize.h) || (type === "calendar" ? 155 : type === "sticky" ? 170 : type === "image" ? 240 : type === "spotify" ? 176 : type === "weather" ? 192 : type === "bookmarks" ? 132 : type === "series" ? 230 : type === "pensettings" ? 320 : type === "timepie" ? 320 : type === "clock" ? 150 : type === "money" ? 400 : type === "habit" ? 235 : type === "countdown" ? 190 : type === "today" ? 320 : 180);
        const w = makeWidget(Object.assign({
          x: center.x,
          y: center.y,
          type: type,
          title: fallbackTitle,
          emoji: fallbackEmoji,
          w: defaultW,
          h: defaultH,
          pinned: false,
        }, typeProps));
        state.widgets.push(w);
        const newEl = buildWidgetEl(w);
        newEl.classList.add("widget-boot");
        canvasInner.appendChild(newEl);
        if (typeof bringToFront === "function") bringToFront(w);
        if (type === "text") {
          requestAnimationFrame(() => {
            const firstEd = newEl.querySelector(".block-editable");
            if (firstEd) firstEd.focus();
          });
        }
        if ((type === "habit" || type === "countdown") && typeof refreshAllTodayWidgets === "function") refreshAllTodayWidgets();
        scheduleSave();
        renderAllNotesList();
        closeAnyPopover();
      });
    });

    const importBtn = pop.querySelector(".add-menu-import-md");
    const importFileInput = pop.querySelector(".add-menu-import-file-input");
    if (importBtn && importFileInput) {
      importBtn.addEventListener("click", () => {
        importFileInput.click();
      });
      importFileInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          createWidgetFromMarkdown(reader.result, file.name.replace(/\.[^/.]+$/, ""), spawnPoint);
          closeAnyPopover();
        };
        reader.readAsText(file, "utf-8");
      });
    }
  }

  function fileBtnHtml(cls, accept, labelText) {
    return '<label class="file-btn">' +
      '<input type="file" class="file-input-hidden ' + cls + '"' + (accept ? ' accept="' + accept + '"' : "") + '>' +
      '<span class="file-btn-icon">' + ICON.upload + '</span><span class="file-btn-text">' + (labelText || "dosya seç") + '</span>' +
    '</label>';
  }
  function fontSelectHtml(current) {
    const opts = [
      { value: "inter", label: "Inter" },
      { value: "mono", label: "Monospace (JetBrains Mono)" },
      { value: "sans", label: "Sistem Sans-Serif" },
      { value: "serif", label: "Serif" },
    ];
    return '<select class="font-preset-native">' +
      opts.map((o) => '<option value="' + o.value + '"' + (o.value === current ? " selected" : "") + '>' + o.label + '</option>').join("") +
    '</select>';
  }

  function stylePackSwatchColor(pack) {
    if (pack.swatch) return pack.swatch;
    const d = pack.design || {};
    return (d.accentSecondary) || (d.customColors && d.customColors.accent) || currentAccentSecondary() || "#B026FF";
  }
  function buildColorPresetSectionHtml(packId) {
    const presets = getPresetsForPack(packId);
    let activeId = state.linearColorPreset;
    if (packId === "cyberpunk") activeId = state.cyberColorPreset;
    else if (packId === "apple") activeId = state.appleColorPreset || "blue";

    const btnCls = packId === "cyberpunk" ? "cyber-preset-btn" : (packId === "apple" ? "apple-preset-btn" : "linear-preset-btn");

    const presetChipsHtml = presets.map((cp) =>
      '<button type="button" class="sub-option-chip ' + btnCls + (activeId === cp.id ? " active" : "") + '" data-preset="' + escapeHtml(cp.id) + '">' +
        '<span class="sub-option-dot" style="background:linear-gradient(135deg,' + cp.accent + ',' + (cp.accent2 || cp.accent) + ')"></span>' +
        '<span>' + escapeHtml(cp.label) + '</span>' +
        (cp.builtin ? '' : '<span class="preset-chip-del" data-del-preset="' + escapeHtml(cp.id) + '" title="Sil">' + ICON.close + '</span>') +
      '</button>'
    ).join("");

    const targetsHtml = packId === "apple" ? (
      '<button type="button" class="gp-target active" data-target="accent" title="Vurgu Rengi"><span class="gp-target-dot"></span>Vurgu</button>' +
      '<button type="button" class="gp-target" data-target="bg" title="Arka Plan Rengi"><span class="gp-target-dot"></span>Arka Plan</button>'
    ) : (
      '<button type="button" class="gp-target active" data-target="accent" title="Ana Vurgu Rengi"><span class="gp-target-dot"></span>Ana</button>' +
      '<button type="button" class="gp-target" data-target="accent2" title="İkincil Vurgu Rengi"><span class="gp-target-dot"></span>İkincil</button>' +
      '<button type="button" class="gp-target" data-target="bg" title="Arka Plan Rengi"><span class="gp-target-dot"></span>Arka Plan</button>' +
      '<button type="button" class="gp-target" data-target="glow" title="Işıma / Parlama Rengi"><span class="gp-target-dot"></span>Parıltı</button>'
    );

    return (
      '<div class="set-group" data-search="' + packId + ' stil paketleri buzul phantom velvet arasaka indigo mavi özel stil">' +
        '<div class="set-section-title">Stil Paketleri</div>' +
        '<div class="set-row" data-search="stil paketleri varsayılan özel">' +
          '<div class="sub-options-row">' + presetChipsHtml + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="set-group" data-search="' + packId + ' renk özelleştirme renk seçici palet özel renk hsv hex">' +
        '<div class="set-section-title">Renk Özelleştirme</div>' +
        '<div class="set-row" data-search="renk seçici palet özel renk hsv hex">' +
          '<div class="palette-box">' +
            '<div class="gp-wrap" data-pack="' + packId + '">' +
              '<div class="gp-target-row">' +
                targetsHtml +
              '</div>' +
              '<div class="gp-body">' +
                '<div class="gp-left">' +
                  '<div class="gp-sv"><div class="gp-sv-thumb"></div></div>' +
                  '<div class="gp-hue"><div class="gp-hue-thumb"></div></div>' +
                  '<div class="gp-hex-row"><span class="gp-preview"></span><input type="text" class="gp-hex" maxlength="7" spellcheck="false" placeholder="#HEX"></div>' +
                '</div>' +
                '<div class="gp-side">' +
                  '<div class="gp-side-label"><span>Son Kullanılan</span></div>' +
                  '<div class="gp-swatches gp-recents"></div>' +
                  '<div class="gp-side-label"><span>Favoriler</span><button type="button" class="gp-fav-add" title="Seçili rengi favorilere ekle">+</button></div>' +
                  '<div class="gp-swatches gp-favs"></div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="preset-builder-box">' +
              '<div class="preset-builder-row">' +
                '<input type="text" class="preset-builder-name" data-pack="' + packId + '" maxlength="22" placeholder="Stil paketi adı...">' +
                '<button type="button" class="preset-builder-save-btn" data-pack="' + packId + '">+ Stil Paketi Kaydet</button>' +
              '</div>' +
              '<div class="preset-builder-actions">' +
                '<button type="button" class="colors-reset-to-default-btn" data-pack="' + packId + '">Varsayılan Renklere Dön</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }
