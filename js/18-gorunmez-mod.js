"use strict";
/* 18-gorunmez-mod.js — Kontrol paneli, görünmez mod, ekran kilidi
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Kontrol paneli ================= */
  /* ================= Görünmez mod (manuel + AFK otomatik) ================= */
  let autoHiddenByIdle = false;
  let idleTimer = null;
  let discBootInterval = null;
  let appleClockStopTimer = null;

  function getIdleHideMs() {
    if (state && state.afkEnabled === false) return 0;
    const mins = (state && state.idleHideMinutes != null) ? Number(state.idleHideMinutes) : 2;
    if (!mins || mins <= 0 || isNaN(mins)) return 0;
    return mins * 60 * 1000;
  }

  const DISC_HUD_POOL = [
    "conn::socket 0x4F2A9C closed",
    "handshake: FAILED (code 0x28)",
    "last_ack: 00:00:00.000",
    "retry: 7/7 exhausted",
    "uplink: terminated",
    "signal: NULL",
    "node_id: 0xA3F9-221B",
    "session: expired",
    "buffer: flushed (0 bytes)",
    "checksum: mismatch",
    "packet_loss: 100%",
    "route: unreachable",
    "fallback: none",
    "auth_token: revoked",
    "heartbeat: lost",
    "tcp 10.0.4.17:443 -> ETIMEDOUT",
    "proc[2291]: SIGTERM received",
    "kernel: soft lockup detected",
    "dns resolve: failed (ETIMEDOUT)",
    "x509: certificate expired",
    "segfault @ 0x00000000",
    "exit code: 137 (OOMKilled)",
    "queue depth: 0/0",
    "cache: MISS (ttl 0)",
    "replica lag: 9999s",
    "disk i/o error: /dev/sda1",
    "load avg: 0.00 0.00 0.00",
    "uptime: --:--:--",
    "thread pool: 0 active",
    "firewall: DROP ALL",
    "ws://relay-04 closed (1006)",
    "mtu: 0 (link down)",
    "watchdog: no response",
  ];
  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const DISC_LINE_DELAYS = [400, 550, 700, 850, 1000, 1150, 1300]; // CSS nth-child gecikmeleriyle eşleşir (ms)
  let discTypeTimers = [];
  function typeDiscLine(el, text, delay) {
    el.textContent = "";
    const t1 = setTimeout(() => {
      let i = 0;
      const iv = setInterval(() => {
        el.textContent = text.slice(0, i + 1);
        i++;
        if (i >= text.length) clearInterval(iv);
      }, 16 + Math.random() * 14);
      discTypeTimers.push(iv);
    }, delay);
    discTypeTimers.push(t1);
  }
  function randomizeDiscHud() {
    discTypeTimers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    discTypeTimers = [];
    const lines = document.querySelectorAll(".disc-hud-line");
    const picks = shuffleArray(DISC_HUD_POOL);
    lines.forEach((el, i) => {
      typeDiscLine(el, picks[i % picks.length], DISC_LINE_DELAYS[i % DISC_LINE_DELAYS.length]);
    });
  }

  const DISC_BOOT_LINES = [
    "initializing fallback link...",
    "dropping frames...",
    "connection pool: 0",
    "renegotiating handshake...",
    "link state: DOWN",
  ];
  function playDiscBootSequence() {
    const el = document.getElementById("disc-boot-log");
    if (!el) return;
    clearInterval(discBootInterval);
    el.style.opacity = "1";
    let i = 0;
    discBootInterval = setInterval(() => {
      el.textContent = DISC_BOOT_LINES[i % DISC_BOOT_LINES.length];
      i++;
      if (i >= DISC_BOOT_LINES.length + 2) {
        clearInterval(discBootInterval);
        discBootInterval = null;
        el.style.opacity = "0";
        setTimeout(() => { el.textContent = ""; }, 300);
      }
    }, 150);
  }

  /* ================= Kilit / AFK Ekranı Özel Arka Planı & Sıradaki Alarm ================= */
  function applyLockBackground() {
    const overlay = document.querySelector(".disconnected-overlay");
    const bgEl = document.getElementById("lock-bg-layer");
    const scrimEl = document.getElementById("lock-bg-scrim");
    if (!overlay || !bgEl || !scrimEl) return;
    const lb = (state && state.lockBackground) || {};
    if (lb.image) {
      overlay.setAttribute("data-has-lock-bg", "1");
      bgEl.style.backgroundImage = 'url("' + String(lb.image).replace(/"/g, '\\"') + '")';
      const px = lb.posX != null ? Number(lb.posX) : 50;
      const py = lb.posY != null ? Number(lb.posY) : 50;
      bgEl.style.backgroundPosition = px + "% " + py + "%";
      const blur = Math.max(0, Math.min(24, Number(lb.blur) || 0));
      bgEl.style.filter = blur > 0 ? "blur(" + blur + "px)" : "";
      bgEl.style.transform = blur > 0 ? "scale(1.05)" : "";
      const dim = lb.dim != null ? Math.max(0, Math.min(85, Number(lb.dim))) : 45;
      scrimEl.style.background = "rgba(0, 0, 0, " + (dim / 100).toFixed(2) + ")";
    } else {
      overlay.removeAttribute("data-has-lock-bg");
      bgEl.style.backgroundImage = "";
      bgEl.style.backgroundPosition = "";
      bgEl.style.filter = "";
      bgEl.style.transform = "";
      scrimEl.style.background = "";
    }
  }

  function formatCountdownShort(diffMs) {
    if (diffMs <= 60000) return "1 dk içinde";
    const totalMins = Math.ceil(diffMs / 60000);
    const days = Math.floor(totalMins / 1440);
    const hrs = Math.floor((totalMins % 1440) / 60);
    const mins = totalMins % 60;
    if (days >= 1) return (hrs ? days + " gün " + hrs + " sa" : days + " gün");
    if (hrs >= 1) return (mins ? hrs + " sa " + mins + " dk" : hrs + " sa");
    return mins + " dk";
  }

  function getNextLockScreenAlarm() {
    const now = new Date();
    const nowMs = now.getTime();
    const candidates = [];

    (state && state.widgets || []).forEach((w) => {
      if (!w) return;
      if (w.type === "clock" && !w.hidden && Array.isArray(w.clockAlarms)) {
        const offsetMs = (w.clockOffset || 0) * 3600000;
        const shifted = new Date(nowMs + offsetMs);
        w.clockAlarms.forEach((a) => {
          if (!a || !a.enabled) return;
          let targetMs = null;
          let timeText = "";
          if (a.targetAt && Number.isFinite(Number(a.targetAt))) {
            targetMs = Number(a.targetAt);
            if (targetMs < nowMs - 60000) return;
            const d = new Date(targetMs);
            timeText = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
          } else if (a.time) {
            const parts = String(a.time).split(":");
            const hh = parseInt(parts[0], 10);
            const mm = parseInt(parts[1], 10);
            if (isNaN(hh) || isNaN(mm)) return;
            const candShifted = new Date(shifted.getFullYear(), shifted.getMonth(), shifted.getDate(), hh, mm, 0, 0);
            if (candShifted.getTime() <= shifted.getTime()) {
              candShifted.setDate(candShifted.getDate() + 1);
            }
            targetMs = candShifted.getTime() - offsetMs;
            timeText = String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
          } else {
            return;
          }
          candidates.push({
            targetMs,
            timeText,
            label: (a.label || w.clockLabel || "").trim(),
          });
        });
      }
      if (Array.isArray(w.noteReminders)) {
        w.noteReminders.forEach((r) => {
          if (!r || !r.enabled || r.fired) return;
          const targetMs = Number(r.targetAt);
          if (!targetMs || isNaN(targetMs) || targetMs < nowMs - 60000) return;
          const d = new Date(targetMs);
          const isToday = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
          const hh = String(d.getHours()).padStart(2, "0");
          const mm = String(d.getMinutes()).padStart(2, "0");
          const timeText = isToday
            ? (hh + ":" + mm)
            : (String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + " " + hh + ":" + mm);
          const isPrivate = !!(w.password && w.pwLocked);
          const lbl = isPrivate ? "Şifreli Not" : ((r.label || w.title || "").trim());
          candidates.push({ targetMs, timeText, label: lbl });
        });
      }
    });

    if (!candidates.length) return null;
    candidates.sort((a, b) => a.targetMs - b.targetMs);
    const next = candidates[0];
    return {
      targetMs: next.targetMs,
      timeText: next.timeText,
      label: next.label,
      countdownText: formatCountdownShort(Math.max(0, next.targetMs - nowMs)),
      totalCount: candidates.length,
    };
  }

  /* ================= Hava Durumu (Open-Meteo — API Anahtarsız, 30 dk Önbellekli) ================= */
  const WEATHER_CACHE_KEY = "nh_weather_cache_v1";
  const WEATHER_TTL_MS = 30 * 60 * 1000;

  function weatherSvgIcon(kind) {
    const base = 'class="ico lw-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
    if (kind === "sun") return '<svg ' + base + '><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
    if (kind === "moon") return '<svg ' + base + '><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>';
    if (kind === "partly") return '<svg ' + base + '><path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M17.66 6.34l1.41-1.41"/><path d="M16 10a4 4 0 00-7.46-1.78"/><path d="M7 19h10a4 4 0 000-8h-1.26A5 5 0 106 16.5"/></svg>';
    if (kind === "fog") return '<svg ' + base + '><path d="M4 14h16M4 18h12M6 10h12a4 4 0 00-7.5-1.9A3.5 3.5 0 006 10z"/></svg>';
    if (kind === "rain") return '<svg ' + base + '><path d="M16 13a4 4 0 00-7.7-1.5A3.5 3.5 0 006 18h10a3 3 0 000-5z"/><path d="M8 19v2M12 19v2M16 19v2"/></svg>';
    if (kind === "snow") return '<svg ' + base + '><path d="M16 13a4 4 0 00-7.7-1.5A3.5 3.5 0 006 18h10a3 3 0 000-5z"/><path d="M8 20h.01M12 21h.01M16 20h.01"/></svg>';
    if (kind === "storm") return '<svg ' + base + '><path d="M16 13a4 4 0 00-7.7-1.5A3.5 3.5 0 006 18h10a3 3 0 000-5z"/><path d="M13 15l-2 4h3l-2 4"/></svg>';
    return '<svg ' + base + '><path d="M17.5 19H9a7 7 0 116.71-9h1.79a4.5 4.5 0 110 9z"/></svg>';
  }

  function weatherCodeToInfo(code, isDay) {
    const c = Number(code);
    if (c === 0) return { kind: isDay === 0 ? "moon" : "sun", label: "Açık" };
    if (c === 1 || c === 2) return { kind: isDay === 0 ? "cloud" : "partly", label: "Parçalı Bulutlu" };
    if (c === 3) return { kind: "cloud", label: "Bulutlu" };
    if (c === 45 || c === 48) return { kind: "fog", label: "Sisli" };
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return { kind: "rain", label: "Yağmurlu" };
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { kind: "snow", label: "Karlı" };
    if (c >= 95) return { kind: "storm", label: "Fırtınalı" };
    return { kind: "cloud", label: "Bulutlu" };
  }

  function readWeatherCache() {
    try {
      const raw = localStorage.getItem(WEATHER_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }

  function writeWeatherCache(obj) {
    try {
      if (!obj) localStorage.removeItem(WEATHER_CACHE_KEY);
      else localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(obj));
    } catch (_) {}
  }

  async function fetchWithTimeout(url, opts, timeoutMs) {
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const tid = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs || 6500) : null;
    try {
      return await fetch(url, Object.assign({}, opts || {}, ctrl ? { signal: ctrl.signal } : {}));
    } finally {
      if (tid) clearTimeout(tid);
    }
  }

  let _weatherFetchBusy = false;
  async function searchWeatherLocations(query) {
    const q = String(query || "").trim();
    if (!q) return [];
    const results = [];
    const seen = new Set();
    let nomFailed = false;
    let omFailed = false;

    const pushUnique = (item) => {
      if (!item || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return;
      const k = Math.round(item.lat * 20) + "_" + Math.round(item.lon * 20) + "_" + (item.resolvedName || "").toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      results.push(item);
    };

    // 1. OpenStreetMap Nominatim (Türkiye ilçe/mahalle ve "ilçe, il" aramalarında çok hassastır)
    try {
      const nomUrl = "https://nominatim.openstreetmap.org/search?q=" + encodeURIComponent(q) + "&format=json&addressdetails=1&accept-language=tr&limit=6";
      const res = await fetchWithTimeout(nomUrl, { headers: { Accept: "application/json" } }, 5500);
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list)) {
          list.forEach((it) => {
            const addr = it.address || {};
            const primary = addr.town || addr.city_district || addr.suburb || addr.district || addr.county || addr.city || addr.municipality || it.name || q;
            const province = addr.province || addr.state || addr.city || "";
            const cc = (addr.country_code || "").toUpperCase();
            const parts = [primary];
            if (province && province.toLowerCase() !== primary.toLowerCase()) parts.push(province);
            else if (cc) parts.push(cc);
            pushUnique({
              city: primary,
              resolvedName: parts.join(", "),
              subLabel: [province, cc].filter((v, i, arr) => v && v.toLowerCase() !== primary.toLowerCase() && arr.indexOf(v) === i).join(" · "),
              lat: parseFloat(it.lat),
              lon: parseFloat(it.lon),
              isTR: cc === "TR",
            });
          });
        }
      } else {
        nomFailed = true;
      }
    } catch (_) { nomFailed = true; }

    // 2. Yedek: Open-Meteo Geocoding (virgül varsa ilk parçayı da arar)
    if (results.length < 3) {
      try {
        const baseName = q.split(",")[0].trim();
        const omUrl = "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(baseName) + "&count=10&language=tr&format=json";
        const res = await fetchWithTimeout(omUrl, null, 6000);
        if (res.ok) {
          const data = await res.json();
          const list = data && Array.isArray(data.results) ? data.results : [];
          list.forEach((item) => {
            const parts = [item.name];
            if (item.admin1 && item.admin1 !== item.name) parts.push(item.admin1);
            else if (item.country_code) parts.push(item.country_code);
            pushUnique({
              city: item.name,
              resolvedName: parts.join(", "),
              subLabel: [item.admin2, item.admin1, item.country_code].filter((v, i, arr) => v && v !== item.name && arr.indexOf(v) === i).join(" · "),
              lat: Number(item.latitude),
              lon: Number(item.longitude),
              isTR: String(item.country_code || "").toUpperCase() === "TR",
            });
          });
        } else {
          omFailed = true;
        }
      } catch (_) { omFailed = true; }
    }

    if (results.length === 0 && nomFailed && omFailed) {
      throw new Error("Ağ hatası");
    }

    // Türkiye sonuçlarını öne al, ilk 6 eşleşmeyi döndür
    results.sort((a, b) => (b.isTR ? 1 : 0) - (a.isTR ? 1 : 0));
    return results.slice(0, 6);
  }

  async function resolveWeatherCity(cityName) {
    const matches = await searchWeatherLocations(cityName);
    return matches[0] || null;
  }

  const WEATHER_WEEKLY_CACHE_KEY = "nh_weather_weekly_v1";

  function readWeeklyWeatherCache(lat, lon) {
    try {
      const raw = localStorage.getItem(WEATHER_WEEKLY_CACHE_KEY);
      if (!raw) return null;
      const map = JSON.parse(raw);
      const key = Number(lat).toFixed(2) + "_" + Number(lon).toFixed(2);
      return (map && map[key]) || null;
    } catch (_) { return null; }
  }

  function writeWeeklyWeatherCache(lat, lon, entry) {
    try {
      const raw = localStorage.getItem(WEATHER_WEEKLY_CACHE_KEY);
      const map = raw ? JSON.parse(raw) : {};
      const key = Number(lat).toFixed(2) + "_" + Number(lon).toFixed(2);
      if (!entry) delete map[key];
      else map[key] = entry;
      localStorage.setItem(WEATHER_WEEKLY_CACHE_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  async function fetchWeeklyWeather(lat, lon, force) {
    if (lat == null || lon == null) return null;
    const cached = readWeeklyWeatherCache(lat, lon);
    if (!force && cached && cached.hourlyByDate && (Date.now() - (cached.at || 0)) < WEATHER_TTL_MS) {
      return cached;
    }
    try {
      const url = "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(lat) +
        "&longitude=" + encodeURIComponent(lon) +
        "&current=temperature_2m,weather_code,is_day" +
        "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max" +
        "&hourly=temperature_2m,weather_code,precipitation_probability,is_day,wind_speed_10m" +
        "&forecast_days=7&timezone=auto";
      const res = await fetch(url);
      if (!res.ok) return cached;
      const data = await res.json();
      const cur = data && data.current;
      const daily = data && data.daily;
      if (!cur || cur.temperature_2m == null || !daily || !Array.isArray(daily.time)) return cached;
      const hourlyByDate = {};
      const hourly = data && data.hourly;
      if (hourly && Array.isArray(hourly.time)) {
        for (let hi = 0; hi < hourly.time.length; hi++) {
          const ts = String(hourly.time[hi] || "");
          const tIdx = ts.indexOf("T");
          if (tIdx === -1) continue;
          const dKey = ts.slice(0, tIdx);
          const hm = ts.slice(tIdx + 1, tIdx + 6);
          if (!hourlyByDate[dKey]) hourlyByDate[dKey] = [];
          hourlyByDate[dKey].push({
            time: hm,
            temp: Math.round(Number((hourly.temperature_2m && hourly.temperature_2m[hi]) || 0)),
            code: Number((hourly.weather_code && hourly.weather_code[hi]) || 0),
            rainProb: Math.round(Number((hourly.precipitation_probability && hourly.precipitation_probability[hi]) || 0)),
            isDay: (hourly.is_day && hourly.is_day[hi] != null) ? Number(hourly.is_day[hi]) : 1,
            wind: Math.round(Number((hourly.wind_speed_10m && hourly.wind_speed_10m[hi]) || 0)),
          });
        }
      }
      const days = daily.time.map((dateStr, i) => ({
        date: dateStr,
        code: Number((daily.weather_code && daily.weather_code[i]) || 0),
        tMax: Math.round(Number((daily.temperature_2m_max && daily.temperature_2m_max[i]) || 0)),
        tMin: Math.round(Number((daily.temperature_2m_min && daily.temperature_2m_min[i]) || 0)),
        rainProb: Math.round(Number((daily.precipitation_probability_max && daily.precipitation_probability_max[i]) || 0)),
        uvMax: Math.round(Number((daily.uv_index_max && daily.uv_index_max[i]) || 0) * 10) / 10,
      }));
      const entry = {
        lat: Number(lat),
        lon: Number(lon),
        temp: Math.round(Number(cur.temperature_2m)),
        code: Number(cur.weather_code || 0),
        isDay: cur.is_day != null ? Number(cur.is_day) : 1,
        days: days,
        hourlyByDate: hourlyByDate,
        at: Date.now(),
      };
      writeWeeklyWeatherCache(lat, lon, entry);
      if (state && state.weatherConfig && Number(state.weatherConfig.lat) === Number(lat) && Number(state.weatherConfig.lon) === Number(lon)) {
        writeWeatherCache({ lat: entry.lat, lon: entry.lon, temp: entry.temp, code: entry.code, isDay: entry.isDay, at: entry.at });
      }
      return entry;
    } catch (_) {
      return cached;
    }
  }

  async function fetchCurrentWeather(force) {
    const wc = state && state.weatherConfig;
    if (!wc || wc.lat == null || wc.lon == null) return null;
    const reqLat = wc.lat, reqLon = wc.lon;
    const rawCached = readWeatherCache();
    const matchingCache = (rawCached && rawCached.lat === reqLat && rawCached.lon === reqLon) ? rawCached : null;
    if (!force && matchingCache && (Date.now() - (matchingCache.at || 0)) < WEATHER_TTL_MS) {
      return matchingCache;
    }
    if (_weatherFetchBusy) return matchingCache;
    _weatherFetchBusy = true;
    try {
      const url = "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(reqLat) +
        "&longitude=" + encodeURIComponent(reqLon) +
        "&current=temperature_2m,weather_code,is_day&timezone=auto";
      const res = await fetchWithTimeout(url, null, 6500);
      if (!res.ok) return matchingCache;
      const data = await res.json();
      const cur = data && data.current;
      if (!cur || cur.temperature_2m == null) return matchingCache;
      const entry = {
        lat: reqLat,
        lon: reqLon,
        temp: Math.round(Number(cur.temperature_2m)),
        code: Number(cur.weather_code || 0),
        isDay: cur.is_day != null ? Number(cur.is_day) : 1,
        at: Date.now(),
      };
      if (state && state.weatherConfig && state.weatherConfig.lat === reqLat && state.weatherConfig.lon === reqLon) {
        writeWeatherCache(entry);
      }
      return entry;
    } catch (_) {
      return matchingCache;
    } finally {
      _weatherFetchBusy = false;
    }
  }

  function renderLockWeatherFromData(data) {
    const llW = document.getElementById("ll-weather");
    const alW = document.getElementById("al-weather");
    const discW = document.getElementById("disc-weather");
    const wc = state && state.weatherConfig;
    if (!wc || !wc.city || !data || data.temp == null) {
      if (llW) llW.hidden = true;
      if (alW) alW.hidden = true;
      if (discW) discW.hidden = true;
      return;
    }
    const info = weatherCodeToInfo(data.code, data.isDay);
    const svg = weatherSvgIcon(info.kind);
    const tempStr = data.temp + "°";
    const minimalHtml = '<span class="lw-ico">' + svg + '</span><span class="lw-temp">' + escapeHtml(tempStr) + "</span>";
    if (llW) { llW.innerHTML = minimalHtml; llW.hidden = false; }
    if (alW) { alW.innerHTML = minimalHtml; alW.hidden = false; }
    if (discW) {
      discW.innerHTML = '<span class="lw-ico">' + svg + '</span><span class="lw-temp">' + escapeHtml(tempStr) + "</span>";
      discW.hidden = false;
    }
  }

  function updateLockWeatherUI(forceFetch) {
    const wc = state && state.weatherConfig;
    if (!wc || !wc.city || wc.lat == null || wc.lon == null) {
      renderLockWeatherFromData(null);
      return;
    }
    const cached = readWeatherCache();
    if (cached && cached.lat === wc.lat && cached.lon === wc.lon) {
      renderLockWeatherFromData(cached);
    }
    fetchCurrentWeather(!!forceFetch).then((fresh) => {
      if (fresh) renderLockWeatherFromData(fresh);
    });
  }

  window.NHWeather = {
    searchLocations: searchWeatherLocations,
    resolveCity: resolveWeatherCity,
    fetchCurrent: fetchCurrentWeather,
    fetchWeekly: fetchWeeklyWeather,
    readWeeklyCache: readWeeklyWeatherCache,
    writeWeeklyCache: writeWeeklyWeatherCache,
    weatherCodeToInfo: weatherCodeToInfo,
    weatherSvgIcon: weatherSvgIcon,
    readCache: readWeatherCache,
    writeCache: writeWeatherCache,
    updateLockUI: updateLockWeatherUI,
    renderLockFromData: renderLockWeatherFromData,
  };

  let _lastLockAlarmSig = null;
  function updateLockNextAlarmUI() {
    const info = getNextLockScreenAlarm();
    const llEl = document.getElementById("ll-next-alarm");
    const alEl = document.getElementById("al-next-alarm");
    const discEl = document.getElementById("disc-next-alarm");
    if (!info) {
      if (_lastLockAlarmSig === "") return;
      _lastLockAlarmSig = "";
      if (llEl) llEl.hidden = true;
      if (alEl) alEl.hidden = true;
      if (discEl) discEl.hidden = true;
      return;
    }
    const sig = info.timeText + "|" + info.label + "|" + info.countdownText + "|" + info.totalCount;
    if (sig === _lastLockAlarmSig) return;
    _lastLockAlarmSig = sig;
    const bellSvg = (typeof ICON !== "undefined" && ICON.bell) ? ICON.bell : "🔔";
    const lblHtml = info.label ? '<span class="lna-sep">·</span><span class="lna-lbl">' + escapeHtml(info.label) + "</span>" : "";
    const extraHtml = info.totalCount > 1 ? '<span class="lna-more">+' + (info.totalCount - 1) + "</span>" : "";
    const pillHtml =
      '<span class="lna-ico">' + bellSvg + "</span>" +
      '<span class="lna-time">' + escapeHtml(info.timeText) + "</span>" +
      lblHtml +
      '<span class="lna-eta">' + escapeHtml(info.countdownText) + "</span>" +
      extraHtml;

    if (llEl) { llEl.innerHTML = pillHtml; llEl.hidden = false; }
    if (alEl) { alEl.innerHTML = pillHtml; alEl.hidden = false; }
    if (discEl) {
      const txtLabel = info.label ? (" · " + info.label) : "";
      discEl.textContent = "NEXT_ALARM // " + info.timeText + txtLabel + " (" + info.countdownText + ")" + (info.totalCount > 1 ? " [+" + (info.totalCount - 1) + "]" : "");
      discEl.hidden = false;
    }
  }

  /* ================= Kilit Ekranı Saat Stili, Linear Horizon & Cyberpunk Stealth ================= */
  const LOCK_LAYOUT_OPTIONS = {
    apple: [
      { id: "classic", label: "Klasik", desc: "Varsayılan Apple kilit ekranı" },
    ],
    linear: [
      { id: "horizon", label: "Horizon", desc: "Varsayılan · alt ufuk ışığı + ince saat" },
      { id: "classic", label: "Klasik", desc: "Izgaralı sade merkez saat" },
    ],
    cyberpunk: [
      { id: "classic", label: "Klasik", desc: "DISCONNECTED + terminal HUD" },
      { id: "stealth", label: "Stealth", desc: "Saf OLED karanlık + sol-üst saat" },
    ],
  };

  const LOCK_CLOCK_STYLES = [
    { id: "default", label: "Varsayılan" },
    { id: "thin", label: "İnce" },
    { id: "bold", label: "Tok" },
    { id: "mono", label: "Mono" },
  ];

  function getActiveLockFamily() {
    const sp = document.documentElement.dataset.stylePack || "";
    if (sp.startsWith("apple")) return "apple";
    if (sp === "linear-minimal") return "linear";
    return "cyberpunk";
  }

  function getActiveLockLayout(family) {
    const fam = family || getActiveLockFamily();
    const opts = LOCK_LAYOUT_OPTIONS[fam] || LOCK_LAYOUT_OPTIONS.cyberpunk;
    const defId = opts[0] ? opts[0].id : "classic";
    let saved = state && state.lockLayouts && state.lockLayouts[fam];
    if (fam === "linear" && saved === "ambient") saved = "horizon";
    return opts.some((o) => o.id === saved) ? saved : defId;
  }

  function applyLockAppearance() {
    const fam = getActiveLockFamily();
    const layout = getActiveLockLayout(fam);
    document.documentElement.dataset.lockLayout = layout;
    const cs = (state && state.lockClockStyle) || "default";
    if (cs && cs !== "default") {
      document.documentElement.dataset.lockClockStyle = cs;
    } else {
      delete document.documentElement.dataset.lockClockStyle;
    }
  }

  function collectLockTodayTasks() {
    const tasks = [];
    try {
      if (typeof getPrimaryCalendarWidget === "function" && typeof getCalDayItems === "function" && typeof todayCalKey === "function") {
        const calW = getPrimaryCalendarWidget();
        if (calW) {
          const items = getCalDayItems(calW, todayCalKey()) || [];
          items.forEach((it) => {
            if (!it.done && String(it.text || "").trim()) {
              tasks.push(String(it.text).trim());
            }
          });
        }
      }
      if (tasks.length < 3 && state && Array.isArray(state.widgets)) {
        const todayW = state.widgets.find((w) => w.type === "today" && !w.hidden && !w.password && !w.pwLocked);
        if (todayW && Array.isArray(todayW.blocks)) {
          todayW.blocks.forEach((b) => {
            if (tasks.length >= 3) return;
            if (b.type === "checkbox" && !b.checked) {
              const txt = String(b.html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
              if (txt && !tasks.includes(txt)) tasks.push(txt);
            }
          });
        }
      }
    } catch (_) { /* yoksay */ }
    return tasks.slice(0, 3);
  }

  function updateLockExtraContent(isLockedArg) {
    const isLocked = typeof isLockedArg === "boolean"
      ? isLockedArg
      : document.body.classList.contains("screen-locked-active");
    const tasks = isLocked ? [] : collectLockTodayTasks();
    const ov = document.querySelector(".disconnected-overlay");
    if (ov) {
      const now = new Date();
      ov.dataset.lockTime = now.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", hour12: false });
    }

    // Cyberpunk sağ alt TODAY // QUEUE HUD
    const tasksHud = document.getElementById("disc-tasks-hud");
    if (tasksHud) {
      if (isLocked) {
        tasksHud.innerHTML = "";
      } else {
        tasksHud.innerHTML =
          '<div class="dth-head"><span>TODAY // QUEUE</span><span>' + String(tasks.length).padStart(2, "0") + "</span></div>" +
          (tasks.length
            ? tasks.map((t) => '<div class="dth-row">&gt; ' + escapeHtml(t) + "</div>").join("")
            : '<div class="dth-row is-muted">&gt; ALL_TASKS_CLEAR</div>');
      }
    }
  }

  let appleClockInterval = null;
  function startAppleClock() {
    clearTimeout(appleClockStopTimer);
    appleClockStopTimer = null;
    const tEl = document.getElementById("al-time"), dEl = document.getElementById("al-date");
    const ltEl = document.getElementById("ll-time"), ldEl = document.getElementById("ll-date");
    const tick = () => {
      const now = new Date();
      const timeStr = now.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", hour12: false });
      const dateStr = now.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" });
      if (tEl) tEl.textContent = timeStr;
      if (dEl) dEl.textContent = dateStr;
      if (ltEl) {
        const parts = timeStr.split(":");
        ltEl.innerHTML = parts[0] + '<span class="ll-colon">:</span>' + (parts[1] || "00");
      }
      if (ldEl) ldEl.textContent = dateStr;
      updateLockNextAlarmUI();
      updateLockExtraContent();
    };
    tick();
    clearInterval(appleClockInterval);
    appleClockInterval = setInterval(tick, 1000);
  }
  function stopAppleClock() { clearInterval(appleClockInterval); appleClockInterval = null; }

  function updateDiscDateUI() {
    const el = document.getElementById("disc-date");
    const clk = document.getElementById("disc-clock");
    const now = new Date();
    if (el) {
      const wkShort = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"][now.getDay()];
      const monShort = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"][now.getMonth()];
      el.textContent = wkShort + " " + now.getDate() + " " + monShort;
    }
    if (clk) {
      clk.textContent = now.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", hour12: false });
    }
  }

  let discUptimeInterval = null;
  function startDiscUptime() {
    const el = document.getElementById("disc-counter");
    if (!el) return;
    const start = Date.now();
    clearInterval(discUptimeInterval);
    const tick = () => {
      const sec = Math.floor((Date.now() - start) / 1000);
      const hh = String(Math.floor(sec / 3600)).padStart(2, "0");
      const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
      const ss = String(sec % 60).padStart(2, "0");
      el.textContent = "uptime: " + hh + ":" + mm + ":" + ss;
      updateDiscDateUI();
      updateLockNextAlarmUI();
      updateLockExtraContent();
    };
    tick();
    discUptimeInterval = setInterval(tick, 1000);
  }
  function stopDiscUptime() {
    clearInterval(discUptimeInterval);
    discUptimeInterval = null;
  }

  const DISC_GLITCH_CHARS = "/_-01:#";
  let discGlitchTimer = null;
  let discGlitchRestoreTimer = null;
  function startDiscTextGlitch() {
    stopDiscTextGlitch();
    const scheduleNext = () => {
      discGlitchTimer = setTimeout(() => {
        const el = document.getElementById("disconnected-text");
        if (el) {
          const spans = Array.from(el.querySelectorAll(".dtxt-ch")).filter((s) => s.dataset.orig.trim() !== "");
          if (spans.length) {
            const span = spans[Math.floor(Math.random() * spans.length)];
            span.textContent = DISC_GLITCH_CHARS[Math.floor(Math.random() * DISC_GLITCH_CHARS.length)];
            discGlitchRestoreTimer = setTimeout(() => {
              span.textContent = span.dataset.orig;
              discGlitchRestoreTimer = null;
            }, 75);
          }
        }
        scheduleNext();
      }, 4500 + Math.random() * 3000);
    };
    scheduleNext();
  }
  function stopDiscTextGlitch() {
    clearTimeout(discGlitchTimer);
    clearTimeout(discGlitchRestoreTimer);
    discGlitchTimer = null;
    discGlitchRestoreTimer = null;
    const el = document.getElementById("disconnected-text");
    if (el) {
      el.querySelectorAll(".dtxt-ch").forEach((s) => {
        if (s.dataset.orig != null) s.textContent = s.dataset.orig;
      });
    }
  }

  let discScreenGlitchTimer = null;
  let discScreenGlitchClearTimer = null;
  function playDiscSoftGlitch() {
    const layer = document.getElementById("disc-glitch-layer");
    const ov = document.querySelector(".disconnected-overlay");
    if (layer) {
      layer.classList.remove("pulse");
      void layer.offsetWidth;
      layer.classList.add("pulse");
    }
    if (ov) {
      ov.classList.remove("soft-glitch");
      void ov.offsetWidth;
      ov.classList.add("soft-glitch");
    }
    clearTimeout(discScreenGlitchClearTimer);
    discScreenGlitchClearTimer = setTimeout(() => {
      if (layer) layer.classList.remove("pulse");
      if (ov) ov.classList.remove("soft-glitch");
      discScreenGlitchClearTimer = null;
    }, 480);
  }
  function startDiscScreenGlitch() {
    stopDiscScreenGlitch();
    const scheduleNext = () => {
      discScreenGlitchTimer = setTimeout(() => {
        if (document.body.classList.contains("invisible-mode") && isCyberpunkPack()) {
          playDiscSoftGlitch();
        }
        scheduleNext();
      }, 9000 + Math.random() * 7000);
    };
    scheduleNext();
  }
  function stopDiscScreenGlitch() {
    clearTimeout(discScreenGlitchTimer);
    clearTimeout(discScreenGlitchClearTimer);
    discScreenGlitchTimer = null;
    discScreenGlitchClearTimer = null;
    const layer = document.getElementById("disc-glitch-layer");
    const ov = document.querySelector(".disconnected-overlay");
    if (layer) layer.classList.remove("pulse");
    if (ov) ov.classList.remove("soft-glitch");
  }

  function isCyberpunkPack() {
    const sp = document.documentElement.dataset.stylePack;
    return !sp || sp === "cyber-hud";
  }

  let disconnectTimer = null;

  function enterInvisibleMode(auto) {
    if (document.body.classList.contains("invisible-mode") || document.body.classList.contains("disconnecting") || document.body.classList.contains("reconnecting")) return;
    if (typeof closeAnyPopover === "function") closeAnyPopover();
    if (typeof hideFloatingFormatBar === "function") hideFloatingFormatBar();
    if (typeof hideTooltip === "function") hideTooltip();
    autoHiddenByIdle = !!auto;
    const isLocked = screenLockApplies(autoHiddenByIdle);
    document.body.classList.toggle("screen-locked-active", isLocked);
    const chatBox = document.getElementById("disc-chat-box");
    if (chatBox) chatBox.style.display = isLocked ? "none" : "";

    applyLockAppearance();
    applyLockBackground();
    updateLockNextAlarmUI();
    updateLockWeatherUI(false);
    updateLockExtraContent(isLocked);
    if (isCyberpunkPack()) {
      randomizeDiscHud();
      playDiscBootSequence();
      playDiscSoftGlitch();
      startDiscUptime();
      startDiscTextGlitch();
      startDiscScreenGlitch();
    } else {
      stopDiscScreenGlitch();
      startAppleClock();
    }
    if (typeof renderDiscChatHistory === "function") renderDiscChatHistory();
    if (typeof fetchSpotifyCurrentPlayback === "function") fetchSpotifyCurrentPlayback();
    if (typeof updateAllSpotifyWidgetDOMs === "function") updateAllSpotifyWidgetDOMs();
    document.body.classList.add("disconnecting");
    const btn = document.getElementById("cp-invisible");
    if (btn) btn.classList.add("active");
    clearTimeout(disconnectTimer);
    disconnectTimer = setTimeout(() => {
      disconnectTimer = null;
      if (!document.body.classList.contains("disconnecting")) return;
      document.body.classList.remove("disconnecting");
      document.body.classList.add("invisible-mode");
      const qn = document.getElementById("disc-quicknote");
      if (qn && !auto && isCyberpunkPack() && !isLocked) qn.focus();
    }, 380);
  }

  function abortDisconnecting() {
    if (!document.body.classList.contains("disconnecting")) return;
    clearTimeout(disconnectTimer);
    disconnectTimer = null;
    stopDiscUptime();
    clearInterval(discBootInterval);
    discBootInterval = null;
    discTypeTimers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    discTypeTimers = [];
    stopDiscTextGlitch();
    stopDiscScreenGlitch();
    stopAppleClock();
    document.body.classList.remove("disconnecting", "screen-locked-active");
    const btn = document.getElementById("cp-invisible");
    if (btn) btn.classList.remove("active");
    autoHiddenByIdle = false;
  }

  function exitInvisibleMode() {
    if (document.body.classList.contains("disconnecting")) {
      abortDisconnecting();
      resetIdleTimer();
      return;
    }
    if (!document.body.classList.contains("invisible-mode") || document.body.classList.contains("reconnecting")) return;
    stopDiscUptime();
    clearInterval(discBootInterval);
    discBootInterval = null;
    discTypeTimers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    discTypeTimers = [];
    clearTimeout(appleClockStopTimer);
    appleClockStopTimer = setTimeout(stopAppleClock, 500);
    stopDiscTextGlitch();
    stopDiscScreenGlitch();
    hideScreenLockBox();
    const btn = document.getElementById("cp-invisible");
    if (btn) btn.classList.remove("active");
    autoHiddenByIdle = false;
    document.body.classList.add("reconnecting");
    setTimeout(() => {
      document.body.classList.remove("invisible-mode", "screen-locked-active");
      setTimeout(() => {
        document.body.classList.remove("reconnecting");
        resetIdleTimer();
      }, 360);
    }, 180);
  }

  let lastIdleThrottleTs = 0;

  function resetIdleTimer(e) {
    if (!autoHiddenByIdle && e && (e.type === "mousemove" || e.type === "scroll" || e.type === "wheel")) {
      const now = Date.now();
      if (now - lastIdleThrottleTs < 1000) return;
      lastIdleThrottleTs = now;
    }
    const ae = document.activeElement;
    if (e && e.target && e.target.closest && e.target.closest("#lock-spotify-player, #disc-chat-box, #screen-lock-box, #alarm-active-banner")) {
      clearTimeout(idleTimer);
      return;
    }
    if (autoHiddenByIdle && ae && (ae.id === "disc-quicknote" || ae.id === "slb-input")) { clearTimeout(idleTimer); return; }
    if (autoHiddenByIdle && document.body.classList.contains("disconnecting") && !screenLockApplies(true)) {
      abortDisconnecting();
    } else if (autoHiddenByIdle) {
      // AFK ekranında fareyi oynatmak veya kaydırmak ekranı kapatmasın; tıklama/dokunma/tuşla geri gelsin
      if (e && (e.type === "mousemove" || e.type === "scroll" || e.type === "wheel")) {
        clearTimeout(idleTimer);
        return;
      }
      if (e && e.type === "keydown" && screenLockApplies(true)) {
        // Kilit kutusunu açan tuşun ilk harf olarak yazılmasını önle
        requestExitInvisible();
      } else {
        requestExitInvisible();
      }
    }
    clearTimeout(idleTimer);
    const delayMs = getIdleHideMs();
    if (delayMs > 0) {
      idleTimer = setTimeout(() => {
        if (!document.body.classList.contains("invisible-mode")) enterInvisibleMode(true);
      }, delayMs);
    }
  }

  function wireIdleDetection() {
    ["mousemove", "mousedown", "keydown", "touchstart", "wheel", "scroll"].forEach((evt) => {
      document.addEventListener(evt, resetIdleTimer, { passive: true });
    });
    resetIdleTimer();
  }

  /* ===== Ekran kilidi: gizli/AFK ekrandan çıkarken şifre sor ===== */
  let slbFails = 0, slbBlockedUntil = 0, slbTimer = null;
  function screenLockApplies(auto) {
    const sl = state.screenLock;
    if (!sl || !sl.hash || overdriveOn) return false;
    return sl.scope === "both" || (sl.scope === "auto" ? !!auto : !auto);
  }
  function requestExitInvisible() {
    if (!document.body.classList.contains("invisible-mode") || document.body.classList.contains("reconnecting")) return;
    if (screenLockApplies(autoHiddenByIdle)) { showScreenLockBox(); return; }
    exitInvisibleMode();
  }
  function showScreenLockBox() {
    const box = document.getElementById("screen-lock-box");
    const inp = document.getElementById("slb-input");
    if (!box || !inp) { exitInvisibleMode(); return; }
    box.hidden = false;
    requestAnimationFrame(() => {
      if (!box.hidden && !inp.disabled && document.activeElement !== inp) inp.focus();
    });
  }
  function hideScreenLockBox() {
    const box = document.getElementById("screen-lock-box");
    const inp = document.getElementById("slb-input");
    if (inp) { inp.value = ""; inp.blur(); }
    if (box) box.hidden = true;
  }
  function slbMessage(text, isErr) {
    const m = document.getElementById("slb-msg");
    if (m) { m.textContent = text || ""; m.classList.toggle("err", !!isErr); }
  }
  function slbUpdateBlockedMsg() {
    const inp = document.getElementById("slb-input");
    const left = Math.ceil((slbBlockedUntil - Date.now()) / 1000);
    if (left > 0) {
      slbMessage("Çok fazla yanlış deneme. " + left + " sn bekle.", true);
      if (inp) inp.disabled = true;
    } else {
      clearInterval(slbTimer); slbTimer = null;
      slbMessage("");
      if (inp) { inp.disabled = false; inp.focus(); }
    }
  }
  function submitScreenLock() {
    const inp = document.getElementById("slb-input");
    const box = document.getElementById("screen-lock-box");
    if (!inp || !state.screenLock || !state.screenLock.hash) return;
    if (Date.now() < slbBlockedUntil) { slbUpdateBlockedMsg(); return; }
    const val = inp.value;
    inp.value = "";
    if (!val) return;
    if (verifyPasswordOrMaster(val, state.screenLock.hash)) {
      slbFails = 0;
      slbMessage("");
      hideScreenLockBox();
      exitInvisibleMode();
      return;
    }
    slbFails++;
    if (box) { box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake"); }
    if (slbFails >= 5) {
      slbFails = 0;
      slbBlockedUntil = Date.now() + 30000;
      slbUpdateBlockedMsg();
      clearInterval(slbTimer);
      slbTimer = setInterval(slbUpdateBlockedMsg, 500);
    } else {
      slbMessage("Yanlış şifre (" + slbFails + "/5)", true);
    }
  }
  function wireScreenLockBox() {
    const box = document.getElementById("screen-lock-box");
    const inp = document.getElementById("slb-input");
    const submitBtn = document.getElementById("slb-submit");
    if (!inp) return;
    if (box) {
      ["pointerdown", "mousedown", "click", "keyup"].forEach((evt) => box.addEventListener(evt, (e) => e.stopPropagation()));
    } else {
      ["pointerdown", "mousedown", "click", "keyup"].forEach((evt) => inp.addEventListener(evt, (e) => e.stopPropagation()));
    }
    if (submitBtn) {
      submitBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        submitScreenLock();
      });
    }
    inp.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { slbMessage(""); hideScreenLockBox(); return; }
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); submitScreenLock(); }
    });
  }
