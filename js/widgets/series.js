"use strict";
/* js/widgets/series.js — Minimalist Dizi Sezon & Bölüm Takip Widget'ı + İzleme Yer İmi (URL & Favicon) */

  function srNormalizeUrl(raw) {
    if (typeof normalizeBookmarkUrl === "function") return normalizeBookmarkUrl(raw);
    let u = String(raw || "").trim();
    if (!u) return "";
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    try {
      const p = new URL(u);
      if (p.protocol !== "http:" && p.protocol !== "https:") return "";
      if (!p.hostname || (!p.hostname.includes(".") && p.hostname !== "localhost")) return "";
      return p.href;
    } catch (_) { return ""; }
  }

  function srDefaultTitle(url) {
    if (typeof defaultTitleFromUrl === "function") return defaultTitleFromUrl(url);
    try {
      const h = new URL(url).hostname.replace(/^www\./i, "").split(".")[0] || "Dizi";
      return h.charAt(0).toUpperCase() + h.slice(1);
    } catch (_) { return "Dizi"; }
  }

  function srFaviconUrl(url) {
    if (typeof bookmarkFaviconUrl === "function") return bookmarkFaviconUrl(url);
    try {
      const h = new URL(url).hostname.replace(/^www\./i, "");
      return h ? "https://www.google.com/s2/favicons?domain=" + encodeURIComponent(h) + "&sz=64" : "";
    } catch (_) { return ""; }
  }

  function srExtractDroppedLink(dt) {
    if (!dt) return null;
    let url = "";
    let title = "";
    if (dt.getData) {
      const uriList = dt.getData("text/uri-list") || "";
      if (uriList) {
        const line = uriList.split(/\r?\n/).find((l) => l.trim() && !l.trim().startsWith("#"));
        if (line) url = srNormalizeUrl(line);
      }
      const html = dt.getData("text/html") || "";
      if (html) {
        const hrefM = html.match(/href=["']([^"']+)["']/i);
        if (!url && hrefM) url = srNormalizeUrl(hrefM[1]);
        const txtM = html.match(/<a[^>]*>([\s\S]*?)<\/a>/i);
        if (txtM) title = txtM[1].replace(/<[^>]+>/g, "").trim();
      }
      if (!url) {
        const plain = (dt.getData("text/plain") || "").trim();
        const m = plain.match(/https?:\/\/[^\s"'<>]+/i);
        url = srNormalizeUrl(m ? m[0] : plain);
      }
    }
    if (!url) return null;
    return { url, title: (title || srDefaultTitle(url)).slice(0, 48) };
  }

  const SR_EDIT_SVG = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
  const SR_LINK_SVG = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  const SR_GLOBE_SVG = '<svg class="ico sr-fallback-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>';

  function buildSeriesHtml(w) {
    const list = Array.isArray(w.seriesItems) ? w.seriesItems : [];
    const urlOpen = !!(w && w._srUrlInputOpen);
    const rowsHtml = list.length
      ? list.map((it) => {
          const sNum = Math.max(1, parseInt(it.season, 10) || 1);
          const eNum = Math.max(1, parseInt(it.episode, 10) || 1);
          const safeUrl = /^https?:\/\//i.test(String(it.url || "")) ? it.url : "";
          const fav = safeUrl ? srFaviconUrl(safeUrl) : "";
          const nameHtml = safeUrl
            ? '<a class="sr-name sr-name-link" href="' + escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer" title="İzlemek için tıkla: ' + escapeHtml(safeUrl) + '">' +
                '<span class="sr-fav-wrap">' +
                  (fav ? '<img class="sr-fav" src="' + escapeHtml(fav) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') +
                  '<span class="sr-fav-fb"' + (fav ? ' style="display:none"' : '') + '>' + SR_GLOBE_SVG + '</span>' +
                '</span>' +
                '<span class="sr-name-txt">' + escapeHtml(it.title || srDefaultTitle(safeUrl)) + '</span>' +
              '</a>'
            : '<span class="sr-name" title="Adı veya izleme linkini düzenlemek için tıkla"><span class="sr-name-txt">' + escapeHtml(it.title || "Dizi") + '</span></span>';
          return (
            '<div class="sr-row' + (safeUrl ? ' has-link' : '') + '" data-id="' + escapeHtml(it.id) + '">' +
              nameHtml +
              '<div class="sr-steppers">' +
                '<div class="sr-stepper sr-season-step" title="Sezon">' +
                  '<button type="button" class="sr-btn sr-s-dec" data-id="' + escapeHtml(it.id) + '" aria-label="Sezon azalt">−</button>' +
                  '<span class="sr-val sr-s-val" data-id="' + escapeHtml(it.id) + '">S' + sNum + '</span>' +
                  '<button type="button" class="sr-btn sr-s-inc" data-id="' + escapeHtml(it.id) + '" aria-label="Sezon artır">+</button>' +
                '</div>' +
                '<div class="sr-stepper sr-ep-step" title="Bölüm">' +
                  '<button type="button" class="sr-btn sr-e-dec" data-id="' + escapeHtml(it.id) + '" aria-label="Bölüm azalt">−</button>' +
                  '<span class="sr-val sr-e-val" data-id="' + escapeHtml(it.id) + '">B' + eNum + '</span>' +
                  '<button type="button" class="sr-btn sr-e-inc" data-id="' + escapeHtml(it.id) + '" aria-label="Bölüm artır">+</button>' +
                '</div>' +
              '</div>' +
              '<span class="sr-row-acts">' +
                '<button type="button" class="sr-act-btn sr-edit" data-id="' + escapeHtml(it.id) + '" title="Adı ve linki düzenle">' + SR_EDIT_SVG + '</button>' +
                '<button type="button" class="sr-act-btn sr-del" data-id="' + escapeHtml(it.id) + '" title="Sil">' + ICON.close + '</button>' +
              '</span>' +
            '</div>'
          );
        }).join("")
      : '<div class="sr-empty">Henüz dizi eklenmedi — ad yaz veya link sürükle</div>';

    return (
      '<div class="series-content">' +
        '<div class="sr-list">' + rowsHtml + '</div>' +
        '<div class="sr-add-wrap">' +
          '<div class="sr-add-row">' +
            '<input type="text" class="sr-add-inp" placeholder="Dizi adı veya link..." maxlength="120">' +
            '<button type="button" class="sr-link-toggle' + (urlOpen ? ' active' : '') + '" title="İzleme linki ekle">' + SR_LINK_SVG + '</button>' +
            '<button type="button" class="sr-add-btn">Ekle</button>' +
          '</div>' +
          '<div class="sr-add-url-row"' + (urlOpen ? '' : ' hidden') + '>' +
            '<input type="text" class="sr-add-url-inp" placeholder="https://... (izleme linki, opsiyonel)">' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function wireSeriesWidget(el, w) {
    if (!Array.isArray(w.seriesItems)) w.seriesItems = [];

    function rerender() {
      const prevList = el.querySelector(".sr-list");
      const prevScroll = prevList ? prevList.scrollTop : 0;
      const prev = el.querySelector(".series-content");
      if (prev) prev.outerHTML = buildSeriesHtml(w);
      wireInner();
      const nextList = el.querySelector(".sr-list");
      if (nextList && prevScroll > 0) nextList.scrollTop = prevScroll;
    }

    function openSeriesEditPopover(item, anchorEl) {
      if (typeof closeAnyPopover === "function") closeAnyPopover();
      const pop = document.createElement("div");
      pop.className = "popover sr-edit-popover";
      pop.innerHTML =
        '<div class="sr-ep-title">Diziyi Düzenle</div>' +
        '<input type="text" class="sr-ep-name" placeholder="Dizi adı" maxlength="48" value="' + escapeHtml(item.title || "") + '">' +
        '<input type="text" class="sr-ep-url" placeholder="https://... (opsiyonel izleme linki)" value="' + escapeHtml(item.url || "") + '">' +
        '<div class="sr-ep-btns">' +
          '<button type="button" class="sr-ep-cancel">İptal</button>' +
          '<button type="button" class="sr-ep-save">Kaydet</button>' +
        '</div>';
      if (typeof positionPopoverNear === "function" && anchorEl) {
        positionPopoverNear(pop, anchorEl);
      } else {
        document.body.appendChild(pop);
      }
      pop.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      const nameInp = pop.querySelector(".sr-ep-name");
      const urlInp = pop.querySelector(".sr-ep-url");
      const saveBtn = pop.querySelector(".sr-ep-save");
      const cancelBtn = pop.querySelector(".sr-ep-cancel");
      const doSave = () => {
        const rawUrl = urlInp ? urlInp.value.trim() : "";
        let normUrl = "";
        if (rawUrl) {
          normUrl = srNormalizeUrl(rawUrl);
          if (!normUrl) {
            showToast("Geçerli bir link girin (örn. netflix.com/...)");
            if (urlInp) urlInp.focus();
            return;
          }
        }
        const nextTitle = (nameInp ? nameInp.value.trim() : "") || (normUrl ? srDefaultTitle(normUrl) : item.title);
        if (!nextTitle) return;
        item.title = nextTitle;
        item.url = normUrl;
        scheduleSave();
        pop.remove();
        rerender();
      };
      if (saveBtn) saveBtn.addEventListener("click", doSave);
      if (cancelBtn) cancelBtn.addEventListener("click", () => pop.remove());
      [nameInp, urlInp].forEach((inp) => {
        if (!inp) return;
        inp.addEventListener("keydown", (ev) => {
          ev.stopPropagation();
          if (ev.key === "Enter") { ev.preventDefault(); doSave(); }
          else if (ev.key === "Escape") { ev.preventDefault(); pop.remove(); }
        });
      });
      if (nameInp) { nameInp.focus(); nameInp.select(); }
    }

    function wireInner() {
      const wrap = el.querySelector(".series-content");
      if (!wrap) return;
      wrap.addEventListener("pointerdown", (e) => e.stopPropagation());

      wrap.querySelectorAll(".sr-fav").forEach((img) => {
        img.addEventListener("error", () => {
          img.style.display = "none";
          const fb = img.parentElement && img.parentElement.querySelector(".sr-fav-fb");
          if (fb) fb.style.display = "inline-flex";
        });
      });

      const adjust = (id, field, delta, btnEl) => {
        const item = w.seriesItems.find((x) => x.id === id);
        if (!item) return;
        const cur = Math.max(1, parseInt(item[field], 10) || 1);
        const next = Math.max(1, Math.min(9999, cur + delta));
        if (next === cur) return;
        item[field] = next;
        scheduleSave();
        if (window.NHSounds) window.NHSounds.play("check");
        const rowEl = btnEl ? btnEl.closest(".sr-row") : null;
        const valSel = field === "season" ? ".sr-s-val" : ".sr-e-val";
        const valEl = rowEl ? rowEl.querySelector(valSel) : null;
        if (valEl) {
          valEl.textContent = (field === "season" ? "S" : "B") + next;
        } else {
          rerender();
        }
      };

      wrap.querySelectorAll(".sr-s-dec").forEach((b) => b.addEventListener("click", () => adjust(b.dataset.id, "season", -1, b)));
      wrap.querySelectorAll(".sr-s-inc").forEach((b) => b.addEventListener("click", () => adjust(b.dataset.id, "season", 1, b)));
      wrap.querySelectorAll(".sr-e-dec").forEach((b) => b.addEventListener("click", () => adjust(b.dataset.id, "episode", -1, b)));
      wrap.querySelectorAll(".sr-e-inc").forEach((b) => b.addEventListener("click", () => adjust(b.dataset.id, "episode", 1, b)));

      wrap.querySelectorAll(".sr-s-val, .sr-e-val").forEach((valEl) => {
        valEl.addEventListener("click", async () => {
          const item = w.seriesItems.find((x) => x.id === valEl.dataset.id);
          if (!item) return;
          const isSeason = valEl.classList.contains("sr-s-val");
          const out = await nhPrompt({
            title: isSeason ? "Sezon Numarası" : "Bölüm Numarası",
            message: (item.title || "Dizi") + " — " + (isSeason ? "Sezon:" : "Bölüm:"),
            defaultValue: String(isSeason ? (item.season || 1) : (item.episode || 1)),
            confirmText: "Kaydet",
          });
          if (out === null) return;
          const n = parseInt(out, 10);
          if (!Number.isFinite(n) || n < 1) { showToast("Geçerli bir sayı girin (en az 1)"); return; }
          item[isSeason ? "season" : "episode"] = Math.min(9999, n);
          scheduleSave();
          rerender();
        });
      });

      // Linki olmayan dizi adına tıklayınca düzenle/link ekle popover'ı aç
      wrap.querySelectorAll("span.sr-name").forEach((nameEl) => {
        nameEl.addEventListener("click", () => {
          const row = nameEl.closest(".sr-row");
          const item = row ? w.seriesItems.find((x) => x.id === row.dataset.id) : null;
          if (!item) return;
          openSeriesEditPopover(item, nameEl);
        });
      });

      // Düzenle (kalem) butonu: ad + link düzenleme
      wrap.querySelectorAll(".sr-edit").forEach((b) => {
        b.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const item = w.seriesItems.find((x) => x.id === b.dataset.id);
          if (!item) return;
          openSeriesEditPopover(item, b);
        });
      });

      wrap.querySelectorAll(".sr-del").forEach((b) => {
        b.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          w.seriesItems = w.seriesItems.filter((x) => x.id !== b.dataset.id);
          scheduleSave();
          rerender();
        });
      });

      // Satıra direkt link sürükleyip bırakma (mevcut diziye link bağlar)
      wrap.querySelectorAll(".sr-row").forEach((rowEl) => {
        rowEl.addEventListener("dragover", (e) => {
          const types = e.dataTransfer && e.dataTransfer.types ? Array.from(e.dataTransfer.types) : [];
          if (types.includes("text/uri-list") || types.includes("text/html") || types.includes("text/plain")) {
            e.preventDefault();
            e.stopPropagation();
            if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
            rowEl.classList.add("sr-row-drop-over");
          }
        });
        rowEl.addEventListener("dragleave", () => rowEl.classList.remove("sr-row-drop-over"));
        rowEl.addEventListener("drop", (e) => {
          rowEl.classList.remove("sr-row-drop-over");
          wrap.classList.remove("sr-drop-over");
          const dropped = srExtractDroppedLink(e.dataTransfer);
          if (!dropped) return;
          const item = w.seriesItems.find((x) => x.id === rowEl.dataset.id);
          if (!item) return;
          e.preventDefault();
          e.stopPropagation();
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          item.url = dropped.url;
          scheduleSave();
          if (window.NHSounds) window.NHSounds.play("check");
          showToast(item.title + " için link eklendi.");
          rerender();
        });
      });

      // Widget boş alanına link sürükleyip bırakma (yeni dizi + link ekler)
      wrap.addEventListener("dragover", (e) => {
        const types = e.dataTransfer && e.dataTransfer.types ? Array.from(e.dataTransfer.types) : [];
        if (types.includes("text/uri-list") || types.includes("text/html") || types.includes("text/plain")) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
          wrap.classList.add("sr-drop-over");
        }
      });
      wrap.addEventListener("dragleave", (e) => {
        if (!wrap.contains(e.relatedTarget)) wrap.classList.remove("sr-drop-over");
      });
      wrap.addEventListener("drop", (e) => {
        wrap.classList.remove("sr-drop-over");
        const dropped = srExtractDroppedLink(e.dataTransfer);
        if (!dropped) return;
        e.preventDefault();
        e.stopPropagation();
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        w.seriesItems.push({ id: uid("sr"), title: dropped.title, season: 1, episode: 1, url: dropped.url });
        scheduleSave();
        if (window.NHSounds) window.NHSounds.play("check");
        showToast("Dizi linkiyle eklendi: " + dropped.title);
        rerender();
      });

      const addInp = wrap.querySelector(".sr-add-inp");
      const urlInp = wrap.querySelector(".sr-add-url-inp");
      const urlRow = wrap.querySelector(".sr-add-url-row");
      const linkToggle = wrap.querySelector(".sr-link-toggle");
      const addBtn = wrap.querySelector(".sr-add-btn");

      if (linkToggle && urlRow) {
        linkToggle.addEventListener("click", (e) => {
          e.stopPropagation();
          w._srUrlInputOpen = !w._srUrlInputOpen;
          urlRow.hidden = !w._srUrlInputOpen;
          linkToggle.classList.toggle("active", !!w._srUrlInputOpen);
          if (w._srUrlInputOpen && urlInp) urlInp.focus();
        });
      }

      const doAdd = () => {
        const rawMain = addInp ? addInp.value.trim() : "";
        const rawUrl = urlInp ? urlInp.value.trim() : "";
        if (!rawMain && !rawUrl) return;
        let title = rawMain;
        let url = "";
        if (rawUrl) {
          url = srNormalizeUrl(rawUrl);
          if (!url) { showToast("Geçerli bir link girin"); if (urlInp) urlInp.focus(); return; }
          if (!title) title = srDefaultTitle(url);
        } else if (/^https?:\/\//i.test(rawMain) || (/^[^\s]+\.[a-z]{2,}(\/.*)?$/i.test(rawMain) && !rawMain.includes(" "))) {
          const maybe = srNormalizeUrl(rawMain);
          if (maybe) {
            url = maybe;
            title = srDefaultTitle(maybe);
          }
        }
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        w.seriesItems.push({ id: uid("sr"), title: title.slice(0, 48), season: 1, episode: 1, url: url });
        w._srUrlInputOpen = false;
        scheduleSave();
        if (window.NHSounds) window.NHSounds.play("check");
        rerender();
        const nextInp = el.querySelector(".sr-add-inp");
        if (nextInp) nextInp.focus();
      };
      if (addBtn) addBtn.addEventListener("click", doAdd);
      if (addInp) {
        addInp.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); doAdd(); }
        });
      }
      if (urlInp) {
        urlInp.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); doAdd(); }
        });
      }
    }

    wireInner();
  }

  if (window.NHWidgets) NHWidgets.register("series", { buildHtml: buildSeriesHtml, wire: wireSeriesWidget });
