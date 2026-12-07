"use strict";
/* js/widgets/bookmarks.js — Chrome Yer İmleri Çubuğu tarzı Link / Yer İmleri widget'ı */

  const BM_GLOBE_SVG = '<svg class="ico bm-fallback-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>';
  const BM_EDIT_SVG = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';

  function normalizeBookmarkUrl(raw) {
    let u = String(raw || "").trim();
    if (!u) return "";
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    try {
      const parsed = new URL(u);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) return "";
      return parsed.href;
    } catch (_) {
      return "";
    }
  }

  function extractBookmarkHost(url) {
    try {
      return new URL(url).hostname.replace(/^www\./i, "");
    } catch (_) {
      return "";
    }
  }

  function defaultTitleFromUrl(url) {
    const host = extractBookmarkHost(url);
    if (!host) return "Link";
    const main = host.split(".")[0] || host;
    return main.charAt(0).toUpperCase() + main.slice(1);
  }

  function bookmarkFaviconUrl(url) {
    const host = extractBookmarkHost(url);
    if (!host) return "";
    return "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(host) + "&sz=64";
  }

  function buildBookmarksHtml(w) {
    const items = Array.isArray(w.bookmarks) ? w.bookmarks : [];
    const formOpen = w._bmFormOpen !== undefined ? !!w._bmFormOpen : items.length === 0;
    const chipsHtml = items.map((it) => {
      const safeUrl = /^https?:\/\//i.test(String(it.url || "")) ? it.url : "#";
      const fav = bookmarkFaviconUrl(safeUrl);
      return (
        '<div class="bm-chip" draggable="true" data-id="' + escapeHtml(it.id) + '" title="' + escapeHtml(it.url) + '">' +
          '<a class="bm-link" draggable="false" href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer">' +
            '<span class="bm-fav-wrap">' +
              (fav ? '<img class="bm-fav" draggable="false" src="' + escapeHtml(fav) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
              '<span class="bm-fav-fb"' + (fav ? ' style="display:none"' : '') + '>' + BM_GLOBE_SVG + '</span>' +
            '</span>' +
            '<span class="bm-title">' + escapeHtml(it.title || defaultTitleFromUrl(it.url)) + '</span>' +
          '</a>' +
          '<span class="bm-chip-acts">' +
            '<button type="button" class="bm-act-btn bm-edit-btn" data-id="' + escapeHtml(it.id) + '" title="Düzenle">' + BM_EDIT_SVG + '</button>' +
            '<button type="button" class="bm-act-btn bm-del-btn" data-id="' + escapeHtml(it.id) + '" title="Sil">' + ICON.close + '</button>' +
          '</span>' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="bookmarks-content">' +
        '<div class="bm-bar">' +
          chipsHtml +
          '<button type="button" class="bm-add-toggle' + (formOpen ? " active" : "") + '" title="Yeni yer imi ekle">+ Link</button>' +
        '</div>' +
        '<div class="bm-form"' + (formOpen ? "" : " hidden") + '>' +
          '<input type="text" class="bm-title-inp" placeholder="Ad (opsiyonel)" maxlength="36">' +
          '<input type="text" class="bm-url-inp" placeholder="https://ornek.com">' +
          '<button type="button" class="bm-save-btn">Ekle</button>' +
        '</div>' +
      '</div>'
    );
  }

  function wireBookmarksWidget(el, w) {
    if (!Array.isArray(w.bookmarks)) w.bookmarks = [];

    function rerender() {
      const prev = el.querySelector(".bookmarks-content");
      if (prev) prev.outerHTML = buildBookmarksHtml(w);
      wireInner();
    }

    function wireInner() {
      const wrap = el.querySelector(".bookmarks-content");
      if (!wrap) return;
      wrap.addEventListener("pointerdown", (e) => e.stopPropagation());

      // Favicon yüklenemezse temiz küre SVG'sine dön
      wrap.querySelectorAll(".bm-fav").forEach((img) => {
        img.addEventListener("error", () => {
          img.style.display = "none";
          const fb = img.parentElement && img.parentElement.querySelector(".bm-fav-fb");
          if (fb) fb.style.display = "inline-flex";
        });
      });

      const toggleBtn = wrap.querySelector(".bm-add-toggle");
      const formEl = wrap.querySelector(".bm-form");
      const titleInp = wrap.querySelector(".bm-title-inp");
      const urlInp = wrap.querySelector(".bm-url-inp");
      const saveBtn = wrap.querySelector(".bm-save-btn");

      if (toggleBtn && formEl) {
        toggleBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const curOpen = !formEl.hidden;
          w._bmFormOpen = !curOpen;
          formEl.hidden = !w._bmFormOpen;
          toggleBtn.classList.toggle("active", !!w._bmFormOpen);
          if (w._bmFormOpen && urlInp) urlInp.focus();
        });
      }

      const doAdd = () => {
        const url = normalizeBookmarkUrl(urlInp ? urlInp.value : "");
        if (!url) {
          showToast("Geçerli bir link girin (örn. github.com)");
          if (urlInp) urlInp.focus();
          return;
        }
        const title = (titleInp && titleInp.value.trim()) || defaultTitleFromUrl(url);
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        w.bookmarks.push({ id: uid("bm"), title: title, url: url });
        w._bmFormOpen = false;
        scheduleSave();
        if (window.NHSounds) window.NHSounds.play("check");
        rerender();
      };

      if (saveBtn) saveBtn.addEventListener("click", doAdd);
      if (urlInp) {
        urlInp.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); doAdd(); }
        });
      }
      if (titleInp) {
        titleInp.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); if (urlInp) urlInp.focus(); }
        });
      }

      wrap.querySelectorAll(".bm-del-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          w.bookmarks = w.bookmarks.filter((x) => x.id !== btn.dataset.id);
          scheduleSave();
          rerender();
        });
      });

      wrap.querySelectorAll(".bm-edit-btn").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const item = w.bookmarks.find((x) => x.id === btn.dataset.id);
          if (!item) return;
          const newTitle = await nhPrompt({ title: "Yer İmini Düzenle", message: "Görünen ad (boş bırakılırsa site adı kullanılır):", defaultValue: item.title, allowEmpty: true, confirmText: "İleri" });
          if (newTitle === null) return;
          const newUrlRaw = await nhPrompt({ title: "Yer İmini Düzenle", message: "Link (URL):", defaultValue: item.url, confirmText: "Kaydet" });
          if (newUrlRaw === null) return;
          const norm = normalizeBookmarkUrl(newUrlRaw);
          if (!norm) { showToast("Geçerli bir URL girin"); return; }
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          item.url = norm;
          item.title = (newTitle.trim() || defaultTitleFromUrl(norm)).slice(0, 36);
          scheduleSave();
          rerender();
        });
      });

      // Sürükle-bırak: 1) İçeride çip sıralama (sol/sağ hedef çizgisi)  2) Dışarıdan link/URL bırakıp otomatik ekleme
      let dragId = null;

      function clearDropClasses() {
        wrap.classList.remove("bm-external-drop-over");
        wrap.querySelectorAll(".bm-drop-before, .bm-drop-after").forEach((x) => x.classList.remove("bm-drop-before", "bm-drop-after"));
      }

      function extractDroppedLink(dt) {
        if (!dt) return null;
        let url = "";
        let title = "";
        const html = dt.getData && dt.getData("text/html");
        if (html) {
          try {
            const tmp = document.createElement("div");
            tmp.innerHTML = html;
            const a = tmp.querySelector("a[href]");
            if (a) {
              url = normalizeBookmarkUrl(a.getAttribute("href") || a.href || "");
              title = (a.textContent || a.getAttribute("title") || "").trim();
            }
          } catch (_) {}
        }
        if (!url && dt.getData) {
          const uriList = dt.getData("text/uri-list") || "";
          const firstUri = uriList.split(/\r?\n/).map((s) => s.trim()).find((s) => s && !s.startsWith("#"));
          if (firstUri) url = normalizeBookmarkUrl(firstUri);
        }
        if (!url && dt.getData) {
          const plain = (dt.getData("text/plain") || "").trim();
          const m = plain.match(/https?:\/\/[^\s"'<>]+/i);
          url = normalizeBookmarkUrl(m ? m[0] : plain);
        }
        if (!url) return null;
        return { url, title: (title || defaultTitleFromUrl(url)).slice(0, 36) };
      }

      wrap.querySelectorAll(".bm-chip[draggable='true']").forEach((chip) => {
        chip.addEventListener("dragstart", (e) => {
          dragId = chip.dataset.id;
          chip.classList.add("bm-dragging");
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("application/x-pantheon-bm", dragId);
            e.dataTransfer.setData("text/plain", chip.getAttribute("title") || dragId);
          }
        });
        chip.addEventListener("dragend", () => {
          dragId = null;
          chip.classList.remove("bm-dragging");
          clearDropClasses();
        });
        chip.addEventListener("dragover", (e) => {
          if (!dragId || dragId === chip.dataset.id) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
          const r = chip.getBoundingClientRect();
          const after = e.clientX > r.left + r.width / 2;
          chip.classList.toggle("bm-drop-before", !after);
          chip.classList.toggle("bm-drop-after", after);
        });
        chip.addEventListener("dragleave", () => {
          chip.classList.remove("bm-drop-before", "bm-drop-after");
        });
        chip.addEventListener("drop", (e) => {
          if (!dragId || dragId === chip.dataset.id) return;
          e.preventDefault();
          e.stopPropagation();
          const r = chip.getBoundingClientRect();
          const after = e.clientX > r.left + r.width / 2;
          const fromIdx = w.bookmarks.findIndex((x) => x.id === dragId);
          let toIdx = w.bookmarks.findIndex((x) => x.id === chip.dataset.id);
          if (fromIdx >= 0 && toIdx >= 0) {
            if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
            const [moved] = w.bookmarks.splice(fromIdx, 1);
            toIdx = w.bookmarks.findIndex((x) => x.id === chip.dataset.id);
            w.bookmarks.splice(after ? toIdx + 1 : toIdx, 0, moved);
            scheduleSave();
            if (window.NHSounds) window.NHSounds.play("drop");
            rerender();
          }
        });
      });

      // Dışarıdan (tarayıcı adres çubuğu, sekme, web sayfası) link sürükleyip bırakma
      wrap.addEventListener("dragover", (e) => {
        if (dragId) return;
        const types = e.dataTransfer && e.dataTransfer.types ? Array.from(e.dataTransfer.types) : [];
        if (types.includes("text/uri-list") || types.includes("text/html") || types.includes("text/plain")) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
          wrap.classList.add("bm-external-drop-over");
        }
      });
      wrap.addEventListener("dragleave", (e) => {
        if (!wrap.contains(e.relatedTarget)) wrap.classList.remove("bm-external-drop-over");
      });
      wrap.addEventListener("drop", (e) => {
        if (dragId) return;
        clearDropClasses();
        const dropped = extractDroppedLink(e.dataTransfer);
        if (!dropped) return;
        e.preventDefault();
        e.stopPropagation();
        if (w.bookmarks.some((x) => x.url === dropped.url)) {
          showToast("Bu link zaten yer imlerinde var.");
          return;
        }
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        w.bookmarks.push({ id: uid("bm"), title: dropped.title, url: dropped.url });
        w._bmFormOpen = false;
        scheduleSave();
        if (window.NHSounds) window.NHSounds.play("check");
        showToast("Yer imi eklendi: " + dropped.title);
        rerender();
      });
    }

    wireInner();
  }

  if (window.NHWidgets) NHWidgets.register("bookmarks", { buildHtml: buildBookmarksHtml, wire: wireBookmarksWidget });
