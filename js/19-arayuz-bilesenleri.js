"use strict";
/* 19-arayuz-bilesenleri.js — Site içi pencereler (confirm/prompt), özel liste
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ===== Site içi pencere (tarayıcı confirm'i yerine) ===== */
  function nhConfirm(opts) {
    return new Promise((resolve) => {
      const o = Object.assign({ title: "Emin misin?", message: "", confirmText: "Tamam", cancelText: "Vazgeç", danger: false }, opts || {});
      const back = document.createElement("div");
      back.className = "nh-modal-backdrop";
      back.innerHTML = '<div class="nh-modal" role="dialog" aria-modal="true"><h3></h3><p></p><div class="nh-modal-actions"><button type="button" class="nh-btn nh-cancel"></button><button type="button" class="nh-btn nh-ok"></button></div></div>';
      back.querySelector("h3").textContent = o.title;
      back.querySelector("p").textContent = o.message;
      const cancelBtn = back.querySelector(".nh-cancel"), okBtn = back.querySelector(".nh-ok");
      cancelBtn.textContent = o.cancelText;
      okBtn.textContent = o.confirmText;
      if (o.danger) okBtn.classList.add("danger"); else okBtn.classList.add("primary");
      // tıklamalar arkadaki açık paneli (ayarlar vb.) kapatmasın
      ["pointerdown", "mousedown", "click", "keyup"].forEach((evt) => back.addEventListener(evt, (e) => e.stopPropagation()));
      const onKey = (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(false); }
        else if (e.key === "Tab") {
          e.preventDefault();
          (document.activeElement === okBtn ? cancelBtn : okBtn).focus();
        } else e.stopPropagation();
      };
      const done = (v) => { document.removeEventListener("keydown", onKey, true); back.remove(); resolve(v); };
      back.addEventListener("click", (e) => { if (e.target === back) done(false); });
      cancelBtn.addEventListener("click", () => done(false));
      okBtn.addEventListener("click", () => done(true));
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(back);
      (o.danger ? cancelBtn : okBtn).focus();
    });
  }

  /* ===== Site içi prompt penceresi ===== */
  function nhPrompt(opts) {
    return new Promise((resolve) => {
      const o = Object.assign({
        title: "Bilgi Girişi",
        message: "",
        placeholder: "",
        defaultValue: "",
        confirmText: "Tamam",
        cancelText: "Vazgeç",
        password: false
      }, opts || {});
      const back = document.createElement("div");
      back.className = "nh-modal-backdrop";
      back.innerHTML =
        '<div class="nh-modal" role="dialog" aria-modal="true">' +
          '<h3></h3>' +
          '<p></p>' +
          '<input class="nh-modal-input">' +
          '<div class="nh-modal-actions">' +
            '<button type="button" class="nh-btn nh-cancel"></button>' +
            '<button type="button" class="nh-btn nh-ok primary"></button>' +
          '</div>' +
        '</div>';
      back.querySelector("h3").textContent = o.title;
      const p = back.querySelector("p");
      if (o.message) p.textContent = o.message; else p.remove();
      const input = back.querySelector(".nh-modal-input");
      input.type = o.password ? "password" : "text";
      if (o.placeholder) input.placeholder = o.placeholder;
      if (o.defaultValue) input.value = o.defaultValue;
      const cancelBtn = back.querySelector(".nh-cancel"), okBtn = back.querySelector(".nh-ok");
      cancelBtn.textContent = o.cancelText;
      okBtn.textContent = o.confirmText;

      // tıklamalar arkadaki açık paneli (ayarlar vb.) kapatmasın
      ["pointerdown", "mousedown", "click", "keyup"].forEach((evt) => back.addEventListener(evt, (e) => e.stopPropagation()));

      const done = (val) => {
        document.removeEventListener("keydown", onKey, true);
        back.remove();
        resolve(val);
      };

      const submit = () => {
        const val = o.password ? input.value : input.value.trim();
        if (o.allowEmpty) done(val);
        else done(val || null);
      };

      const onKey = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          done(null);
        } else if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          if (document.activeElement === cancelBtn) done(null);
          else submit();
        } else if (e.key === "Tab") {
          e.preventDefault();
          const focusables = [input, cancelBtn, okBtn];
          let idx = focusables.indexOf(document.activeElement);
          if (e.shiftKey) idx = (idx - 1 + focusables.length) % focusables.length;
          else idx = (idx + 1) % focusables.length;
          focusables[idx].focus();
        } else {
          e.stopPropagation();
        }
      };

      back.addEventListener("click", (e) => {
        if (e.target === back) done(null);
      });
      cancelBtn.addEventListener("click", () => done(null));
      okBtn.addEventListener("click", submit);
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(back);
      input.focus();
      if (input.value) input.select();
    });
  }

  /* ===== Özel liste (native <select> yerine) ===== */
  function enhanceSelect(sel) {
    if (!sel || sel.dataset.nh === "1") return;
    sel.dataset.nh = "1";
    const wrap = document.createElement("div");
    wrap.className = "nh-select";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nh-select-btn";
    btn.innerHTML = '<span class="nh-select-cur"></span><span class="nh-select-arrow">▾</span>';
    sel.classList.add("nh-native");
    sel.tabIndex = -1;
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(btn);
    wrap.appendChild(sel);
    const cur = btn.querySelector(".nh-select-cur");
    const sync = () => { const o = sel.options[sel.selectedIndex]; cur.textContent = o ? o.textContent : ""; };
    sync();
    sel.addEventListener("change", sync);
    let menu = null, hl = -1;
    const outside = (e) => { if (menu && !menu.contains(e.target) && !btn.contains(e.target)) close(); };
    const onScroll = (e) => { if (menu && (e.target === menu || menu.contains(e.target))) return; close(); };
    function close() {
      if (!menu) return;
      menu.remove(); menu = null; hl = -1;
      wrap.classList.remove("open");
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", onScroll, true);
    }
    const syncDisabled = () => {
      btn.disabled = !!sel.disabled;
      wrap.classList.toggle("is-disabled", !!sel.disabled);
      if (sel.disabled) close();
    };
    syncDisabled();
    new MutationObserver(syncDisabled).observe(sel, { attributes: true, attributeFilter: ["disabled"] });
    function choose(i) {
      if (i < 0 || i >= sel.options.length || sel.options[i].disabled || sel.disabled) return;
      if (sel.selectedIndex !== i) { sel.selectedIndex = i; sel.dispatchEvent(new Event("change", { bubbles: true })); }
      sync(); close(); btn.focus();
    }
    function setHl(i) {
      if (!menu) return;
      hl = i;
      menu.querySelectorAll(".nh-opt").forEach((el, k) => el.classList.toggle("hl", k === i));
      const el = menu.children[i]; if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
    }
    function open() {
      if (menu || sel.disabled) return;
      menu = document.createElement("div");
      menu.className = "nh-select-menu";
      menu._cleanup = close;
      Array.from(sel.options).forEach((o, i) => {
        const d = document.createElement("div");
        d.className = "nh-opt" + (i === sel.selectedIndex ? " active" : "") + (o.disabled ? " disabled" : "");
        d.textContent = o.textContent;
        d.addEventListener("click", (e) => { e.stopPropagation(); choose(i); });
        menu.appendChild(d);
      });
      ["pointerdown", "mousedown", "click"].forEach((evt) => menu.addEventListener(evt, (e) => e.stopPropagation()));
      document.body.appendChild(menu);
      const r = btn.getBoundingClientRect();
      menu.style.minWidth = r.width + "px";
      menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + "px";
      const below = r.bottom + 4, h = menu.offsetHeight;
      menu.style.top = (below + h > window.innerHeight - 8 ? Math.max(8, r.top - 4 - h) : below) + "px";
      wrap.classList.add("open");
      setHl(sel.selectedIndex);
      document.addEventListener("pointerdown", outside, true);
      window.addEventListener("resize", close);
      document.addEventListener("scroll", onScroll, true);
    }
    btn.addEventListener("click", (e) => { e.stopPropagation(); menu ? close() : open(); });
    btn.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); e.stopPropagation();
        if (!menu) { open(); return; }
        const n = sel.options.length;
        if (!n) return;
        const dir = e.key === "ArrowDown" ? 1 : -1;
        let i = hl < 0 ? (dir > 0 ? -1 : 0) : hl;
        let steps = 0;
        do {
          i = (i + dir + n) % n;
          steps++;
        } while (sel.options[i].disabled && steps < n);
        if (!sel.options[i].disabled) setHl(i);
      } else if ((e.key === "Enter" || e.key === " ") && menu) {
        e.preventDefault(); e.stopPropagation(); choose(hl);
      } else if (e.key === "Escape" && menu) {
        e.preventDefault(); e.stopPropagation(); close();
      }
    });
  }
  function enhanceSelectsIn(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches("select") && root.closest(".popover, .global-settings-panel")) enhanceSelect(root);
    root.querySelectorAll(".popover select, .global-settings-panel select").forEach(enhanceSelect);
  }
  function startSelectEnhancer() {
    new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach(enhanceSelectsIn))).observe(document.body, { childList: true, subtree: true });
    enhanceSelectsIn(document.body);
  }

  /* ================= Global Ctrl+K Hızlı Arama & Komut Paleti ================= */
  let cmdPaletteOverlay = null;

  function closeCommandPalette() {
    if (cmdPaletteOverlay) {
      cmdPaletteOverlay.remove();
      cmdPaletteOverlay = null;
    }
  }

  function extractWidgetSearchText(w) {
    if (!w) return "";
    if (Array.isArray(w.blocks)) {
      const parts = [];
      const walk = (arr) => {
        (arr || []).forEach((b) => {
          if (!b) return;
          if (b.html) parts.push(String(b.html).replace(/<[^>]+>/g, " "));
          if (Array.isArray(b.rows)) b.rows.forEach((r) => parts.push((r || []).join(" ")));
          if (Array.isArray(b.children)) walk(b.children);
          if (Array.isArray(b.columns)) b.columns.forEach(walk);
        });
      };
      walk(w.blocks);
      return parts.join(" ").replace(/\s+/g, " ").trim();
    }
    if (w.content) return String(w.content).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return "";
  }

  function buildCommandPaletteItems(query) {
    const q = (query || "").trim().toLocaleLowerCase("tr-TR");
    const items = [];
    const wsNameMap = { home: "ana_ekran" };
    (state && state.workspaces || []).forEach((ws) => {
      if (ws && ws.id) wsNameMap[ws.id] = ws.name || ws.id;
    });

    // 1. Sayfalar / Çalışma Alanları
    const pageOrder = typeof getOrderedPageTabs === "function" ? getOrderedPageTabs() : ["home", "calendar"];
    pageOrder.forEach((pid) => {
      const label = pid === "home" ? "~/ana_ekran" : pid === "calendar" ? "~/takvim" : ("~/" + (wsNameMap[pid] || pid));
      if (!q || label.toLocaleLowerCase("tr-TR").includes(q)) {
        items.push({
          group: "Sayfalar",
          icon: pid === "calendar" ? "📅" : "🗂",
          title: label,
          sub: pid === "calendar" ? "Tam sayfa takvim" : "Çalışma alanı",
          run: () => { if (typeof switchPage === "function") switchPage(pid); },
        });
      }
    });

    // 2. Notlar & Widget'lar
    ((state && state.widgets) || []).forEach((w) => {
      if (!w) return;
      const title = (w.title || "Başlıksız").trim();
      const isLocked = typeof isNoteLocked === "function" && isNoteLocked(w);
      const body = isLocked ? "" : extractWidgetSearchText(w);
      const wsTag = "~/" + (wsNameMap[w.workspaceId || "home"] || "ana_ekran");
      const hay = (title + " " + body + " " + wsTag).toLocaleLowerCase("tr-TR");
      if (q && !hay.includes(q)) return;
      if (!q && w.hidden) return;
      let snippet = isLocked ? "Şifreli not" : body.slice(0, 72);
      if (!isLocked && q && body) {
        const idx = body.toLocaleLowerCase("tr-TR").indexOf(q);
        if (idx >= 0) {
          const start = Math.max(0, idx - 22);
          snippet = (start > 0 ? "…" : "") + body.slice(start, start + 76);
        }
      }
      items.push({
        group: "Notlar & Widget'lar",
        icon: isLocked ? "🔒" : (w.type === "text" ? "📝" : w.type === "sticky" ? "📌" : w.type === "calendar" ? "📅" : w.type === "habit" ? "✅" : w.type === "money" ? "💰" : "▣"),
        title: title + (w.hidden ? " (Gizli)" : ""),
        sub: wsTag + (snippet ? " · " + snippet : ""),
        run: () => {
          if (typeof bringNoteToFront === "function") {
            bringNoteToFront(w.id);
          } else {
            const targetWs = w.workspaceId || "home";
            if (typeof switchPage === "function" && (typeof currentActivePage === "undefined" || currentActivePage !== targetWs)) {
              switchPage(targetWs);
            }
            const el = typeof getWidgetEl === "function" ? getWidgetEl(w.id) : null;
            if (el && typeof bringToFront === "function") bringToFront(w);
          }
        },
      });
    });

    // 3. Takvim Kayıtları (tüm aylar)
    const calW = typeof getPrimaryCalendarWidget === "function" ? getPrimaryCalendarWidget() : null;
    if (calW && q) {
      const monthNames = (typeof MONTH_NAMES !== "undefined" && MONTH_NAMES) || ["Oca","Şub","Mar","Nis","May","Haz","Tem","Ağu","Eyl","Eki","Kas","Ara"];
      const seenKeys = new Set([
        ...Object.keys(calW.calNoteItems || {}),
        ...Object.keys(calW.calNotes || {}),
        ...Object.keys(calW.calExtras || {}),
      ]);
      seenKeys.forEach((k) => {
        const parts = k.split("-");
        if (parts.length !== 3) return;
        const y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);
        const dateLabel = d + " " + (monthNames[m] || (m + 1)) + " " + y;
        const dayItems = typeof getCalDayItems === "function" ? getCalDayItems(calW, k) : [];
        const extra = String((calW.calExtras && calW.calExtras[k]) || "").trim();
        const matches = dayItems.filter((it) => String(it.text || "").toLocaleLowerCase("tr-TR").includes(q));
        const extraHit = extra && extra.toLocaleLowerCase("tr-TR").includes(q);
        if (!matches.length && !extraHit && !dateLabel.toLocaleLowerCase("tr-TR").includes(q)) return;
        const preview = matches.length ? matches.map((x) => x.text).join(" · ") : (extra || "Takvim günü");
        items.push({
          group: "Takvim Kayıtları",
          icon: "📆",
          title: dateLabel,
          sub: preview.slice(0, 76),
          run: () => {
            calW.calYear = y;
            calW.calMonth = m;
            if (typeof switchPage === "function") switchPage("calendar");
            requestAnimationFrame(() => {
              const cell = document.querySelector('.cfp-cell[data-key="' + k + '"]');
              if (cell && typeof openDayDetailPopover === "function") {
                openDayDetailPopover(calW, k, cell);
              }
            });
          },
        });
      });
    }

    // 4. Hızlı Komutlar
    const quickCmds = [
      {
        title: "Yeni Not Ekle",
        sub: "Aktif sayfada yeni not widget'ı oluştur",
        icon: "＋",
        keys: "yeni not ekle create new note",
        run: () => {
          if (typeof currentActivePage !== "undefined" && currentActivePage === "calendar" && typeof switchPage === "function") {
            switchPage((state && state.activeWorkspaceId) || "home");
          }
          if (typeof openAddMenu === "function") {
            const addBtn = document.getElementById("cp-add");
            openAddMenu(addBtn || null);
          }
        },
      },
      {
        title: "Ayarları Aç",
        sub: "Tema, görünüm ve yedekleme ayarları",
        icon: "⚙",
        keys: "ayarlar settings tema stil",
        run: () => {
          if (typeof openGlobalSettings === "function") openGlobalSettings(document.getElementById("cp-settings"));
        },
      },
      {
        title: "Çizim Modunu Aç / Kapat",
        sub: "Kalem ve şekil araçlarını aç/kapat",
        icon: "✏",
        keys: "cizim çizim kalem draw pen",
        run: () => {
          const btn = document.getElementById("cp-draw");
          if (btn) btn.click();
        },
      },
    ];
    quickCmds.forEach((cmd) => {
      const hay = (cmd.title + " " + cmd.sub + " " + cmd.keys).toLocaleLowerCase("tr-TR");
      if (!q || hay.includes(q)) {
        items.push({ group: "Hızlı Komutlar", icon: cmd.icon, title: cmd.title, sub: cmd.sub, run: cmd.run });
      }
    });

    return items.slice(0, 18);
  }

  function openCommandPalette() {
    if (document.body.classList.contains("invisible-mode")) return;
    if (cmdPaletteOverlay && document.body.contains(cmdPaletteOverlay)) {
      closeCommandPalette();
      return;
    }
    if (typeof closeAnyPopover === "function") closeAnyPopover();

    const overlay = document.createElement("div");
    overlay.className = "nh-cmd-palette-backdrop";
    overlay.innerHTML =
      '<div class="nh-cmd-palette" role="dialog" aria-modal="true" aria-label="Hızlı Arama">' +
        '<div class="nh-cp-input-row">' +
          '<span class="nh-cp-search-ico">⌘</span>' +
          '<input type="text" class="nh-cp-input" placeholder="Notlarda, takvimde veya komutlarda ara..." autocomplete="off" spellcheck="false">' +
          '<kbd class="nh-cp-kbd">ESC</kbd>' +
        '</div>' +
        '<div class="nh-cp-list"></div>' +
      '</div>';

    document.body.appendChild(overlay);
    cmdPaletteOverlay = overlay;

    const input = overlay.querySelector(".nh-cp-input");
    const listEl = overlay.querySelector(".nh-cp-list");
    let items = [];
    let selectedIdx = 0;

    function executeSelected() {
      const chosen = items[selectedIdx];
      closeCommandPalette();
      if (chosen && typeof chosen.run === "function") chosen.run();
    }

    function renderList() {
      items = buildCommandPaletteItems(input.value);
      if (selectedIdx >= items.length) selectedIdx = Math.max(0, items.length - 1);
      listEl.innerHTML = "";
      if (!items.length) {
        listEl.innerHTML = '<div class="nh-cp-empty">Eşleşen not, takvim kaydı veya komut bulunamadı.</div>';
        return;
      }
      let lastGroup = "";
      items.forEach((it, idx) => {
        if (it.group !== lastGroup) {
          lastGroup = it.group;
          const hdr = document.createElement("div");
          hdr.className = "nh-cp-group";
          hdr.textContent = it.group;
          listEl.appendChild(hdr);
        }
        const row = document.createElement("button");
        row.type = "button";
        row.className = "nh-cp-item" + (idx === selectedIdx ? " active" : "");
        row.innerHTML =
          '<span class="nh-cp-ico">' + it.icon + '</span>' +
          '<span class="nh-cp-meta">' +
            '<span class="nh-cp-title">' + escapeHtml(it.title) + '</span>' +
            (it.sub ? '<span class="nh-cp-sub">' + escapeHtml(it.sub) + '</span>' : '') +
          '</span>';
        row.addEventListener("mouseenter", () => {
          selectedIdx = idx;
          listEl.querySelectorAll(".nh-cp-item").forEach((el, i) => el.classList.toggle("active", i === selectedIdx));
        });
        row.addEventListener("click", (e) => {
          e.stopPropagation();
          selectedIdx = idx;
          executeSelected();
        });
        listEl.appendChild(row);
      });
    }

    input.addEventListener("input", () => {
      selectedIdx = 0;
      renderList();
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (items.length) {
          selectedIdx = (selectedIdx + 1) % items.length;
          renderList();
          const act = listEl.querySelector(".nh-cp-item.active");
          if (act) act.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (items.length) {
          selectedIdx = (selectedIdx - 1 + items.length) % items.length;
          renderList();
          const act = listEl.querySelector(".nh-cp-item.active");
          if (act) act.scrollIntoView({ block: "nearest" });
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        executeSelected();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeCommandPalette();
      }
    });

    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeCommandPalette();
      }
    });

    overlay.addEventListener("mousedown", (e) => {
      if (e.target === overlay) closeCommandPalette();
    });

    renderList();
    requestAnimationFrame(() => input.focus());
  }

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
      e.preventDefault();
      e.stopPropagation();
      openCommandPalette();
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (typeof flushPendingSave === "function") {
        try { flushPendingSave(); } catch (_) {}
      }
      if (typeof persistState === "function") {
        try { persistState(); } catch (_) {}
      } else if (typeof scheduleSave === "function") {
        scheduleSave();
      }
      if (window.NHSync && typeof window.NHSync.schedulePush === "function") window.NHSync.schedulePush();
      if (window.NHOSWidgets && typeof window.NHOSWidgets.schedulePush === "function") window.NHOSWidgets.schedulePush();
      if (window.NHNative && typeof window.NHNative.scheduleNotificationSync === "function") window.NHNative.scheduleNotificationSync();
      if (typeof showToast === "function") showToast("Kaydedildi ✓");
    }
  });

  window.NHPulseCheckbox = function (cb) {
    if (!cb || cb.tagName !== "INPUT" || cb.type !== "checkbox" || !cb.checked) return;
    clearTimeout(cb._nhChkAnimTimer);
    cb.classList.remove("just-checked");
    void cb.offsetWidth;
    cb.classList.add("just-checked");
    cb._nhChkAnimTimer = setTimeout(() => {
      cb.classList.remove("just-checked");
      cb._nhChkAnimTimer = null;
    }, 320);
  };

  document.addEventListener("change", (e) => {
    const cb = e.target;
    if (cb && cb.tagName === "INPUT" && cb.type === "checkbox" && cb.checked) {
      window.NHPulseCheckbox(cb);
    }
  });
