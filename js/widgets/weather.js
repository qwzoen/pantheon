"use strict";
/* js/widgets/weather.js — Minimalist Haftalık Hava Durumu Widget'ı
   Yalnızca: derece, hava durumu ikonu, UV indeksi ve yağış olasılığı (7 günlük). */

  const WEATHER_SHORT_DAYS = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  const WEATHER_FULL_DAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const WEATHER_MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const WEATHER_DROP_SVG = '<svg class="ico ww-drop-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.69l5.66 5.66a8 8 0 11-11.31 0z"/></svg>';
  const WEATHER_WIND_SVG = '<svg class="ico ww-wind-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"/></svg>';

  function getWeatherLocationForWidget(w) {
    if (w && w.weatherLoc && w.weatherLoc.lat != null && w.weatherLoc.lon != null) {
      return w.weatherLoc;
    }
    if (state && state.weatherConfig && state.weatherConfig.lat != null && state.weatherConfig.lon != null) {
      return state.weatherConfig;
    }
    return null;
  }

  function uvToneClass(uv) {
    const v = Number(uv) || 0;
    if (v >= 8) return "uv-vhigh";
    if (v >= 6) return "uv-high";
    if (v >= 3) return "uv-mod";
    return "uv-low";
  }

  function uvLevelLabel(uv) {
    const v = Number(uv) || 0;
    if (v >= 8) return "Çok Yüksek";
    if (v >= 6) return "Yüksek";
    if (v >= 3) return "Orta";
    return "Düşük";
  }

  function getWeatherDayInfo(dateStr, idx) {
    const parts = String(dateStr || "").split("-");
    if (parts.length !== 3) return { short: idx === 0 ? "Bugün" : "", full: "", dateLabel: "" };
    const y = parseInt(parts[0], 10), m = parseInt(parts[1], 10) - 1, day = parseInt(parts[2], 10);
    const d = new Date(y, m, day);
    const dow = d.getDay();
    return {
      short: WEATHER_SHORT_DAYS[dow] || "",
      full: (idx === 0 ? "Bugün · " : "") + (WEATHER_FULL_DAYS[dow] || ""),
      dateLabel: day + " " + (WEATHER_MONTHS[m] || ""),
    };
  }

  function openWeatherDayDetailPopover(dayObj, dayIdx, data, anchorEl, wrapEl) {
    if (!dayObj) return;
    if (typeof closeAnyPopover === "function") closeAnyPopover();

    const daysList = (data && Array.isArray(data.days)) ? data.days : [dayObj];
    let curIdx = Math.max(0, Math.min(daysList.length - 1, dayIdx || 0));

    const pop = document.createElement("div");
    pop.className = "popover ww-day-detail-pop";

    function markSelectedDay(idx) {
      if (!wrapEl) return;
      wrapEl.querySelectorAll(".ww-day-col.is-selected").forEach((c) => c.classList.remove("is-selected"));
      if (idx >= 0) {
        const target = wrapEl.querySelector('.ww-day-col[data-day-idx="' + idx + '"]');
        if (target) target.classList.add("is-selected");
      }
    }

    function cleanupPop() {
      markSelectedDay(-1);
      document.removeEventListener("keydown", onKey, true);
    }

    function closePop() {
      cleanupPop();
      if (typeof pop._cleanup === "function") pop._cleanup();
      pop.remove();
    }

    function onKey(e) {
      if (!pop.isConnected) { cleanupPop(); return; }
      if (e.key === "Escape") {
        e.preventDefault();
        closePop();
      } else if (e.key === "ArrowLeft") {
        const s = pop.querySelector(".ww-hr-strip");
        if (s) { e.preventDefault(); s.scrollLeft -= 120; }
      } else if (e.key === "ArrowRight") {
        const s = pop.querySelector(".ww-hr-strip");
        if (s) { e.preventDefault(); s.scrollLeft += 120; }
      }
    }

    function renderDay(idx) {
      curIdx = Math.max(0, Math.min(daysList.length - 1, idx));
      const d = daysList[curIdx];
      markSelectedDay(curIdx);
      const info = window.NHWeather ? window.NHWeather.weatherCodeToInfo(d.code, 1) : { kind: "cloud", label: "" };
      const svg = window.NHWeather ? window.NHWeather.weatherSvgIcon(info.kind) : "";
      const dayInfo = getWeatherDayInfo(d.date, curIdx);
      const dayUv = Math.round(Number(d.uvMax || 0));
      const dayRain = Math.round(Number(d.rainProb || 0));
      const hours = (data && data.hourlyByDate && Array.isArray(data.hourlyByDate[d.date]))
        ? data.hourlyByDate[d.date]
        : (Array.isArray(d.hours) ? d.hours : []);
      const nowHour = new Date().getHours();

      const hoursHtml = hours.length
        ? hours.map((h) => {
            const hNum = parseInt(String(h.time || "0").slice(0, 2), 10);
            const isNow = curIdx === 0 && hNum === nowHour;
            const isNight = h.isDay === 0;
            const hInfo = window.NHWeather ? window.NHWeather.weatherCodeToInfo(h.code, isNight ? 0 : 1) : { kind: "cloud", label: "" };
            const hSvg = window.NHWeather ? window.NHWeather.weatherSvgIcon(hInfo.kind) : "";
            const hRain = Math.round(Number(h.rainProb || 0));
            const hWind = Math.round(Number(h.wind || 0));
            return (
              '<div class="ww-hr-card' + (isNow ? " is-now" : "") + (isNight ? " is-night" : "") + '" title="' + escapeHtml((h.time || "") + (hInfo.label ? " · " + hInfo.label : "") + (hWind ? " · Rüzgar " + hWind + " km/s" : "")) + '">' +
                '<span class="ww-hr-time">' + (isNow ? "Şimdi" : escapeHtml(h.time || "")) + '</span>' +
                '<span class="ww-hr-ico">' + hSvg + '</span>' +
                '<span class="ww-hr-temp">' + h.temp + '°</span>' +
                '<span class="ww-hr-rain' + (hRain > 0 ? " has-rain" : "") + '">' + WEATHER_DROP_SVG + '<span>%' + hRain + '</span></span>' +
                (hWind > 0 ? '<span class="ww-hr-wind">' + WEATHER_WIND_SVG + '<span>' + hWind + '</span></span>' : '') +
              '</div>'
            );
          }).join("")
        : '<div class="ww-hr-empty">Saatlik tahmin verisi henüz yüklenmedi — internet bağlantısı olunca otomatik güncellenir.</div>';

      pop.innerHTML =
        '<div class="ww-dd-head">' +
          '<div class="ww-dd-title-group">' +
            '<span class="ww-dd-ico">' + svg + '</span>' +
            '<div class="ww-dd-titles">' +
              '<div class="ww-dd-day">' + escapeHtml(dayInfo.full) + (dayInfo.dateLabel ? ' <span class="ww-dd-date">' + escapeHtml(dayInfo.dateLabel) + '</span>' : '') + '</div>' +
              '<div class="ww-dd-sub">' + escapeHtml(info.label || "Hava Durumu") + ' · ' + d.tMax + '° / ' + d.tMin + '°</div>' +
            '</div>' +
          '</div>' +
          '<div class="ww-dd-right">' +
            '<span class="ww-metric-pill ww-rain-pill" title="Günlük maks. yağış">' + WEATHER_DROP_SVG + '<span>%' + dayRain + '</span></span>' +
            '<span class="ww-metric-pill ww-uv-pill ' + uvToneClass(dayUv) + '" title="Günlük maks. UV"><span class="ww-uv-dot"></span><span>UV ' + dayUv + '</span></span>' +
            (daysList.length > 1
              ? '<div class="ww-dd-nav">' +
                  '<button type="button" class="ww-dd-nav-btn ww-dd-prev"' + (curIdx <= 0 ? ' disabled' : '') + ' title="Önceki gün" aria-label="Önceki gün">‹</button>' +
                  '<button type="button" class="ww-dd-nav-btn ww-dd-next"' + (curIdx >= daysList.length - 1 ? ' disabled' : '') + ' title="Sonraki gün" aria-label="Sonraki gün">›</button>' +
                '</div>'
              : '') +
            '<button type="button" class="ww-dd-close" title="Kapat" aria-label="Kapat">' + ICON.close + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="ww-hr-strip">' + hoursHtml + '</div>';

      const closeBtn = pop.querySelector(".ww-dd-close");
      if (closeBtn) closeBtn.addEventListener("click", (e) => { e.stopPropagation(); closePop(); });
      const prevBtn = pop.querySelector(".ww-dd-prev");
      if (prevBtn) prevBtn.addEventListener("click", (e) => { e.stopPropagation(); if (curIdx > 0) renderDay(curIdx - 1); });
      const nextBtn = pop.querySelector(".ww-dd-next");
      if (nextBtn) nextBtn.addEventListener("click", (e) => { e.stopPropagation(); if (curIdx < daysList.length - 1) renderDay(curIdx + 1); });

      const strip = pop.querySelector(".ww-hr-strip");
      if (strip) {
        // Sürükle-kaydır (masaüstü fare ile tut-çek)
        let dragging = false, startX = 0, startLeft = 0;
        strip.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          dragging = true;
          startX = e.clientX;
          startLeft = strip.scrollLeft;
          strip.classList.add("is-grabbing");
        });
        strip.addEventListener("pointermove", (e) => {
          if (!dragging) return;
          strip.scrollLeft = startLeft - (e.clientX - startX);
        });
        const endDrag = () => {
          dragging = false;
          strip.classList.remove("is-grabbing");
        };
        strip.addEventListener("pointerup", endDrag);
        strip.addEventListener("pointercancel", endDrag);
        strip.addEventListener("pointerleave", endDrag);

        const targetCard = strip.querySelector(".ww-hr-card.is-now") || strip.children[8];
        if (targetCard) {
          requestAnimationFrame(() => {
            strip.scrollLeft = Math.max(0, targetCard.offsetLeft - 14);
          });
        }
      }
    }

    // Popover'ın herhangi bir yerinde fare tekerleği → yatay sağ/sol kaydırma
    pop.addEventListener("wheel", (e) => {
      const strip = pop.querySelector(".ww-hr-strip");
      if (!strip) return;
      e.preventDefault();
      e.stopPropagation();
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      strip.scrollLeft += delta;
    }, { passive: false });

    pop.addEventListener("pointerdown", (e) => e.stopPropagation());

    renderDay(curIdx);

    if (typeof positionPopoverNear === "function" && anchorEl) {
      positionPopoverNear(pop, anchorEl);
    } else {
      document.body.appendChild(pop);
    }

    // Ekran kenarlarından taşmayı kesin önle
    requestAnimationFrame(() => {
      if (!pop.isConnected) return;
      const r = pop.getBoundingClientRect();
      let left = r.left;
      let top = r.top;
      if (left + r.width > window.innerWidth - 12) left = Math.max(12, window.innerWidth - r.width - 12);
      if (left < 12) left = 12;
      if (top + r.height > window.innerHeight - 12) {
        const anchorR = anchorEl ? anchorEl.getBoundingClientRect() : null;
        top = (anchorR && anchorR.top - r.height - 8 >= 12)
          ? (anchorR.top - r.height - 8)
          : Math.max(12, window.innerHeight - r.height - 12);
      }
      pop.style.left = Math.round(left) + "px";
      pop.style.top = Math.round(top) + "px";
    });

    const origCleanup = pop._cleanup;
    pop._cleanup = () => {
      cleanupPop();
      if (typeof origCleanup === "function") origCleanup();
    };
    document.addEventListener("keydown", onKey, true);
  }

  function buildWeatherInnerHtml(w, data, showPicker) {
    const loc = getWeatherLocationForWidget(w);
    if (!loc || showPicker) {
      const curVal = loc ? (loc.resolvedName || loc.city || "") : "";
      return (
        '<div class="ww-picker">' +
          '<div class="ww-picker-title">İlçe / Şehir Seç</div>' +
          '<div class="ww-picker-row">' +
            '<input type="text" class="ww-city-inp" placeholder="Örn: Kadıköy, Çankaya" value="' + escapeHtml(curVal) + '" autocomplete="off">' +
            '<button type="button" class="ww-city-btn">Ara</button>' +
          '</div>' +
          '<div class="ww-picker-results"></div>' +
          (loc ? '<button type="button" class="ww-picker-cancel">İptal</button>' : '') +
        '</div>'
      );
    }

    if (!data || !Array.isArray(data.days) || !data.days.length) {
      return (
        '<div class="ww-loading">' +
          '<button type="button" class="ww-loc-chip" title="Konumu değiştir">' + escapeHtml(loc.resolvedName || loc.city || "Konum") + '</button>' +
          '<span class="ww-loading-txt">Hava durumu yükleniyor…</span>' +
        '</div>'
      );
    }

    const today = data.days[0];
    const curInfo = window.NHWeather ? window.NHWeather.weatherCodeToInfo(data.code, data.isDay) : { kind: "cloud", label: "" };
    const curSvg = window.NHWeather ? window.NHWeather.weatherSvgIcon(curInfo.kind) : "";
    const uvVal = Math.round(Number(today.uvMax || 0));
    const rainVal = Math.round(Number(today.rainProb || 0));

    const colsHtml = data.days.map((d, i) => {
      const info = window.NHWeather ? window.NHWeather.weatherCodeToInfo(d.code, 1) : { kind: "cloud", label: "" };
      const svg = window.NHWeather ? window.NHWeather.weatherSvgIcon(info.kind) : "";
      const dayInfo = getWeatherDayInfo(d.date, i);
      const dayUv = Math.round(Number(d.uvMax || 0));
      const dayRain = Math.round(Number(d.rainProb || 0));
      return (
        '<div class="ww-day-row ww-day-col' + (i === 0 ? " is-today" : "") + '" data-day-idx="' + i + '" role="button" tabindex="0" title="' + escapeHtml(dayInfo.full + (info.label ? " · " + info.label : "") + " — Saatlik detay için tıkla") + '">' +
          '<span class="ww-day-name">' + escapeHtml(dayInfo.short) + '</span>' +
          '<span class="ww-day-ico">' + svg + '</span>' +
          '<span class="ww-day-temps">' +
            '<span class="ww-tmax">' + d.tMax + '°</span>' +
            '<span class="ww-tmin">' + d.tMin + '°</span>' +
          '</span>' +
          '<span class="ww-day-rain' + (dayRain > 0 ? " has-rain" : "") + '" title="Yağış olasılığı">' + WEATHER_DROP_SVG + '<span>%' + dayRain + '</span></span>' +
          '<span class="ww-day-uv ' + uvToneClass(dayUv) + '" title="Maks. UV: ' + dayUv + ' (' + uvLevelLabel(dayUv) + ')"><span class="ww-uv-dot" aria-hidden="true"></span><span>' + dayUv + '</span></span>' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="ww-hero">' +
        '<div class="ww-hero-left">' +
          '<span class="ww-hero-ico">' + curSvg + '</span>' +
          '<span class="ww-hero-temp">' + data.temp + '°</span>' +
          '<button type="button" class="ww-loc-chip" title="İlçe / şehir değiştir">' + escapeHtml(loc.city || loc.resolvedName || "") + '</button>' +
        '</div>' +
        '<div class="ww-hero-metrics">' +
          '<span class="ww-metric-pill ww-uv-pill ' + uvToneClass(uvVal) + '" title="Bugün maks. UV: ' + uvVal + ' (' + uvLevelLabel(uvVal) + ')"><span class="ww-uv-dot" aria-hidden="true"></span><span>UV ' + uvVal + '</span></span>' +
          '<span class="ww-metric-pill ww-rain-pill" title="Bugün yağış olasılığı">' + WEATHER_DROP_SVG + '<span>%' + rainVal + '</span></span>' +
        '</div>' +
      '</div>' +
      '<div class="ww-week-list">' + colsHtml + '</div>'
    );
  }

  function buildWeatherHtml(w) {
    const loc = getWeatherLocationForWidget(w);
    const cached = (loc && window.NHWeather) ? window.NHWeather.readWeeklyCache(loc.lat, loc.lon) : null;
    return '<div class="weather-content">' + buildWeatherInnerHtml(w, cached, false) + '</div>';
  }

  function wireWeatherWidget(el, w) {
    const wrap = el.querySelector(".weather-content");
    if (!wrap) return;
    wrap.addEventListener("pointerdown", (e) => e.stopPropagation());

    let pickerOpen = false;
    let weatherReqSeq = 0;
    let latestData = null;

    function render(data, offlineFail) {
      if (data) latestData = data;
      if (offlineFail && !data && !pickerOpen) {
        const loc = getWeatherLocationForWidget(w);
        wrap.innerHTML =
          '<div class="ww-loading">' +
            '<span>Hava durumu alınamadı' + (loc && loc.city ? " (" + escapeHtml(loc.city) + ")" : "") + '</span>' +
            '<div style="display:flex;gap:6px;margin-top:6px;">' +
              '<button type="button" class="ww-city-btn ww-retry-btn">Tekrar Dene</button>' +
              '<button type="button" class="ww-loc-chip">Konum Değiştir</button>' +
            '</div>' +
          '</div>';
        wireInner();
        return;
      }
      wrap.innerHTML = buildWeatherInnerHtml(w, data, pickerOpen);
      wireInner();
    }

    function refresh(force) {
      const seq = ++weatherReqSeq;
      const loc = getWeatherLocationForWidget(w);
      if (!loc || !window.NHWeather) {
        render(null);
        return;
      }
      const cached = window.NHWeather.readWeeklyCache(loc.lat, loc.lon);
      if (cached && !pickerOpen) render(cached);
      window.NHWeather.fetchWeekly(loc.lat, loc.lon, !!force).then((fresh) => {
        if (seq !== weatherReqSeq || !el.isConnected || pickerOpen) return;
        if (fresh) render(fresh);
        else if (!cached) render(null, true);
      });
    }

    function wireInner() {
      wrap.querySelectorAll(".ww-day-col[data-day-idx]").forEach((col) => {
        const openDay = (e) => {
          e.stopPropagation();
          const idx = parseInt(col.dataset.dayIdx, 10);
          if (!latestData || !Array.isArray(latestData.days) || !latestData.days[idx]) return;
          openWeatherDayDetailPopover(latestData.days[idx], idx, latestData, col, wrap);
        };
        col.addEventListener("click", openDay);
        col.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDay(e); }
        });
      });

      const retryBtn = wrap.querySelector(".ww-retry-btn");
      if (retryBtn) {
        retryBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          render(null, false);
          refresh(true);
        });
      }
      const locBtn = wrap.querySelector(".ww-loc-chip");
      if (locBtn) {
        locBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          pickerOpen = true;
          render(null);
          const inp = wrap.querySelector(".ww-city-inp");
          if (inp) { inp.focus(); inp.select(); }
        });
      }

      const cancelBtn = wrap.querySelector(".ww-picker-cancel");
      if (cancelBtn) {
        cancelBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          pickerOpen = false;
          refresh(false);
        });
      }

      const searchBtn = wrap.querySelector(".ww-city-btn");
      const cityInp = wrap.querySelector(".ww-city-inp");
      const resBox = wrap.querySelector(".ww-picker-results");
      if (searchBtn && cityInp) {
        const pickLoc = async (loc) => {
          w.weatherLoc = { city: loc.city, resolvedName: loc.resolvedName, lat: loc.lat, lon: loc.lon };
          if (!state.weatherConfig || !state.weatherConfig.city) {
            state.weatherConfig = Object.assign({}, w.weatherLoc);
            if (window.NHWeather) window.NHWeather.updateLockUI(true);
          }
          pickerOpen = false;
          scheduleSave();
          refresh(true);
        };
        const doSearch = async () => {
          const q = cityInp.value.trim();
          if (!q || !window.NHWeather) return;
          searchBtn.disabled = true;
          searchBtn.textContent = "…";
          if (resBox) resBox.innerHTML = "";
          try {
            const list = await window.NHWeather.searchLocations(q);
            if (!list.length) {
              if (resBox) resBox.innerHTML = '<div class="ww-picker-empty">Bulunamadı</div>';
              return;
            }
            if (list.length === 1 || !resBox) {
              await pickLoc(list[0]);
              return;
            }
            resBox.innerHTML = list.map((item, idx) =>
              '<button type="button" class="ww-loc-opt" data-idx="' + idx + '">' +
                '<span>' + escapeHtml(item.resolvedName) + '</span>' +
              '</button>'
            ).join("");
            resBox.querySelectorAll(".ww-loc-opt").forEach((b) => {
              b.addEventListener("click", async () => {
                const chosen = list[parseInt(b.dataset.idx, 10)];
                if (chosen) await pickLoc(chosen);
              });
            });
          } catch (_) {
            if (resBox) resBox.innerHTML = '<div class="ww-picker-empty">Bağlantı hatası</div>';
          } finally {
            searchBtn.disabled = false;
            searchBtn.textContent = "Ara";
          }
        };
        searchBtn.addEventListener("click", doSearch);
        cityInp.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); doSearch(); }
          if (e.key === "Escape" && getWeatherLocationForWidget(w)) { pickerOpen = false; refresh(false); }
        });
      }
    }

    el._weatherRefresh = refresh;
    el._weatherRenderData = (mockData) => { pickerOpen = false; render(mockData); };
    wireInner();
    refresh(false);
  }

  if (window.NHWidgets) NHWidgets.register("weather", { buildHtml: buildWeatherHtml, wire: wireWeatherWidget });
