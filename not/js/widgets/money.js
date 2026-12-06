"use strict";
/* js/widgets/money.js — Para & bütçe takip widget'ı */

  /* ================= Para widget'ı ================= */
  function getMonthKey(d) { return d.getFullYear() + "-" + d.getMonth(); }

  function checkMoneyRollover(w) {
    const nowKey = getMonthKey(new Date());
    if (!w.moneyCurrentMonthKey) { w.moneyCurrentMonthKey = nowKey; return; }
    if (w.moneyCurrentMonthKey === nowKey) return;
    const entries = w.moneyEntries || [];
    const budget = safeMoneyVal(w.moneyBudget);
    const totalIn = budget + entries.filter((e) => e.sign === "+").reduce((s, e) => s + safeMoneyVal(e.amount), 0);
    const totalOut = entries.filter((e) => e.sign === "-").reduce((s, e) => s + safeMoneyVal(e.amount), 0);
    if (!w.moneyArchive) w.moneyArchive = {};
    w.moneyArchive[w.moneyCurrentMonthKey] = {
      budget: budget,
      entries: entries,
      net: Math.round((totalIn - totalOut) * 100) / 100,
    };
    w.moneyEntries = entries.filter((e) => e.recurring).map((e) => Object.assign({}, e, { id: uid("m") }));
    w.moneyBudget = 0;
    w.moneyCurrentMonthKey = nowKey;
    scheduleSave();
  }

  function shadeColor(baseHex, amt) {
    const num = parseInt(baseHex.replace("#", ""), 16);
    let r = (num >> 16) + amt, g = ((num >> 8) & 0xff) + amt, b = (num & 0xff) + amt;
    r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function safeMoneyVal(v) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(1e12, n);
  }

  function computeMoneyNet(w) {
    const entries = w.moneyEntries || [];
    const budget = safeMoneyVal(w.moneyBudget);
    const totalIn = budget + entries.filter((e) => e.sign === "+").reduce((s, e) => s + safeMoneyVal(e.amount), 0);
    const totalOut = entries.filter((e) => e.sign === "-").reduce((s, e) => s + safeMoneyVal(e.amount), 0);
    return totalIn - totalOut;
  }

  function buildMoneyHtml(w, animateSlices) {
    checkMoneyRollover(w);
    const entries = w.moneyEntries || [];
    const budgetVal = safeMoneyVal(w.moneyBudget);
    if (w.moneyBudget !== budgetVal) w.moneyBudget = budgetVal;
    const totalIn = budgetVal + entries.filter((e) => e.sign === "+").reduce((s, e) => s + safeMoneyVal(e.amount), 0);
    const totalOut = entries.filter((e) => e.sign === "-").reduce((s, e) => s + safeMoneyVal(e.amount), 0);
    const grand = totalIn + totalOut;
    const R = 52, C = 2 * Math.PI * R;
    let arcs = "";
    let cumulative = 0;
    const sliceCls = animateSlices ? "arc-slice slice-anim" : "arc-slice";
    if (grand > 0 && Number.isFinite(grand)) {
      if (budgetVal > 0) {
        const len = (budgetVal / grand) * C;
        arcs += '<circle class="' + sliceCls + '" cx="65" cy="65" r="' + R + '" stroke="' + (w.moneyColorPlus || "#4ADE80") + '" fill="none" stroke-dasharray="' + len + " " + (C - len) + '" stroke-dashoffset="' + (-cumulative) + '" data-tip="Bütçe: ' + budgetVal + '"></circle>';
        cumulative += len;
      }
      entries.forEach((e, i) => {
        const amt = safeMoneyVal(e.amount);
        const len = (amt / grand) * C;
        const base = e.sign === "+" ? (w.moneyColorPlus || "#4ADE80") : (w.moneyColorMinus || "#F87171");
        const shade = shadeColor(base, ((i % 5) - 2) * 16);
        arcs += '<circle class="' + sliceCls + '" cx="65" cy="65" r="' + R + '" stroke="' + shade + '" fill="none" stroke-dasharray="' + len + " " + (C - len) + '" stroke-dashoffset="' + (-cumulative) + '" data-tip="' + escapeHtml(e.label) + ": " + (e.sign === "+" ? "+" : "-") + amt + '"></circle>';
        cumulative += len;
      });
    } else {
      arcs = '<circle cx="65" cy="65" r="' + R + '" stroke="var(--border-widget)" stroke-width="17" fill="none" />';
    }
    const net = totalIn - totalOut;
    const plusColor = w.moneyColorPlus || "#4ADE80";
    const minusColor = w.moneyColorMinus || "#F87171";
    const curSign = w._moneySign === "-" ? "-" : "+";
    const netStr = String(Number.isInteger(net) ? net : Math.round(net * 100) / 100);
    const netFontSize = netStr.length >= 8 ? "12px" : netStr.length >= 6 ? "14.5px" : "";

    const listHtml = entries.map((e) => {
      const amt = safeMoneyVal(e.amount);
      return '<div class="money-item" data-id="' + e.id + '" title="' + escapeHtml(e.label) + ": " + (e.sign === "+" ? "+" : "-") + amt + ' (Düzenlemek için tıkla)">' +
        '<span class="money-item-amt ' + (e.sign === "+" ? "amt-plus" : "amt-minus") + '" style="color:' + (e.sign === "+" ? plusColor : minusColor) + '">' + (e.sign === "+" ? "+" : "-") + amt + "</span>" +
        '<span class="money-item-label">' + escapeHtml(e.label) + "</span>" +
        (e.recurring ? '<span class="money-recur-icon" title="Sürekli">' + ICON.repeat + '</span>' : "") +
        '<button class="money-del" data-id="' + e.id + '" title="Sil">' + ICON.close + '</button>' +
      "</div>";
    }).join("");

    const archiveKeys = Object.keys(w.moneyArchive || {}).sort((a, b) => {
      const pa = a.split("-"), pb = b.split("-");
      const va = (parseInt(pa[0], 10) || 0) * 100 + (parseInt(pa[1], 10) || 0);
      const vb = (parseInt(pb[0], 10) || 0) * 100 + (parseInt(pb[1], 10) || 0);
      return vb - va;
    });
    const archiveListHtml = archiveKeys.map((k) => {
      const rec = w.moneyArchive[k];
      const parts = k.split("-");
      const label = MONTH_NAMES[parseInt(parts[1], 10)] + " " + parts[0];
      const roundedNet = Number.isInteger(rec.net) ? rec.net : Math.round((rec.net || 0) * 100) / 100;
      return (
        '<div class="money-archive-month" data-key="' + k + '">' +
          '<span class="money-archive-month-txt">' + label + ": " + (roundedNet >= 0 ? "+" : "") + roundedNet + '</span>' +
          '<button type="button" class="money-archive-del" data-key="' + k + '" title="Arşivi sil">' + ICON.close + '</button>' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="money-content">' +
        '<div class="money-header"><button class="money-archive-btn" title="Geçmiş">' + ICON.history + '</button></div>' +
        '<div class="money-budget-row">Bütçe <input type="number" min="0" step="any" class="money-budget-input" value="' + budgetVal + '"></div>' +
        '<svg viewBox="0 0 130 130" class="money-svg"><g class="' + (animateSlices ? "chart-anim-group" : "") + '" transform="rotate(-90 65 65)">' + arcs + "</g>" +
          '<text x="65" y="63" text-anchor="middle" class="money-total-num"' + (netFontSize ? ' style="font-size:' + netFontSize + '"' : "") + '>' + netStr + "</text>" +
          '<text x="65" y="78" text-anchor="middle" class="money-total-label">Bakiye</text>' +
        "</svg>" +
        '<div class="money-list">' + (listHtml || '<div class="tp-empty">Henüz kalem yok</div>') + "</div>" +
        '<div class="money-add-row">' +
          '<button class="money-sign-btn' + (curSign === "+" ? " active-plus" : "") + '" data-sign="+" style="' + (curSign === "+" ? "border-color:" + plusColor + ";color:" + plusColor : "") + '">+</button>' +
          '<button class="money-sign-btn' + (curSign === "-" ? " active-minus" : "") + '" data-sign="-" style="' + (curSign === "-" ? "border-color:" + minusColor + ";color:" + minusColor : "") + '">−</button>' +
          '<input type="text" class="money-label-input" placeholder="Ne için?">' +
          '<input type="number" min="0" step="any" class="money-amount-input" placeholder="Tutar">' +
        "</div>" +
        '<label class="money-recur-row"><input type="checkbox" class="money-recur-check"> Sürekli (her ay tekrarla)</label>' +
        '<button class="money-add-btn">Ekle</button>' +
        '<div class="money-archive-panel">' +
          '<button class="money-archive-close">' + ICON.close + '</button>' +
          '<div class="money-archive-list">' + (archiveListHtml || '<div class="tp-empty">Henüz geçmiş yok</div>') + "</div>" +
          '<div class="money-archive-detail-view"></div>' +
        "</div>" +
      "</div>"
    );
  }

  function wireMoneyWidget(el, w) {
    if (w._lastAnimNet === undefined) {
      w._lastAnimNet = computeMoneyNet(w);
    }
    function wireInner() {
      const wrap = el.querySelector(".money-content");
      wrap.addEventListener("pointerdown", (e) => e.stopPropagation());
      let currentSign = w._moneySign === "-" ? "-" : "+";
      const plusColor = w.moneyColorPlus || "#4ADE80";
      const minusColor = w.moneyColorMinus || "#F87171";
      const signPlus = wrap.querySelector('.money-sign-btn[data-sign="+"]');
      const signMinus = wrap.querySelector('.money-sign-btn[data-sign="-"]');
      signPlus.addEventListener("click", () => {
        currentSign = "+"; w._moneySign = "+";
        signPlus.classList.add("active-plus"); signMinus.classList.remove("active-minus");
        signPlus.style.borderColor = plusColor; signPlus.style.color = plusColor;
        signMinus.style.borderColor = ""; signMinus.style.color = "";
      });
      signMinus.addEventListener("click", () => {
        currentSign = "-"; w._moneySign = "-";
        signMinus.classList.add("active-minus"); signPlus.classList.remove("active-plus");
        signMinus.style.borderColor = minusColor; signMinus.style.color = minusColor;
        signPlus.style.borderColor = ""; signPlus.style.color = "";
      });
      wrap.querySelectorAll(".arc-slice").forEach((circle) => {
        circle.addEventListener("mousemove", (e) => showTooltip(circle.dataset.tip, e.clientX, e.clientY));
        circle.addEventListener("mouseleave", hideTooltip);
      });
      wrap.querySelector(".money-budget-input").addEventListener("change", (e) => {
        const prevNet = computeMoneyNet(w);
        const val = safeMoneyVal(parseFloat(e.target.value));
        e.target.value = String(val);
        pushUndoSnapshot();
        w.moneyBudget = val;
        scheduleSave();
        rerender(true, prevNet);
      });
      wrap.querySelectorAll(".money-del").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const prevNet = computeMoneyNet(w);
          pushUndoSnapshot();
          w.moneyEntries = (w.moneyEntries || []).filter((it) => it.id !== btn.dataset.id);
          scheduleSave();
          rerender(true, prevNet);
        });
      });
      wrap.querySelectorAll(".money-item").forEach((row) => {
        const startInlineEdit = (ev) => {
          ev.stopPropagation();
          if (row.classList.contains("is-editing")) return;
          const entry = (w.moneyEntries || []).find((it) => it.id === row.dataset.id);
          if (!entry) return;
          row.classList.add("is-editing");
          let editSign = entry.sign === "-" ? "-" : "+";
          row.innerHTML =
            '<button type="button" class="money-edit-sign" style="border:1px solid var(--border-widget);background:transparent;color:' + (editSign === "+" ? plusColor : minusColor) + ';border-radius:4px;width:20px;height:20px;cursor:pointer;font-weight:700;padding:0;">' + (editSign === "+" ? "+" : "−") + '</button>' +
            '<input type="text" class="money-edit-label" value="' + escapeHtml(entry.label) + '" style="flex:1;min-width:0;font-size:11px;padding:2px 5px;height:22px;">' +
            '<input type="number" min="0" step="any" class="money-edit-amt" value="' + entry.amount + '" style="width:54px;font-size:11px;padding:2px 4px;height:22px;">' +
            '<button type="button" class="money-edit-save" title="Kaydet" style="border:none;background:var(--accent);color:var(--accent-ink,#fff);border-radius:4px;padding:2px 6px;font-size:11px;cursor:pointer;">✓</button>';
          const sBtn = row.querySelector(".money-edit-sign");
          const lInp = row.querySelector(".money-edit-label");
          const aInp = row.querySelector(".money-edit-amt");
          const okBtn = row.querySelector(".money-edit-save");
          sBtn.addEventListener("click", (e2) => {
            e2.stopPropagation();
            editSign = editSign === "+" ? "-" : "+";
            sBtn.textContent = editSign === "+" ? "+" : "−";
            sBtn.style.color = editSign === "+" ? plusColor : minusColor;
          });
          const commit = () => {
            const nl = lInp.value.trim();
            const na = parseFloat(aInp.value);
            if (!nl || !Number.isFinite(na) || na <= 0 || na > 1e12) { showToast("Geçerli bir tutar girin"); rerender(false); return; }
            const prevNet = computeMoneyNet(w);
            pushUndoSnapshot();
            entry.sign = editSign;
            entry.label = nl;
            entry.amount = na;
            scheduleSave();
            rerender(true, prevNet);
          };
          okBtn.addEventListener("click", (e2) => { e2.stopPropagation(); commit(); });
          [lInp, aInp].forEach((inp) => {
            inp.addEventListener("keydown", (e2) => {
              if (e2.key === "Enter") { e2.preventDefault(); commit(); }
              else if (e2.key === "Escape") { e2.preventDefault(); e2.stopPropagation(); rerender(false); }
            });
          });
          lInp.focus();
          lInp.select();
        };
        const lblEl = row.querySelector(".money-item-label");
        const amtEl = row.querySelector(".money-item-amt");
        if (lblEl) lblEl.addEventListener("click", startInlineEdit);
        if (amtEl) amtEl.addEventListener("click", startInlineEdit);
      });
      const moneyAddBtn = wrap.querySelector(".money-add-btn");
      const moneyLabelInput = wrap.querySelector(".money-label-input");
      const moneyAmountInput = wrap.querySelector(".money-amount-input");
      moneyAddBtn.addEventListener("click", () => {
        const recurCheck = wrap.querySelector(".money-recur-check");
        const label = moneyLabelInput.value.trim();
        const amount = parseFloat(moneyAmountInput.value);
        if (!label || !Number.isFinite(amount) || amount <= 0 || amount > 1e12) {
          if (label || moneyAmountInput.value) showToast("Geçerli bir etiket ve tutar girin");
          return;
        }
        const prevNet = computeMoneyNet(w);
        pushUndoSnapshot();
        if (!w.moneyEntries) w.moneyEntries = [];
        const newEntry = { id: uid("m"), label: label, amount: amount, sign: currentSign, recurring: recurCheck.checked };
        w.moneyEntries.push(newEntry);
        scheduleSave();
        rerender(true, prevNet);
        const rowEl = el.querySelector('.money-item[data-id="' + newEntry.id + '"]');
        if (rowEl) rowEl.classList.add("money-item-enter");
        const nextLbl = el.querySelector(".money-label-input");
        if (nextLbl) nextLbl.focus();
      });
      if (moneyLabelInput) {
        moneyLabelInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (moneyAmountInput && !moneyAmountInput.value) moneyAmountInput.focus();
            else moneyAddBtn.click();
          }
        });
      }
      if (moneyAmountInput) {
        moneyAmountInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            moneyAddBtn.click();
          }
        });
      }
      const archiveBtn = wrap.querySelector(".money-archive-btn");
      const archivePanel = wrap.querySelector(".money-archive-panel");
      archiveBtn.addEventListener("click", () => archivePanel.classList.toggle("open"));
      wrap.querySelector(".money-archive-close").addEventListener("click", () => archivePanel.classList.remove("open"));
      wrap.querySelectorAll(".money-archive-del").forEach((delBtn) => {
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const k = delBtn.dataset.key;
          if (!w.moneyArchive || !w.moneyArchive[k]) return;
          pushUndoSnapshot();
          delete w.moneyArchive[k];
          scheduleSave();
          rerender(false);
          const p = el.querySelector(".money-archive-panel");
          if (p) p.classList.add("open");
        });
      });
      wrap.querySelectorAll(".money-archive-month").forEach((item) => {
        item.addEventListener("click", () => {
          wrap.querySelectorAll(".money-archive-month.active").forEach((m) => m.classList.remove("active"));
          item.classList.add("active");
          const rec = w.moneyArchive && w.moneyArchive[item.dataset.key];
          const detailEl = wrap.querySelector(".money-archive-detail-view");
          if (!rec || !detailEl) return;
          const rows = [];
          if (rec.budget && rec.budget > 0) {
            rows.push('<div class="money-archive-detail money-archive-budget">Bütçe: +' + (Math.round(rec.budget * 100) / 100) + '</div>');
          }
          (rec.entries || []).forEach((e) => {
            rows.push('<div class="money-archive-detail">' + (e.sign === "+" ? "+" : "-") + e.amount + " — " + escapeHtml(e.label) + "</div>");
          });
          detailEl.innerHTML = rows.join("") || '<div class="money-archive-detail">Kayıt yok</div>';
        });
      });
    }
    function rerender(animate, fromNet) {
      const prevList = el.querySelector(".money-list");
      const prevScroll = prevList ? prevList.scrollTop : 0;
      el.querySelector(".money-content").outerHTML = buildMoneyHtml(w, !!animate);
      wireInner();
      const nextList = el.querySelector(".money-list");
      if (nextList && prevScroll > 0) nextList.scrollTop = prevScroll;
      const newNet = computeMoneyNet(w);
      if (animate) {
        const numEl = el.querySelector(".money-total-num");
        const startVal = fromNet !== undefined ? fromNet : (w._lastAnimNet || 0);
        animateNumberTicker(numEl, startVal, newNet, 520, (v) => {
          return Number.isInteger(newNet) ? String(Math.round(v)) : v.toFixed(2);
        });
      }
      w._lastAnimNet = newNet;
    }
    el._moneyRerender = rerender;
    wireInner();
  }


if (window.NHWidgets) NHWidgets.register("money", { buildHtml: buildMoneyHtml, wire: wireMoneyWidget });
