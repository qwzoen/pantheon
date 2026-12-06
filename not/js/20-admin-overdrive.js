"use strict";
/* 20-admin-overdrive.js — Admin Overdrive
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ===== Güvenlik Paneli (Ekran Kilidi — Overdrive arayüzü tamamen kaldırıldı) ===== */
  function refreshAllNoteLocks() {
    (state.widgets || []).forEach((w) => {
      const el = getWidgetEl(w.id);
      if (el) refreshWidgetLock(w, el);
    });
  }
  function buildSecurityPaneHtml() {
    const sl = state.screenLock || { hash: null, scope: "both" };
    const opt = (v, t) => '<option value="' + v + '"' + (sl.scope === v ? " selected" : "") + ">" + t + "</option>";
    const slHtml =
      '<div class="set-group" data-search="ekran kilidi şifre güvenlik görünmez afk">' +
        '<div class="set-section-title">Ekran Kilidi (Görünmez / AFK ekranı)</div>' +
        '<div class="set-row" data-search="ekran kilidi durum"><div class="set-row-label"><span>Durum</span></div><span class="sec-state' + (sl.hash ? " on" : "") + '">' + (sl.hash ? "Açık" : "Kapalı") + "</span></div>" +
        (sl.hash
          ? '<div class="set-row" data-search="ekran kilidi ne zaman sorulsun afk manuel"><div class="set-row-label"><span>Ne zaman sorulsun</span></div>' +
              '<select class="sl-scope">' + opt("both", "Her ikisinde") + opt("auto", "Sadece AFK ile gelen") + opt("manual", "Sadece elle gizlenen") + "</select></div>" +
            '<div class="set-row sec-form" data-search="ekran kilidi şifre değiştir"><input type="password" class="sl-cur" placeholder="Mevcut şifre" autocomplete="off"><input type="password" class="sl-new1" placeholder="Yeni şifre" autocomplete="off"><input type="password" class="sl-new2" placeholder="Yeni şifre (tekrar)" autocomplete="off"></div>' +
            '<div class="set-row set-row-action" data-search="şifre değiştir kilidi kaldır"><button type="button" class="sl-change-btn">Şifreyi Değiştir</button><button type="button" class="danger sl-remove-btn">Kilidi Kaldır</button></div>'
          : '<div class="set-row sec-form" data-search="ekran kilidi şifre belirle"><input type="password" class="sl-new1" placeholder="Şifre" autocomplete="off"><input type="password" class="sl-new2" placeholder="Şifre (tekrar)" autocomplete="off"></div>' +
            '<div class="set-row set-row-action" data-search="şifre koy kilidi aç"><button type="button" class="sl-set-btn">Şifre Koy ve Kilidi Aç</button></div>') +
        '<div class="sec-msg sl-msg"></div>' +
      "</div>";
    return '<div class="settings-cat-pane" data-cat="security"><div class="set-pane-label">Güvenlik</div>' + slHtml + "</div>";
  }
  function wireSecurityPane(pop, anchorEl) {
    const q = (s) => pop.querySelector(s);
    const say = (sel, text, ok) => {
      const el = q(sel);
      if (!el) return;
      el.textContent = text;
      el.classList.remove("ok", "err");
      el.classList.add(ok ? "ok" : "err");
    };
    const reopen = () => reopenGlobalSettings(anchorEl, "security");
    const pair = (a, b, msgSel) => {
      const v1 = q(a) ? q(a).value : "", v2 = q(b) ? q(b).value : "";
      if (!v1) { say(msgSel, "Şifre boş olamaz.", false); return null; }
      if (v1 !== v2) { say(msgSel, "Şifreler eşleşmiyor.", false); return null; }
      return v1;
    };
    const slCurOk = () => verifyPasswordOrMaster(q(".sl-cur") ? q(".sl-cur").value : "", state.screenLock.hash);

    const setBtn = q(".sl-set-btn");
    if (setBtn) {
      const doSet = () => {
        const v = pair(".sl-new1", ".sl-new2", ".sl-msg");
        if (v == null) return;
        state.screenLock.hash = hashPassword(v);
        scheduleSave();
        showToast("Ekran kilidi etkinleştirildi.");
        reopen();
      };
      setBtn.addEventListener("click", doSet);
      const sl2 = q(".sl-new2");
      if (sl2) sl2.addEventListener("keydown", (e) => { if (e.key === "Enter") doSet(); });
    }
    const chBtn = q(".sl-change-btn");
    if (chBtn) {
      const doChange = () => {
        if (!slCurOk()) { say(".sl-msg", "Mevcut şifre yanlış.", false); return; }
        const v = pair(".sl-new1", ".sl-new2", ".sl-msg");
        if (v == null) return;
        state.screenLock.hash = hashPassword(v);
        scheduleSave();
        showToast("Ekran kilidi şifresi değiştirildi.");
        reopen();
      };
      chBtn.addEventListener("click", doChange);
      const sl2 = q(".sl-new2");
      if (sl2) sl2.addEventListener("keydown", (e) => { if (e.key === "Enter") doChange(); });
    }
    const rmBtn = q(".sl-remove-btn");
    if (rmBtn) rmBtn.addEventListener("click", async () => {
      if (!slCurOk()) { say(".sl-msg", "Mevcut şifre yanlış.", false); return; }
      const ok = await nhConfirm({
        title: "Ekran Kilidini Kaldır",
        message: "Ekran kilidi şifresi kaldırılsın mı?",
        confirmText: "Kaldır",
        danger: true,
      });
      if (!ok) return;
      state.screenLock.hash = null;
      scheduleSave();
      showToast("Ekran kilidi kaldırıldı.");
      reopen();
    });
    const scopeSel = q(".sl-scope");
    if (scopeSel) scopeSel.addEventListener("change", () => { state.screenLock.scope = scopeSel.value; scheduleSave(); });
  }

  // kontrol paneli görünmez modda saklı olduğu için (göz butonuna artık basılamıyor),
  // manuel gizlemeden çıkış da herhangi bir tuş/tıklama ile çalışsın
  function wireDisconnectExit() {
    document.addEventListener("click", (e) => {
      if (e.target && e.target.closest && e.target.closest("#disc-quicknote, #disc-chat-box, #screen-lock-box, #lock-spotify-player, #alarm-active-banner")) return;
      if (document.body.classList.contains("invisible-mode")) requestExitInvisible();
    }, { passive: true });
    document.addEventListener("keydown", (e) => {
      if (!document.body.classList.contains("invisible-mode")) return;
      const box = document.getElementById("screen-lock-box");
      if (e.key === "Escape" && box && !box.hidden) {
        e.preventDefault();
        if (typeof slbMessage === "function") slbMessage("");
        if (typeof hideScreenLockBox === "function") hideScreenLockBox();
        return;
      }
      if (e.target && e.target.closest && e.target.closest("#disc-quicknote, #disc-chat-box, #screen-lock-box, #lock-spotify-player, #alarm-active-banner")) return;
      if (typeof screenLockApplies === "function" && screenLockApplies(typeof autoHiddenByIdle !== "undefined" ? autoHiddenByIdle : false)) {
        e.preventDefault();
      }
      requestExitInvisible();
    });
  }

  // Tüm widgetlarda imleci izleyen ışık parlaması (spotlight)
  (function () {
    let raf = 0, lastEv = null;
    document.addEventListener("pointermove", (e) => {
      lastEv = e;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const t = lastEv && lastEv.target;
        const w = t && t.closest ? t.closest(".widget") : null;
        if (!w) return;
        const r = w.getBoundingClientRect();
        w.style.setProperty("--mx", (lastEv.clientX - r.left) + "px");
        w.style.setProperty("--my", (lastEv.clientY - r.top) + "px");
      });
    }, { passive: true });
  })();

  function wireControlPanel() {
    const addBtn = document.getElementById("cp-add");
    const drawBtn = document.getElementById("cp-draw");
    const detectiveBtn = document.getElementById("cp-detective");
    const settingsBtn = document.getElementById("cp-settings");
    const invisibleBtn = document.getElementById("cp-invisible");

    addBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (document.querySelector(".add-widget-popover")) {
        closeAnyPopover();
        return;
      }
      openAddMenu(addBtn);
    });
    drawBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nextDraw = !state.drawingMode;
      if (nextDraw && typeof setDetectiveMode === "function") setDetectiveMode(false);
      setDrawingMode(nextDraw);
      drawBtn.classList.toggle("active", state.drawingMode);
      scheduleSave();
    });
    if (detectiveBtn) {
      detectiveBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (typeof setDetectiveMode === "function") {
          setDetectiveMode(!detectiveMode);
        }
      });
    }
    settingsBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (document.querySelector(".global-settings-panel")) {
        closeAnyPopover();
        return;
      }
      openGlobalSettings(settingsBtn);
    });
    invisibleBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (document.body.classList.contains("invisible-mode")) requestExitInvisible();
      else enterInvisibleMode(false);
    });
  }
