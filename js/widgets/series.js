"use strict";
/* js/widgets/series.js — Minimalist Dizi Sezon & Bölüm Takip Widget'ı
   Yalnızca dizi adı, sezon (S) ve bölüm (B) takibi; durum/yorum/puan yok. */

  function buildSeriesHtml(w) {
    const list = Array.isArray(w.seriesItems) ? w.seriesItems : [];
    const rowsHtml = list.length
      ? list.map((it) => {
          const sNum = Math.max(1, parseInt(it.season, 10) || 1);
          const eNum = Math.max(1, parseInt(it.episode, 10) || 1);
          return (
            '<div class="sr-row" data-id="' + escapeHtml(it.id) + '">' +
              '<span class="sr-name" title="Adı düzenlemek için tıkla">' + escapeHtml(it.title || "Dizi") + '</span>' +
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
              '<button type="button" class="sr-del" data-id="' + escapeHtml(it.id) + '" title="Sil">' + ICON.close + '</button>' +
            '</div>'
          );
        }).join("")
      : '<div class="sr-empty">Henüz dizi eklenmedi</div>';

    return (
      '<div class="series-content">' +
        '<div class="sr-list">' + rowsHtml + '</div>' +
        '<div class="sr-add-row">' +
          '<input type="text" class="sr-add-inp" placeholder="Dizi adı..." maxlength="48">' +
          '<button type="button" class="sr-add-btn">Ekle</button>' +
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

    function wireInner() {
      const wrap = el.querySelector(".series-content");
      if (!wrap) return;
      wrap.addEventListener("pointerdown", (e) => e.stopPropagation());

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

      wrap.querySelectorAll(".sr-name").forEach((nameEl) => {
        nameEl.addEventListener("click", async () => {
          const row = nameEl.closest(".sr-row");
          const item = row ? w.seriesItems.find((x) => x.id === row.dataset.id) : null;
          if (!item) return;
          const out = await nhPrompt({ title: "Dizi Adını Düzenle", message: "Dizi adı:", defaultValue: item.title, confirmText: "Kaydet" });
          if (out === null || !out.trim()) return;
          item.title = out.trim();
          scheduleSave();
          rerender();
        });
      });

      wrap.querySelectorAll(".sr-del").forEach((b) => {
        b.addEventListener("click", () => {
          if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
          w.seriesItems = w.seriesItems.filter((x) => x.id !== b.dataset.id);
          scheduleSave();
          rerender();
        });
      });

      const addInp = wrap.querySelector(".sr-add-inp");
      const addBtn = wrap.querySelector(".sr-add-btn");
      const doAdd = () => {
        const title = addInp ? addInp.value.trim() : "";
        if (!title) return;
        if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
        w.seriesItems.push({ id: uid("sr"), title: title, season: 1, episode: 1 });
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
    }

    wireInner();
  }

  if (window.NHWidgets) NHWidgets.register("series", { buildHtml: buildSeriesHtml, wire: wireSeriesWidget });
