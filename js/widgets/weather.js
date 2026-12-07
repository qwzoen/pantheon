"use strict";
/* js/widgets/weather.js — Minimalist Haftalık Hava Durumu Widget'ı
   Yalnızca: derece, hava durumu ikonu, UV indeksi ve yağış olasılığı (7 günlük). */

  const WEATHER_SHORT_DAYS = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  const WEATHER_FULL_DAYS = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const WEATHER_DROP_SVG = '<svg class="ico ww-drop-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.69l5.66 5.66a8 8 0 11-11.31 0z"/></svg>';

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
    if (parts.length !== 3) return { short: idx === 0 ? "Bugün" : "", full: "" };
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const dow = d.getDay();
    return {
      short: WEATHER_SHORT_DAYS[dow] || "",
      full: (idx === 0 ? "Bugün · " : "") + (WEATHER_FULL_DAYS[dow] || ""),
    };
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
        '<div class="ww-day-row ww-day-col' + (i === 0 ? " is-today" : "") + '" title="' + escapeHtml(dayInfo.full + (info.label ? " · " + info.label : "")) + '">' +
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

    function render(data, offlineFail) {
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
