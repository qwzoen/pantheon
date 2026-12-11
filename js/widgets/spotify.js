"use strict";
/* js/widgets/spotify.js — Spotify Web API canlı widget & kilit ekranı oynatıcısı */

  /* ================= Spotify Web API Canlı Widget (2. Yöntem) ================= */
  let spotifyLiveState = {
    connected: false,
    isPlaying: false,
    shuffleState: false,
    volumePercent: 100,
    deviceId: "",
    trackId: null,
    trackName: "",
    artistName: "",
    albumName: "",
    albumArt: "",
    progressMs: 0,
    durationMs: 0,
    lastSyncAt: 0,
    contextUri: "",
    playlistName: "",
    playlistArt: "",
    errorMsg: "",
    needsSetup: true,
  };
  let spotifyPollBusy = false;
  let spotifySeekDragging = false;
  let spotifyVolumeDragging = false;
  let spotifyCmdEpoch = 0;
  let spotifyFollowupPollTimer = null;
  const spotifyOptimistic = {
    isPlaying: null,     // { value: bool, until: ts }
    shuffleState: null,  // { value: bool, until: ts }
    volumePercent: null, // { value: num,  until: ts }
    progressMs: null,    // { value: num,  until: ts }
  };
  const spotifyContextCache = {};

  /* --- Spotify Widget Alternatif Tema Kayıt Sistemi --- */
  const SPOTIFY_THEMES = [
    { id: "default", label: "Varsayılan",    desc: "Tam kontrollü oynatıcı",          swatch: "linear-gradient(135deg,#27272a,#6366f1)", defaultW: 360, defaultH: 176 },
    { id: "pill",    label: "Minimal Şerit", desc: "Buzlu cam şerit & dahili tuşlar", swatch: "linear-gradient(135deg,#dde6f2,#aebfd6)", defaultW: 375, defaultH: 86 },
    { id: "poster",  label: "Büyük Kapak",   desc: "Dikey albüm kapağı & tam kontrol", swatch: "linear-gradient(135deg,#0f0c1d,#2b2054)", defaultW: 244, defaultH: 356 },
  ];

  function getSpotifyThemes() {
    return SPOTIFY_THEMES;
  }

  function registerSpotifyTheme(themeDef) {
    if (!themeDef || !themeDef.id) return false;
    const idx = SPOTIFY_THEMES.findIndex((t) => t.id === themeDef.id);
    if (idx >= 0) SPOTIFY_THEMES[idx] = Object.assign({}, SPOTIFY_THEMES[idx], themeDef);
    else SPOTIFY_THEMES.push(themeDef);
    return true;
  }

  function normalizeSpotifyThemeId(themeId) {
    const id = themeId || "default";
    return SPOTIFY_THEMES.some((t) => t.id === id) ? id : "default";
  }

  function applySpotifyThemeToEl(el, themeId, vinylOn) {
    if (!el) return;
    const id = normalizeSpotifyThemeId(themeId);
    const widgetRoot = el.classList && el.classList.contains("widget") ? el : el.closest && el.closest('.widget[data-type="spotify"]');
    const wrap = el.classList && el.classList.contains("spotify-widget-content")
      ? el
      : el.querySelector(".spotify-widget-content");
    if (widgetRoot) {
      if (id === "default") widgetRoot.removeAttribute("data-sp-theme");
      else widgetRoot.setAttribute("data-sp-theme", id);
    }
    if (wrap) {
      if (id === "default") wrap.removeAttribute("data-sp-theme");
      else wrap.setAttribute("data-sp-theme", id);
      if (vinylOn !== undefined) {
        if (vinylOn) wrap.setAttribute("data-sp-vinyl", "1");
        else wrap.removeAttribute("data-sp-vinyl");
      }
    }
  }

  function getLiveSpotifyProgressMs() {
    let live = spotifyLiveState.progressMs || 0;
    if (spotifyLiveState.isPlaying && spotifyLiveState.lastSyncAt) {
      live = Math.min(
        spotifyLiveState.durationMs || live,
        live + Math.max(0, Date.now() - spotifyLiveState.lastSyncAt)
      );
    }
    return live;
  }

  function lockSpotifyOptimistic(field, value, ttlMs) {
    spotifyOptimistic[field] = { value: value, until: Date.now() + (ttlMs || 2600) };
  }

  function resolveSpotifyOptimistic(field, incomingVal, tolerance) {
    const lock = spotifyOptimistic[field];
    if (!lock) return incomingVal;
    const now = Date.now();
    if (now >= lock.until) {
      spotifyOptimistic[field] = null;
      return incomingVal;
    }
    const matched = tolerance != null
      ? Math.abs(Number(incomingVal) - Number(lock.value)) <= tolerance
      : incomingVal === lock.value;
    if (matched) {
      spotifyOptimistic[field] = null;
      return incomingVal;
    }
    return lock.value;
  }

  function scheduleSpotifyFollowupPoll(delayMs) {
    if (spotifyFollowupPollTimer) clearTimeout(spotifyFollowupPollTimer);
    spotifyFollowupPollTimer = setTimeout(() => {
      spotifyFollowupPollTimer = null;
      fetchSpotifyCurrentPlayback();
    }, delayMs || 950);
  }

  window.addEventListener("pointerup", () => {
    if (spotifySeekDragging) spotifySeekDragging = false;
    if (spotifyVolumeDragging) spotifyVolumeDragging = false;
  });
  window.addEventListener("pointercancel", () => {
    spotifySeekDragging = false;
    spotifyVolumeDragging = false;
  });

  function formatSpotifyTime(ms) {
    if (!ms || ms < 0 || isNaN(ms)) return "0:00";
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = String(totalSec % 60).padStart(2, "0");
    return m + ":" + s;
  }

  function isFileProtocol() {
    return window.location.protocol === "file:";
  }

  function getSpotifyRedirectUri() {
    if (isFileProtocol()) {
      return "http://127.0.0.1:8888/callback";
    }
    return window.location.origin + window.location.pathname;
  }

  function generateSpotifyRandomString(length) {
    const possible = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const arr = new Uint8Array(length);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr).map((x) => possible[x % possible.length]).join("");
  }

  // file:// protokolünde crypto.subtle bazen kısıtlandığı için saf JS SHA-256 yedeği
  function pureJsSha256Bytes(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let i, j;
    const result = [];
    const words = [];
    const asciiBitLength = ascii.length * 8;
    let hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += "\x80";
    while ((ascii.length % 64) - 56) ascii += "\x00";
    for (i = 0; i < ascii.length; i++) {
      j = ascii.charCodeAt(i);
      words[i >> 2] |= j << ((3 - (i % 4)) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 =
          hash[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        result.push((hash[i] >> (j * 8)) & 255);
      }
    }
    return new Uint8Array(result);
  }

  async function sha256Base64Url(plain) {
    let bytes;
    if (window.crypto && window.crypto.subtle) {
      try {
        const encoder = new TextEncoder();
        const data = encoder.encode(plain);
        const digest = await window.crypto.subtle.digest("SHA-256", data);
        bytes = new Uint8Array(digest);
      } catch (e) {
        bytes = pureJsSha256Bytes(plain);
      }
    } else {
      bytes = pureJsSha256Bytes(plain);
    }
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async function startSpotifyPKCEAuth(customClientId) {
    if (!state.spotifyAuth) state.spotifyAuth = { clientId: "", accessToken: "", refreshToken: "", expiresAt: 0 };
    const clientId = (customClientId || state.spotifyAuth.clientId || "").trim();
    if (!clientId) {
      showToast("Önce Spotify Developer Client ID girin");
      return;
    }
    state.spotifyAuth.clientId = clientId;
    const verifier = generateSpotifyRandomString(64);
    const challenge = await sha256Base64Url(verifier);
    state.spotifyAuth.pkceVerifier = verifier;
    try {
      localStorage.setItem("nh_spotify_pkce_verifier", verifier);
      localStorage.setItem("nh_spotify_client_id", clientId);
    } catch (e) { /* yoksay */ }
    scheduleSave();

    const scope = "user-read-currently-playing user-read-playback-state user-modify-playback-state user-read-recently-played";
    const params = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      scope: scope,
      code_challenge_method: "S256",
      code_challenge: challenge,
      redirect_uri: getSpotifyRedirectUri(),
    });
    const authUrl = "https://accounts.spotify.com/authorize?" + params.toString();
    if (isFileProtocol()) {
      window.open(authUrl, "_blank");
      showToast("Onayladıktan sonra açılan sayfanın adres çubuğundaki linki 2. kutuya yapıştırın");
    } else {
      window.location.href = authUrl;
    }
  }

  async function exchangeSpotifyCodeForToken(rawCodeOrUrl, customClientId) {
    if (!rawCodeOrUrl) return false;
    let code = String(rawCodeOrUrl).trim();
    // Eğer kullanıcı tam URL (http://127.0.0.1:8888/callback?code=AQD...) yapıştırdıysa içinden ?code= değerini ayıkla
    if (code.includes("code=")) {
      try {
        const qPart = code.includes("?") ? code.slice(code.indexOf("?")) : "?" + code;
        const sp = new URLSearchParams(qPart);
        if (sp.get("code")) code = sp.get("code").trim();
      } catch (e) {
        const m = /[?&]code=([^&#]+)/.exec(code);
        if (m) code = decodeURIComponent(m[1]).trim();
      }
    }
    const verifier =
      (state.spotifyAuth && state.spotifyAuth.pkceVerifier) ||
      (function () { try { return localStorage.getItem("nh_spotify_pkce_verifier"); } catch (e) { return ""; } })() ||
      "";
    const clientId =
      (customClientId || (state.spotifyAuth && state.spotifyAuth.clientId) ||
      (function () { try { return localStorage.getItem("nh_spotify_client_id"); } catch (e) { return ""; } })() ||
      "").trim();

    if (!verifier || !clientId) {
      showToast("Önce Client ID girip '1. Spotify Onay Sayfasını Aç' butonuna basın");
      return false;
    }

    try {
      const body = new URLSearchParams({
        client_id: clientId,
        grant_type: "authorization_code",
        code: code,
        redirect_uri: getSpotifyRedirectUri(),
        code_verifier: verifier,
      });

      const res = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });
      if (!res.ok) {
        let errTxt = "Spotify OAuth kodu doğrulanamadı";
        try {
          const errJson = await res.json();
          if (errJson && errJson.error_description) errTxt += ": " + errJson.error_description;
        } catch (e) { /* yoksay */ }
        showToast(errTxt);
        return false;
      }
      const data = await res.json();
      if (!state.spotifyAuth) state.spotifyAuth = {};
      state.spotifyAuth.clientId = clientId;
      state.spotifyAuth.accessToken = data.access_token || "";
      if (data.refresh_token) state.spotifyAuth.refreshToken = data.refresh_token;
      state.spotifyAuth.expiresAt = Date.now() + ((data.expires_in || 3600) - 60) * 1000;
      delete state.spotifyAuth.pkceVerifier;
      try { localStorage.removeItem("nh_spotify_pkce_verifier"); } catch (e) { /* yoksay */ }
      spotifyLiveState.errorMsg = "";
      scheduleSave();
      showToast("Spotify hesabı kalıcı olarak bağlandı!");
      refreshAllSpotifyWidgets(true);
      return true;
    } catch (e) {
      showToast("Spotify token bağlantı hatası");
      return false;
    }
  }

  async function checkSpotifyOAuthRedirectCallback() {
    try {
      if (isFileProtocol()) return;
      const url = new URL(window.location.href);
      const code = url.searchParams.get("code");
      if (!code) return;
      url.searchParams.delete("code");
      url.searchParams.delete("state");
      window.history.replaceState({}, document.title, url.toString());
      await exchangeSpotifyCodeForToken(code);
    } catch (e) {
      console.warn("Spotify callback hatası:", e);
    }
  }

  let _spotifyRefreshPromise = null;
  async function refreshSpotifyAccessTokenIfNeeded() {
    if (!state.spotifyAuth) return null;
    if (state.spotifyAuth.accessToken && (!state.spotifyAuth.expiresAt || Date.now() < state.spotifyAuth.expiresAt)) {
      return state.spotifyAuth.accessToken;
    }
    if (!state.spotifyAuth.refreshToken || !state.spotifyAuth.clientId) {
      return state.spotifyAuth.accessToken || null;
    }
    if (_spotifyRefreshPromise) return _spotifyRefreshPromise;
    _spotifyRefreshPromise = (async () => {
      try {
        const body = new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: state.spotifyAuth.refreshToken,
          client_id: state.spotifyAuth.clientId,
        });
        const res = await fetch("https://accounts.spotify.com/api/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body.toString(),
        });
        if (!res.ok) {
          if (res.status === 400 || res.status === 401) {
            state.spotifyAuth.accessToken = "";
            state.spotifyAuth.refreshToken = "";
            state.spotifyAuth.expiresAt = 0;
            spotifyLiveState.errorMsg = "Spotify oturumu sona erdi, yeniden bağlanın.";
            scheduleSave();
          }
          return null;
        }
        const data = await res.json();
        if (data.access_token) {
          state.spotifyAuth.accessToken = data.access_token;
          if (data.refresh_token) state.spotifyAuth.refreshToken = data.refresh_token;
          state.spotifyAuth.expiresAt = Date.now() + ((data.expires_in || 3600) - 60) * 1000;
          scheduleSave();
        }
        return state.spotifyAuth.accessToken;
      } catch (e) {
        return state.spotifyAuth.accessToken || null;
      } finally {
        _spotifyRefreshPromise = null;
      }
    })();
    return _spotifyRefreshPromise;
  }

  function disconnectSpotifyAccount() {
    state.spotifyAuth = { clientId: (state.spotifyAuth && state.spotifyAuth.clientId) || "", accessToken: "", refreshToken: "", expiresAt: 0 };
    spotifyLiveState = {
      connected: false,
      isPlaying: false,
      shuffleState: false,
      volumePercent: 100,
      trackId: null,
      trackName: "",
      artistName: "",
      albumName: "",
      albumArt: "",
      progressMs: 0,
      durationMs: 0,
      lastSyncAt: 0,
      contextUri: "",
      playlistName: "",
      playlistArt: "",
      errorMsg: "",
      needsSetup: true,
    };
    scheduleSave();
    refreshAllSpotifyWidgets(false);
    showToast("Spotify bağlantısı kesildi");
  }

  function cleanSpotifyTokenString(raw) {
    if (!raw) return "";
    let s = String(raw).trim();
    if (/^bearer\s+/i.test(s)) s = s.replace(/^bearer\s+/i, "").trim();
    s = s.replace(/^["']+|["']+$/g, "").trim();
    return s;
  }

  async function resolveSpotifyContextMetadata(contextObj, item, token) {
    if (!contextObj || !contextObj.uri) {
      if (item && item.album) {
        spotifyLiveState.contextUri = item.album.uri || "";
        spotifyLiveState.playlistName = item.album.name || "";
        const aImgs = item.album.images || [];
        spotifyLiveState.playlistArt = (aImgs[aImgs.length - 1] && aImgs[aImgs.length - 1].url) || (aImgs[0] && aImgs[0].url) || spotifyLiveState.albumArt || "";
      } else {
        spotifyLiveState.contextUri = "";
        spotifyLiveState.playlistName = "";
        spotifyLiveState.playlistArt = "";
      }
      return;
    }

    const uri = contextObj.uri;
    spotifyLiveState.contextUri = uri;

    if (spotifyContextCache[uri]) {
      spotifyLiveState.playlistName = spotifyContextCache[uri].name || "";
      spotifyLiveState.playlistArt = spotifyContextCache[uri].art || spotifyLiveState.albumArt || "";
      return;
    }

    if (contextObj.type === "collection" || uri.endsWith(":collection")) {
      spotifyLiveState.playlistName = "Beğenilen Şarkılar";
      spotifyLiveState.playlistArt = spotifyLiveState.albumArt || "";
      spotifyContextCache[uri] = { name: "Beğenilen Şarkılar", art: "" };
      return;
    }

    if (contextObj.type === "album" && item && item.album) {
      const aImgs = item.album.images || [];
      const art = (aImgs[aImgs.length - 1] && aImgs[aImgs.length - 1].url) || (aImgs[0] && aImgs[0].url) || "";
      spotifyLiveState.playlistName = item.album.name || "Albüm";
      spotifyLiveState.playlistArt = art;
      spotifyContextCache[uri] = { name: spotifyLiveState.playlistName, art: art };
      return;
    }

    const href = contextObj.href || (uri.includes(":playlist:") ? "https://api.spotify.com/v1/playlists/" + uri.split(":").pop() : "");
    if (!href || !token) return;

    try {
      const res = await fetch(href + (href.includes("/playlists/") ? "?fields=name,images" : ""), {
        headers: { Authorization: "Bearer " + token },
      });
      if (!res.ok) return;
      const meta = await res.json();
      const name = (meta && meta.name) || "Çalma Listesi";
      const imgs = (meta && meta.images) || [];
      const art = (imgs[imgs.length - 1] && imgs[imgs.length - 1].url) || (imgs[0] && imgs[0].url) || spotifyLiveState.albumArt || "";
      spotifyContextCache[uri] = { name, art };
      if (spotifyLiveState.contextUri === uri) {
        spotifyLiveState.playlistName = name;
        spotifyLiveState.playlistArt = art;
        updateAllSpotifyWidgetDOMs();
      }
    } catch (e) { /* yoksay */ }
  }

  function applySpotifyPlaybackPayload(data, token) {
    const item = data && data.item;
    spotifyLiveState.connected = true;
    spotifyLiveState.needsSetup = false;
    spotifyLiveState.errorMsg = "";
    if (data && data.device && data.device.id) {
      spotifyLiveState.deviceId = data.device.id;
    }
    const incomingPlaying = !!(data && data.is_playing);
    spotifyLiveState.isPlaying = resolveSpotifyOptimistic("isPlaying", incomingPlaying);
    if (data && typeof data.shuffle_state === "boolean") {
      spotifyLiveState.shuffleState = resolveSpotifyOptimistic("shuffleState", data.shuffle_state);
    }
    if (!spotifyVolumeDragging && data && data.device && typeof data.device.volume_percent === "number") {
      spotifyLiveState.volumePercent = resolveSpotifyOptimistic("volumePercent", data.device.volume_percent, 2);
    }
    if (!spotifySeekDragging) {
      const incomingProg = (data && data.progress_ms) || 0;
      const resolvedProg = resolveSpotifyOptimistic("progressMs", incomingProg, 2500);
      spotifyLiveState.progressMs = resolvedProg;
      spotifyLiveState.lastSyncAt = Date.now();
    }
    if (item) {
      spotifyLiveState.trackId = item.id || null;
      spotifyLiveState.trackName = item.name || "Bilinmeyen Şarkı";
      if (Array.isArray(item.artists) && item.artists.length) {
        spotifyLiveState.artistName = item.artists.map((a) => a.name).join(", ");
      } else if (item.show && item.show.name) {
        spotifyLiveState.artistName = item.show.name;
      } else {
        spotifyLiveState.artistName = "";
      }
      spotifyLiveState.albumName = (item.album && item.album.name) || (item.show && item.show.name) || "";
      const imgs = (item.album && item.album.images) || (item.images) || (item.show && item.show.images) || [];
      spotifyLiveState.albumArt = (imgs[1] && imgs[1].url) || (imgs[0] && imgs[0].url) || "";
      spotifyLiveState.durationMs = item.duration_ms || 0;
    }
    resolveSpotifyContextMetadata(data && data.context, item, token);
  }

  async function fetchSpotifyRecentlyPlayedFallback(token) {
    try {
      const res = await fetch("https://api.spotify.com/v1/me/player/recently-played?limit=1", {
        headers: { Authorization: "Bearer " + token },
      });
      if (!res.ok) return false;
      const data = await res.json();
      const first = data && Array.isArray(data.items) && data.items[0];
      if (first && first.track) {
        applySpotifyPlaybackPayload({
          is_playing: false,
          progress_ms: 0,
          item: first.track,
        }, token);
        return true;
      }
    } catch (e) { /* yoksay */ }
    return false;
  }

  async function fetchSpotifyCurrentPlayback(force) {
    if (!force && document.hidden) return;
    const hasSpotifyWidget = (state.widgets || []).some((w) => w.type === "spotify" && !w.hidden);
    const inLockScreen = document.body.classList.contains("invisible-mode") || document.body.classList.contains("disconnecting");
    const inMobToday = !!(window.NHMobile && typeof window.NHMobile.isActive === "function" && window.NHMobile.isActive() && typeof window.NHMobile.getTab === "function" && window.NHMobile.getTab() === "today");
    const hasToken = !!(state.spotifyAuth && state.spotifyAuth.accessToken);
    if (!hasSpotifyWidget && !((inLockScreen || inMobToday) && hasToken)) return;
    let token = await refreshSpotifyAccessTokenIfNeeded();
    token = cleanSpotifyTokenString(token);
    if (!token) {
      spotifyLiveState.connected = false;
      spotifyLiveState.needsSetup = true;
      updateAllSpotifyWidgetDOMs();
      return;
    }
    if (spotifyPollBusy) return;
    spotifyPollBusy = true;
    const reqEpoch = spotifyCmdEpoch;
    try {
      // 1. Önce /me/player, boş dönerse /me/player/currently-playing dene
      let res = await fetch("https://api.spotify.com/v1/me/player?additional_types=track,episode", {
        headers: { Authorization: "Bearer " + token },
      });

      if (res.status === 204) {
        const resCur = await fetch("https://api.spotify.com/v1/me/player/currently-playing?additional_types=track,episode", {
          headers: { Authorization: "Bearer " + token },
        });
        if (resCur.status === 200) {
          res = resCur;
        }
      }

      // İstek havadayken kullanıcı yeni bir komut bastıysa bayat cevabı çöpe at
      if (reqEpoch !== spotifyCmdEpoch) return;

      if (res.status === 204) {
        spotifyLiveState.connected = true;
        spotifyLiveState.needsSetup = false;
        spotifyLiveState.isPlaying = resolveSpotifyOptimistic("isPlaying", false);
        spotifyLiveState.errorMsg = "";
        if (!spotifyLiveState.trackId) {
          const gotRecent = await fetchSpotifyRecentlyPlayedFallback(token);
          if (reqEpoch !== spotifyCmdEpoch) return;
          if (!gotRecent) {
            spotifyLiveState.trackName = "Aktif Spotify oturumu görünmüyor";
            spotifyLiveState.artistName = "Spotify açıkken şarkıyı duraklatıp tekrar başlatın (Gizli Oturum kapalı olmalı)";
          }
        }
        updateAllSpotifyWidgetDOMs();
        return;
      }

      if (res.status === 401) {
        let refreshed = null;
        if (state.spotifyAuth && state.spotifyAuth.refreshToken) {
          state.spotifyAuth.expiresAt = 0;
          refreshed = await refreshSpotifyAccessTokenIfNeeded();
        }
        if (!refreshed) {
          if (state.spotifyAuth) {
            state.spotifyAuth.accessToken = "";
            state.spotifyAuth.expiresAt = 0;
          }
          spotifyLiveState.connected = false;
          spotifyLiveState.needsSetup = true;
          spotifyLiveState.errorMsg = "Token süresi doldu veya geçersiz (401) — yeniden bağlanın";
          scheduleSave();
        }
        updateAllSpotifyWidgetDOMs();
        return;
      }

      if (res.status === 403) {
        spotifyLiveState.connected = true;
        spotifyLiveState.needsSetup = false;
        spotifyLiveState.trackName = "Spotify Yetki Hatası (403)";
        spotifyLiveState.artistName = "Token'da 'user-read-currently-playing' izni yok veya Developer Dashboard > Users kısmına e-postanız eklenmemiş";
        updateAllSpotifyWidgetDOMs();
        return;
      }

      if (!res.ok) {
        spotifyLiveState.trackName = "Spotify API Hatası (" + res.status + ")";
        spotifyLiveState.artistName = "Yenile tuşuna basın veya bağlantıyı kontrol edin";
        updateAllSpotifyWidgetDOMs();
        return;
      }

      const data = await res.json();
      if (reqEpoch !== spotifyCmdEpoch) return;
      applySpotifyPlaybackPayload(data, token);
      updateAllSpotifyWidgetDOMs();
    } catch (err) {
      updateAllSpotifyWidgetDOMs();
    } finally {
      spotifyPollBusy = false;
    }
  }

  async function sendSpotifyCommand(method, endpoint, opts) {
    let token = await refreshSpotifyAccessTokenIfNeeded();
    token = cleanSpotifyTokenString(token);
    if (!token) {
      showToast("Önce Spotify hesabınızı bağlayın");
      return false;
    }
    const followupMs = (opts && opts.followupMs != null) ? opts.followupMs : 950;
    let url = "https://api.spotify.com/v1/me/player" + endpoint;
    if (spotifyLiveState.deviceId && !endpoint.includes("device_id=")) {
      url += (url.includes("?") ? "&" : "?") + "device_id=" + encodeURIComponent(spotifyLiveState.deviceId);
    }
    try {
      let res = await fetch(url, {
        method: method,
        headers: { Authorization: "Bearer " + token },
      });
      // Kayıtlı device_id kapandıysa device_id olmadan bir kez daha dene
      if (res.status === 404 && spotifyLiveState.deviceId) {
        spotifyLiveState.deviceId = "";
        res = await fetch("https://api.spotify.com/v1/me/player" + endpoint, {
          method: method,
          headers: { Authorization: "Bearer " + token },
        });
      }
      if (res.status === 401) {
        if (state.spotifyAuth) { state.spotifyAuth.accessToken = ""; state.spotifyAuth.expiresAt = 0; }
        spotifyLiveState.connected = false;
        spotifyLiveState.needsSetup = true;
        spotifyLiveState.errorMsg = "Spotify oturumu sona erdi (401) — yeniden bağlanın";
        scheduleSave();
        updateAllSpotifyWidgetDOMs();
        showToast("Spotify oturumu sona erdi — yeniden bağlanın");
        return false;
      }
      if (res.status === 403) {
        showToast("Spotify uzaktan kontrol için Spotify Premium gereklidir");
        return false;
      }
      if (res.status === 404) {
        showToast("Aktif bir Spotify cihazı bulunamadı (Spotify'ı açıp bir şarkı başlatın)");
        return false;
      }
      const ok = res.ok || res.status === 204;
      if (ok && followupMs > 0) scheduleSpotifyFollowupPoll(followupMs);
      return ok;
    } catch (e) {
      showToast("Spotify bağlantı hatası");
      return false;
    }
  }

  function buildSpotifyHtml(w) {
    const hasToken = !!(state.spotifyAuth && state.spotifyAuth.accessToken);
    const clientIdVal = (state.spotifyAuth && state.spotifyAuth.clientId) || "";
    const redirUri = getSpotifyRedirectUri();
    const isFile = isFileProtocol();
    const plName = spotifyLiveState.playlistName || spotifyLiveState.albumName || "";
    const plArt = spotifyLiveState.playlistArt || spotifyLiveState.albumArt || "";
    const vol = spotifyLiveState.volumePercent != null ? spotifyLiveState.volumePercent : 100;
    const dur = Math.max(1, spotifyLiveState.durationMs || 100);
    const prog = Math.min(dur, Math.max(0, spotifyLiveState.progressMs || 0));
    const pct = ((prog / dur) * 100).toFixed(1);

    const spThemeId = normalizeSpotifyThemeId(w && w.spotifyTheme);
    const spThemeAttr = spThemeId !== "default"
      ? ' data-sp-theme="' + escapeHtml(spThemeId) + '"'
      : "";
    const spVinylAttr = (w && w.spotifyVinyl) ? ' data-sp-vinyl="1"' : "";
    return (
      '<div class="spotify-widget-content"' + spThemeAttr + spVinylAttr + '>' +
        '<div class="sp-backdrop-art" style="background-image:' + (spotifyLiveState.albumArt ? "url('" + escapeHtml(spotifyLiveState.albumArt) + "')" : "none") + ';"></div>' +
        '<div class="sp-backdrop-scrim"></div>' +
        '<div class="sp-setup-view" style="display:' + (hasToken ? "none" : "flex") + ';">' +
          '<div class="sp-setup-head">' +
            '<span class="sp-logo-badge">' + ICON.spotify + '</span>' +
            '<div>' +
              '<div class="sp-setup-title">Spotify Bağlantısı</div>' +
              '<div class="sp-setup-sub">Redirect URI: <code>' + escapeHtml(redirUri) + '</code></div>' +
            '</div>' +
          '</div>' +
          '<input type="text" class="sp-client-id-inp" placeholder="1. Spotify Client ID yapıştır..." value="' + escapeHtml(clientIdVal) + '">' +
          '<div class="sp-setup-actions">' +
            '<button type="button" class="sp-connect-oauth-btn">' + ICON.spotify + (isFile ? ' 1. Onay Sayfasını Aç' : ' Spotify ile Bağlan') + '</button>' +
          '</div>' +
          '<div class="sp-token-row">' +
            '<input type="text" class="sp-direct-token-inp" placeholder="' + (isFile ? "2. http://127.0.0.1:8888/callback?code=... yapıştır" : "Callback URL veya Token...") + '">' +
            '<button type="button" class="sp-save-token-btn">Bağla</button>' +
          '</div>' +
          '<div class="sp-error-msg" style="display:' + (spotifyLiveState.errorMsg ? "block" : "none") + ';">' + escapeHtml(spotifyLiveState.errorMsg || "") + '</div>' +
        '</div>' +
        '<div class="sp-player-view" style="display:' + (hasToken ? "flex" : "none") + ';">' +
          '<div class="sp-split-layout">' +
            '<div class="sp-cover-col">' +
              '<div class="sp-cover-wrap' + (spotifyLiveState.isPlaying ? " is-playing" : "") + '">' +
                '<img class="sp-cover-img" src="' + escapeHtml(spotifyLiveState.albumArt || "") + '" alt="" style="display:' + (spotifyLiveState.albumArt ? "block" : "none") + ';">' +
                '<div class="sp-cover-placeholder" style="display:' + (spotifyLiveState.albumArt ? "none" : "flex") + ';">' +
                  '<svg class="ico" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="sp-right-col">' +
              '<div class="sp-playlist-row">' +
                '<div class="sp-playlist-badge" style="display:' + (plName ? "inline-flex" : "none") + ';" title="' + escapeHtml(plName) + '">' +
                  '<img class="sp-playlist-thumb" src="' + escapeHtml(plArt) + '" alt="" style="display:' + (plArt ? "block" : "none") + ';">' +
                  '<span class="sp-playlist-thumb-ico" style="display:' + (plArt ? "none" : "inline-flex") + ';">' +
                    '<svg class="ico" viewBox="0 0 24 24"><path d="M3 18v-6a9 9 0 0118 0v6"/><path d="M21 19a2 2 0 01-2 2h-1a2 2 0 01-2-2v-3a2 2 0 012-2h3zM3 19a2 2 0 002 2h1a2 2 0 002-2v-3a2 2 0 00-2-2H3z"/></svg>' +
                  '</span>' +
                  '<span class="sp-playlist-title">' + escapeHtml(plName) + '</span>' +
                '</div>' +
                '<div class="sp-top-tools">' +
                  '<button type="button" class="sp-icon-btn sp-refresh-btn" title="Yenile"><svg class="ico" viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 11-2.12-9.36L23 10"/></svg></button>' +
                  '<button type="button" class="sp-icon-btn sp-compact-toggle' + (w.spotifyCompact ? " active" : "") + '" title="' + (w.spotifyCompact ? "Geniş görünüme geç" : "Kompakt görünüme geç") + '">' +
                    '<svg class="ico" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 12h18"/></svg>' +
                  '</button>' +
                '</div>' +
              '</div>' +
              '<div class="sp-meta">' +
                '<div class="sp-track-name" title="' + escapeHtml(spotifyLiveState.trackName || "Spotify Bekleniyor...") + '">' + escapeHtml(spotifyLiveState.trackName || "Spotify Bekleniyor...") + '</div>' +
                '<div class="sp-artist-name" title="' + escapeHtml(spotifyLiveState.artistName || "Bir şarkı başlatın") + '">' + escapeHtml(spotifyLiveState.artistName || "Bir şarkı başlatın") + '</div>' +
              '</div>' +
              '<div class="sp-controls-bar">' +
                '<button type="button" class="sp-nav-btn sp-prev-btn" title="Önceki Şarkı">' +
                  '<svg class="ico" viewBox="0 0 24 24"><path d="M11 12l9 6.5v-13L11 12zM2 12l9 6.5v-13L2 12z" fill="currentColor"/></svg>' +
                '</button>' +
                '<button type="button" class="sp-play-btn' + (spotifyLiveState.isPlaying ? " is-playing" : "") + '" title="' + (spotifyLiveState.isPlaying ? "Duraklat" : "Oynat") + '">' +
                  (spotifyLiveState.isPlaying
                    ? '<svg class="ico" viewBox="0 0 24 24"><rect x="5.5" y="4.5" width="4.5" height="15" rx="1.2" fill="currentColor"/><rect x="14" y="4.5" width="4.5" height="15" rx="1.2" fill="currentColor"/></svg>'
                    : '<svg class="ico" viewBox="0 0 24 24"><path d="M6.5 4.5v15l13-7.5-13-7.5z" fill="currentColor"/></svg>') +
                '</button>' +
                '<button type="button" class="sp-nav-btn sp-next-btn" title="Sonraki Şarkı">' +
                  '<svg class="ico" viewBox="0 0 24 24"><path d="M13 12L4 5.5v13L13 12zm9 0l-9-6.5v13L22 12z" fill="currentColor"/></svg>' +
                '</button>' +
              '</div>' +
              '<div class="sp-sliders-row">' +
                '<div class="sp-prog-inline">' +
                  '<span class="sp-time-cur">' + formatSpotifyTime(prog) + '</span>' +
                  '<div class="sp-progress-track-wrap">' +
                    '<div class="sp-progress-fill" style="width:' + pct + '%;"></div>' +
                    '<input type="range" class="sp-seek-slider" min="0" max="' + dur + '" value="' + prog + '">' +
                  '</div>' +
                  '<span class="sp-time-tot">' + formatSpotifyTime(spotifyLiveState.durationMs) + '</span>' +
                '</div>' +
                '<div class="sp-mini-actions">' +
                  '<button type="button" class="sp-icon-btn sp-shuffle-btn' + (spotifyLiveState.shuffleState ? " active" : "") + '" title="Karıştır (Shuffle)">' +
                    '<svg class="ico" viewBox="0 0 24 24"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>' +
                  '</button>' +
                  '<div class="sp-vol-wrap" title="Ses Seviyesi (%' + vol + ')">' +
                    '<button type="button" class="sp-icon-btn sp-vol-btn" title="Sesi Kapat / Aç">' +
                      '<svg class="ico" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 010 7.07"/></svg>' +
                    '</button>' +
                    '<div class="sp-vol-track-wrap">' +
                      '<div class="sp-vol-fill" style="width:' + vol + '%;"></div>' +
                      '<input type="range" class="sp-vol-slider" min="0" max="100" value="' + vol + '">' +
                    '</div>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function wireSpotifyWidget(el, w) {
    const wrap = el.querySelector(".spotify-widget-content");
    if (!wrap) return;
    applySpotifyThemeToEl(el, w && w.spotifyTheme, !!(w && w.spotifyVinyl));
    if (w.spotifyCompact) wrap.classList.add("is-compact");
    const compactBtn = wrap.querySelector(".sp-compact-toggle");
    if (compactBtn) {
      compactBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        w.spotifyCompact = !w.spotifyCompact;
        wrap.classList.toggle("is-compact", !!w.spotifyCompact);
        compactBtn.classList.toggle("active", !!w.spotifyCompact);
        compactBtn.title = w.spotifyCompact ? "Geniş görünüme geç" : "Kompakt görünüme geç";
        scheduleSave();
      });
    }
    const refreshBtn = wrap.querySelector(".sp-refresh-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        refreshBtn.classList.add("is-spinning");
        fetchSpotifyCurrentPlayback(true).finally(() => {
          setTimeout(() => refreshBtn.classList.remove("is-spinning"), 350);
        });
      });
    }
    // Sadece buton ve input'larda sürüklemeyi durdur; kartın boş/kapak/metin alanlarından sürüklenebilsin
    wrap.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button, input, a, label, code")) {
        e.stopPropagation();
      }
    });

    const clientIdInp = wrap.querySelector(".sp-client-id-inp");
    const oauthBtn = wrap.querySelector(".sp-connect-oauth-btn");
    const tokenInp = wrap.querySelector(".sp-direct-token-inp");
    const saveTokenBtn = wrap.querySelector(".sp-save-token-btn");

    if (oauthBtn) {
      oauthBtn.addEventListener("click", () => {
        const cid = clientIdInp ? clientIdInp.value.trim() : "";
        startSpotifyPKCEAuth(cid);
      });
    }
    if (saveTokenBtn && tokenInp) {
      const doSaveToken = async () => {
        const rawVal = tokenInp.value.trim();
        if (!rawVal) {
          showToast("Lütfen yönlendirilen adres çubuğu linkini veya Access Token yapıştırın");
          return;
        }
        const cid = clientIdInp ? clientIdInp.value.trim() : "";
        if (!state.spotifyAuth) state.spotifyAuth = {};
        if (cid) state.spotifyAuth.clientId = cid;

        // Eğer yapıştırılan metin ?code= içeren callback URL'si veya PKCE yetkilendirme koduysa:
        const hasVerifier = !!(state.spotifyAuth.pkceVerifier || (function () { try { return localStorage.getItem("nh_spotify_pkce_verifier"); } catch (e) { return ""; } })());
        if (rawVal.includes("code=") || (hasVerifier && !rawVal.startsWith("BQ"))) {
          await exchangeSpotifyCodeForToken(rawVal, cid);
          return;
        }

        // Aksi halde doğrudan Bearer Access Token olarak kaydet
        state.spotifyAuth.accessToken = cleanSpotifyTokenString(rawVal);
        state.spotifyAuth.expiresAt = Date.now() + 3600 * 1000;
        spotifyLiveState.errorMsg = "";
        scheduleSave();
        refreshAllSpotifyWidgets(true);
        showToast("Spotify Access Token kaydedildi");
      };
      saveTokenBtn.addEventListener("click", doSaveToken);
      tokenInp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); doSaveToken(); }
      });
    }

    const shuffleBtn = wrap.querySelector(".sp-shuffle-btn");
    const prevBtn = wrap.querySelector(".sp-prev-btn");
    const playBtn = wrap.querySelector(".sp-play-btn");
    const nextBtn = wrap.querySelector(".sp-next-btn");
    const seekSlider = wrap.querySelector(".sp-seek-slider");
    const progFill = wrap.querySelector(".sp-progress-fill");
    const curTimeEl = wrap.querySelector(".sp-time-cur");
    const volSlider = wrap.querySelector(".sp-vol-slider");
    const volFill = wrap.querySelector(".sp-vol-fill");
    const volBtn = wrap.querySelector(".sp-vol-btn");
    const volWrap = wrap.querySelector(".sp-vol-wrap");

    if (shuffleBtn) {
      shuffleBtn.addEventListener("click", async () => {
        const myEpoch = ++spotifyCmdEpoch;
        const nextShuffle = !spotifyLiveState.shuffleState;
        spotifyLiveState.shuffleState = nextShuffle;
        lockSpotifyOptimistic("shuffleState", nextShuffle, 2600);
        updateAllSpotifyWidgetDOMs();
        const ok = await sendSpotifyCommand("PUT", "/shuffle?state=" + (nextShuffle ? "true" : "false"), { followupMs: 1000 });
        if (!ok && myEpoch === spotifyCmdEpoch) {
          spotifyOptimistic.shuffleState = null;
          spotifyLiveState.shuffleState = !nextShuffle;
          updateAllSpotifyWidgetDOMs();
        }
      });
    }
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        spotifyCmdEpoch++;
        spotifyLiveState.isPlaying = true;
        spotifyLiveState.progressMs = 0;
        spotifyLiveState.lastSyncAt = Date.now();
        lockSpotifyOptimistic("isPlaying", true, 1800);
        lockSpotifyOptimistic("progressMs", 0, 1200);
        updateAllSpotifyWidgetDOMs();
        sendSpotifyCommand("POST", "/previous", { followupMs: 450 });
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        spotifyCmdEpoch++;
        spotifyLiveState.isPlaying = true;
        spotifyLiveState.progressMs = 0;
        spotifyLiveState.lastSyncAt = Date.now();
        lockSpotifyOptimistic("isPlaying", true, 1800);
        lockSpotifyOptimistic("progressMs", 0, 1200);
        updateAllSpotifyWidgetDOMs();
        sendSpotifyCommand("POST", "/next", { followupMs: 450 });
      });
    }
    if (playBtn) {
      playBtn.addEventListener("click", async () => {
        const myEpoch = ++spotifyCmdEpoch;
        const wasPlaying = spotifyLiveState.isPlaying;
        const nextPlaying = !wasPlaying;
        const snapProg = getLiveSpotifyProgressMs();
        spotifyLiveState.progressMs = snapProg;
        spotifyLiveState.isPlaying = nextPlaying;
        spotifyLiveState.lastSyncAt = Date.now();
        lockSpotifyOptimistic("isPlaying", nextPlaying, 2800);
        lockSpotifyOptimistic("progressMs", snapProg, 1800);
        updateAllSpotifyWidgetDOMs();
        const ok = await sendSpotifyCommand("PUT", nextPlaying ? "/play" : "/pause", { followupMs: 1100 });
        if (!ok && myEpoch === spotifyCmdEpoch) {
          spotifyOptimistic.isPlaying = null;
          spotifyLiveState.isPlaying = wasPlaying;
          spotifyLiveState.lastSyncAt = Date.now();
          updateAllSpotifyWidgetDOMs();
        }
      });
    }
    if (seekSlider) {
      seekSlider.addEventListener("pointerdown", () => { spotifySeekDragging = true; });
      seekSlider.addEventListener("input", () => {
        const val = parseInt(seekSlider.value, 10) || 0;
        const max = Math.max(1, parseInt(seekSlider.max, 10) || 100);
        if (curTimeEl) curTimeEl.textContent = formatSpotifyTime(val);
        if (progFill) progFill.style.width = Math.min(100, Math.max(0, (val / max) * 100)).toFixed(1) + "%";
      });
      const finishSeek = async () => {
        spotifySeekDragging = false;
        spotifyCmdEpoch++;
        const posMs = parseInt(seekSlider.value, 10) || 0;
        spotifyLiveState.progressMs = posMs;
        spotifyLiveState.lastSyncAt = Date.now();
        lockSpotifyOptimistic("progressMs", posMs, 2400);
        updateAllSpotifyWidgetDOMs();
        await sendSpotifyCommand("PUT", "/seek?position_ms=" + posMs, { followupMs: 900 });
      };
      seekSlider.addEventListener("change", finishSeek);
    }

    if (volSlider) {
      volSlider.addEventListener("pointerdown", () => { spotifyVolumeDragging = true; });
      volSlider.addEventListener("input", () => {
        const v = Math.max(0, Math.min(100, parseInt(volSlider.value, 10) || 0));
        spotifyLiveState.volumePercent = v;
        if (volFill) volFill.style.width = v + "%";
        if (volWrap) volWrap.title = "Ses Seviyesi (%" + v + ")";
      });
      const finishVolume = async () => {
        spotifyVolumeDragging = false;
        spotifyCmdEpoch++;
        const v = Math.max(0, Math.min(100, parseInt(volSlider.value, 10) || 0));
        spotifyLiveState.volumePercent = v;
        lockSpotifyOptimistic("volumePercent", v, 2400);
        updateAllSpotifyWidgetDOMs();
        await sendSpotifyCommand("PUT", "/volume?volume_percent=" + v, { followupMs: 1100 });
      };
      volSlider.addEventListener("change", finishVolume);
    }

    if (volBtn) {
      volBtn.addEventListener("click", async () => {
        spotifyCmdEpoch++;
        const curV = spotifyLiveState.volumePercent != null ? spotifyLiveState.volumePercent : 100;
        let nextV;
        if (curV > 0) {
          spotifyLiveState._prevVol = curV;
          nextV = 0;
        } else {
          nextV = spotifyLiveState._prevVol || 70;
        }
        spotifyLiveState.volumePercent = nextV;
        lockSpotifyOptimistic("volumePercent", nextV, 2400);
        updateAllSpotifyWidgetDOMs();
        await sendSpotifyCommand("PUT", "/volume?volume_percent=" + nextV, { followupMs: 1100 });
      });
    }

    fetchSpotifyCurrentPlayback();
  }

  function updateAllSpotifyWidgetDOMs() {
    const hasToken = !!(state.spotifyAuth && state.spotifyAuth.accessToken);
    let liveProgress = spotifyLiveState.progressMs || 0;
    if (spotifyLiveState.isPlaying && spotifyLiveState.lastSyncAt) {
      liveProgress = Math.min(
        spotifyLiveState.durationMs || liveProgress,
        liveProgress + (Date.now() - spotifyLiveState.lastSyncAt)
      );
    }
    const plName = spotifyLiveState.playlistName || spotifyLiveState.albumName || "";
    const plArt = spotifyLiveState.playlistArt || spotifyLiveState.albumArt || "";
    const vol = spotifyLiveState.volumePercent != null ? spotifyLiveState.volumePercent : 100;
    const dur = Math.max(1, spotifyLiveState.durationMs || 100);
    const clampedProg = Math.min(dur, Math.max(0, liveProgress));
    const pct = ((clampedProg / dur) * 100).toFixed(1);

    document.querySelectorAll('.widget[data-type="spotify"]').forEach((el) => {
      el.classList.toggle("sp-is-playing", !!(hasToken && spotifyLiveState.isPlaying));
      el.classList.toggle("sp-needs-setup", !hasToken);
      const setupView = el.querySelector(".sp-setup-view");
      const playerView = el.querySelector(".sp-player-view");
      if (setupView) setupView.style.display = hasToken ? "none" : "flex";
      if (playerView) playerView.style.display = hasToken ? "flex" : "none";
      const errEl = el.querySelector(".sp-error-msg");
      if (errEl) {
        errEl.textContent = spotifyLiveState.errorMsg || "";
        errEl.style.display = spotifyLiveState.errorMsg ? "block" : "none";
      }
      if (!hasToken) return;

      const coverWrap = el.querySelector(".sp-cover-wrap");
      if (coverWrap) coverWrap.classList.toggle("is-playing", !!spotifyLiveState.isPlaying);
      const backdropArt = el.querySelector(".sp-backdrop-art");
      if (backdropArt) {
        const nextBg = spotifyLiveState.albumArt ? 'url("' + spotifyLiveState.albumArt + '")' : "none";
        if (backdropArt.style.backgroundImage !== nextBg) {
          backdropArt.style.backgroundImage = nextBg;
        }
      }
      const coverImg = el.querySelector(".sp-cover-img");
      const coverPh = el.querySelector(".sp-cover-placeholder");
      if (coverImg && coverPh) {
        if (spotifyLiveState.albumArt) {
          if (coverImg.getAttribute("src") !== spotifyLiveState.albumArt) {
            coverImg.src = spotifyLiveState.albumArt;
          }
          coverImg.style.display = "block";
          coverPh.style.display = "none";
        } else {
          coverImg.style.display = "none";
          coverPh.style.display = "flex";
        }
      }

      const trackEl = el.querySelector(".sp-track-name");
      const artistEl = el.querySelector(".sp-artist-name");
      if (trackEl) {
        trackEl.textContent = spotifyLiveState.trackName || "Spotify Bekleniyor...";
        trackEl.title = trackEl.textContent;
      }
      if (artistEl) {
        artistEl.textContent = spotifyLiveState.artistName || "Bir şarkı başlatın";
        artistEl.title = artistEl.textContent;
      }

      const plBadge = el.querySelector(".sp-playlist-badge");
      const plThumb = el.querySelector(".sp-playlist-thumb");
      const plThumbIco = el.querySelector(".sp-playlist-thumb-ico");
      const plTitle = el.querySelector(".sp-playlist-title");
      if (plBadge) {
        plBadge.style.display = plName ? "inline-flex" : "none";
        plBadge.title = plName;
      }
      if (plTitle) plTitle.textContent = plName;
      if (plThumb && plThumbIco) {
        if (plArt) {
          if (plThumb.getAttribute("src") !== plArt) plThumb.src = plArt;
          plThumb.style.display = "block";
          plThumbIco.style.display = "none";
        } else {
          plThumb.style.display = "none";
          plThumbIco.style.display = "inline-flex";
        }
      }

      const shuffleBtn = el.querySelector(".sp-shuffle-btn");
      if (shuffleBtn) {
        shuffleBtn.classList.toggle("active", !!spotifyLiveState.shuffleState);
      }

      const playBtn = el.querySelector(".sp-play-btn");
      if (playBtn) {
        const playKey = spotifyLiveState.isPlaying ? "1" : "0";
        playBtn.classList.toggle("is-playing", !!spotifyLiveState.isPlaying);
        playBtn.title = spotifyLiveState.isPlaying ? "Duraklat" : "Oynat";
        if (playBtn.dataset.spPlayState !== playKey) {
          playBtn.dataset.spPlayState = playKey;
          playBtn.innerHTML = spotifyLiveState.isPlaying
            ? '<svg class="ico" viewBox="0 0 24 24"><rect x="5.5" y="4.5" width="4.5" height="15" rx="1.2" fill="currentColor"/><rect x="14" y="4.5" width="4.5" height="15" rx="1.2" fill="currentColor"/></svg>'
            : '<svg class="ico" viewBox="0 0 24 24"><path d="M6.5 4.5v15l13-7.5-13-7.5z" fill="currentColor"/></svg>';
        }
      }

      if (!spotifySeekDragging) {
        const curEl = el.querySelector(".sp-time-cur");
        const totEl = el.querySelector(".sp-time-tot");
        const slider = el.querySelector(".sp-seek-slider");
        const pFill = el.querySelector(".sp-progress-fill");
        if (curEl) curEl.textContent = formatSpotifyTime(clampedProg);
        if (totEl) totEl.textContent = formatSpotifyTime(spotifyLiveState.durationMs);
        if (pFill) pFill.style.width = pct + "%";
        if (slider) {
          slider.max = String(dur);
          slider.value = String(Math.floor(clampedProg));
        }
      }

      if (!spotifyVolumeDragging) {
        const vSlider = el.querySelector(".sp-vol-slider");
        const vFill = el.querySelector(".sp-vol-fill");
        const vWrap = el.querySelector(".sp-vol-wrap");
        if (vSlider) vSlider.value = String(vol);
        if (vFill) vFill.style.width = vol + "%";
        if (vWrap) vWrap.title = "Ses Seviyesi (%" + vol + ")";
      }
    });

    updateLockScreenSpotifyDOM(hasToken, clampedProg, dur, pct, plName, plArt, vol);
  }

  let lockSpotifyWired = false;
  function ensureLockScreenSpotifyBuilt() {
    const lockEl = document.getElementById("lock-spotify-player");
    if (!lockEl) return null;
    if (lockSpotifyWired && lockEl.querySelector(".lsp-shell")) return lockEl;
    lockSpotifyWired = true;

    const plName = spotifyLiveState.playlistName || spotifyLiveState.albumName || "";
    const plArt = spotifyLiveState.playlistArt || spotifyLiveState.albumArt || "";
    const vol = spotifyLiveState.volumePercent != null ? spotifyLiveState.volumePercent : 100;
    const dur = Math.max(1, spotifyLiveState.durationMs || 100);
    const prog = Math.min(dur, Math.max(0, spotifyLiveState.progressMs || 0));
    const pct = ((prog / dur) * 100).toFixed(1);

    lockEl.innerHTML =
      '<div class="lsp-shell spotify-widget-content">' +
        '<div class="lsp-hud-head">' +
          '<span class="lsp-hud-tag">[AUDIO // STREAM_LINK]</span>' +
          '<div class="sp-playlist-badge lsp-pl-badge" style="display:' + (plName ? "inline-flex" : "none") + ';" title="' + escapeHtml(plName) + '">' +
            '<img class="sp-playlist-thumb" src="' + escapeHtml(plArt) + '" alt="" style="display:' + (plArt ? "block" : "none") + ';">' +
            '<span class="sp-playlist-thumb-ico" style="display:' + (plArt ? "none" : "inline-flex") + ';">' + ICON.spotify + '</span>' +
            '<span class="sp-playlist-title">' + escapeHtml(plName) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="lsp-main-row">' +
          '<div class="sp-cover-wrap lsp-cover' + (spotifyLiveState.isPlaying ? " is-playing" : "") + '">' +
            '<img class="sp-cover-img" src="' + escapeHtml(spotifyLiveState.albumArt || "") + '" alt="" style="display:' + (spotifyLiveState.albumArt ? "block" : "none") + ';">' +
            '<div class="sp-cover-placeholder" style="display:' + (spotifyLiveState.albumArt ? "none" : "flex") + ';">' + ICON.spotify + '</div>' +
          '</div>' +
          '<div class="lsp-info-col">' +
            '<div class="sp-track-name lsp-track">' + escapeHtml(spotifyLiveState.trackName || "Spotify") + '</div>' +
            '<div class="sp-artist-name lsp-artist">' + escapeHtml(spotifyLiveState.artistName || "") + '</div>' +
            '<div class="lsp-inline-progress">' +
              '<span class="sp-time-cur">' + formatSpotifyTime(prog) + '</span>' +
              '<div class="sp-progress-track-wrap lsp-track-bar">' +
                '<div class="sp-progress-fill" style="width:' + pct + '%;"></div>' +
                '<input type="range" class="sp-seek-slider" min="0" max="' + dur + '" value="' + prog + '">' +
              '</div>' +
              '<span class="sp-time-tot">' + formatSpotifyTime(spotifyLiveState.durationMs) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="lsp-controls-row">' +
          '<button type="button" class="sp-icon-btn sp-shuffle-btn' + (spotifyLiveState.shuffleState ? " active" : "") + '" title="Karıştır (Shuffle)">' +
            '<svg class="ico" viewBox="0 0 24 24"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>' +
          '</button>' +
          '<div class="lsp-center-btns">' +
            '<button type="button" class="sp-nav-btn sp-prev-btn" title="Önceki Şarkı">' +
              '<svg class="ico" viewBox="0 0 24 24"><path d="M19 20L9 12l10-8v16z" fill="currentColor"/><line x1="5" y1="19" x2="5" y2="5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
            '</button>' +
            '<button type="button" class="sp-play-btn lsp-play-btn' + (spotifyLiveState.isPlaying ? " is-playing" : "") + '" title="' + (spotifyLiveState.isPlaying ? "Duraklat" : "Oynat") + '">' +
              (spotifyLiveState.isPlaying
                ? '<svg class="ico" viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>'
                : '<svg class="ico" viewBox="0 0 24 24"><path d="M7 5.5v13l11-6.5-11-6.5z" fill="currentColor"/></svg>') +
            '</button>' +
            '<button type="button" class="sp-nav-btn sp-next-btn" title="Sonraki Şarkı">' +
              '<svg class="ico" viewBox="0 0 24 24"><path d="M5 4l10 8-10 8V4z" fill="currentColor"/><line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="sp-vol-wrap lsp-vol-wrap" title="Ses Seviyesi (%' + vol + ')">' +
            '<button type="button" class="sp-icon-btn sp-vol-btn" title="Sesi Kapat / Aç">' +
              '<svg class="ico" viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 010 7.07"/></svg>' +
            '</button>' +
            '<div class="sp-vol-track-wrap lsp-vol-bar">' +
              '<div class="sp-vol-fill" style="width:' + vol + '%;"></div>' +
              '<input type="range" class="sp-vol-slider" min="0" max="100" value="' + vol + '">' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    // Kilit ekranında tıklamaların kilit ekranından çıkışı tetiklememesini sağla
    ["pointerdown", "mousedown", "click", "touchstart"].forEach((evt) => {
      lockEl.addEventListener(evt, (e) => e.stopPropagation());
    });

    wireSpotifyWidget(lockEl, { id: "lock-spotify", type: "spotify" });
    return lockEl;
  }

  function updateLockScreenSpotifyDOM(hasToken, clampedProg, dur, pct, plName, plArt, vol) {
    const lockEl = document.getElementById("lock-spotify-player");
    if (!lockEl) return;
    if (!hasToken) {
      lockEl.hidden = true;
      return;
    }
    ensureLockScreenSpotifyBuilt();
    lockEl.hidden = false;
    lockEl.classList.toggle("sp-is-playing", !!spotifyLiveState.isPlaying);
    const lockShell = lockEl.querySelector(".spotify-widget-content");
    if (lockShell) {
      const lockTheme = (state && state.spotifyLockTheme) || "default";
      applySpotifyThemeToEl(lockShell, lockTheme, !!(state && state.spotifyLockVinyl));
    }

    const coverWrap = lockEl.querySelector(".sp-cover-wrap");
    if (coverWrap) coverWrap.classList.toggle("is-playing", !!spotifyLiveState.isPlaying);
    const backdropArt = lockEl.querySelector(".sp-backdrop-art");
    if (backdropArt) {
      const nextBg = spotifyLiveState.albumArt ? 'url("' + spotifyLiveState.albumArt + '")' : "none";
      if (backdropArt.style.backgroundImage !== nextBg) backdropArt.style.backgroundImage = nextBg;
    }
    const coverImg = lockEl.querySelector(".sp-cover-img");
    const coverPh = lockEl.querySelector(".sp-cover-placeholder");
    if (coverImg && coverPh) {
      if (spotifyLiveState.albumArt) {
        if (coverImg.getAttribute("src") !== spotifyLiveState.albumArt) coverImg.src = spotifyLiveState.albumArt;
        coverImg.style.display = "block";
        coverPh.style.display = "none";
      } else {
        coverImg.style.display = "none";
        coverPh.style.display = "flex";
      }
    }
    const trackEl = lockEl.querySelector(".sp-track-name");
    const artistEl = lockEl.querySelector(".sp-artist-name");
    if (trackEl) trackEl.textContent = spotifyLiveState.trackName || "Spotify Bekleniyor...";
    if (artistEl) artistEl.textContent = spotifyLiveState.artistName || "Bir şarkı başlatın";

    const plBadge = lockEl.querySelector(".sp-playlist-badge");
    const plThumb = lockEl.querySelector(".sp-playlist-thumb");
    const plThumbIco = lockEl.querySelector(".sp-playlist-thumb-ico");
    const plTitle = lockEl.querySelector(".sp-playlist-title");
    if (plBadge) plBadge.style.display = plName ? "inline-flex" : "none";
    if (plTitle) plTitle.textContent = plName;
    if (plThumb && plThumbIco) {
      if (plArt) {
        if (plThumb.getAttribute("src") !== plArt) plThumb.src = plArt;
        plThumb.style.display = "block";
        plThumbIco.style.display = "none";
      } else {
        plThumb.style.display = "none";
        plThumbIco.style.display = "inline-flex";
      }
    }

    const shuffleBtn = lockEl.querySelector(".sp-shuffle-btn");
    if (shuffleBtn) shuffleBtn.classList.toggle("active", !!spotifyLiveState.shuffleState);

    const playBtn = lockEl.querySelector(".sp-play-btn");
    if (playBtn) {
      const playKey = spotifyLiveState.isPlaying ? "1" : "0";
      playBtn.classList.toggle("is-playing", !!spotifyLiveState.isPlaying);
      if (playBtn.dataset.spPlayState !== playKey) {
        playBtn.dataset.spPlayState = playKey;
        playBtn.innerHTML = spotifyLiveState.isPlaying
          ? '<svg class="ico" viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>'
          : '<svg class="ico" viewBox="0 0 24 24"><path d="M7 5.5v13l11-6.5-11-6.5z" fill="currentColor"/></svg>';
      }
    }

    if (!spotifySeekDragging) {
      const curEl = lockEl.querySelector(".sp-time-cur");
      const totEl = lockEl.querySelector(".sp-time-tot");
      const slider = lockEl.querySelector(".sp-seek-slider");
      const pFill = lockEl.querySelector(".sp-progress-fill");
      if (curEl) curEl.textContent = formatSpotifyTime(clampedProg);
      if (totEl) totEl.textContent = formatSpotifyTime(spotifyLiveState.durationMs);
      if (pFill) pFill.style.width = pct + "%";
      if (slider) {
        slider.max = String(dur);
        slider.value = String(Math.floor(clampedProg));
      }
    }

    if (!spotifyVolumeDragging) {
      const vSlider = lockEl.querySelector(".sp-vol-slider");
      const vFill = lockEl.querySelector(".sp-vol-fill");
      const vWrap = lockEl.querySelector(".sp-vol-wrap");
      if (vSlider) vSlider.value = String(vol);
      if (vFill) vFill.style.width = vol + "%";
      if (vWrap) vWrap.title = "Ses Seviyesi (%" + vol + ")";
    }
  }

  function refreshAllSpotifyWidgets(fetchNow) {
    document.querySelectorAll('.widget[data-type="spotify"]').forEach((el) => {
      const w = getWidgetById(el.dataset.id);
      if (!w) return;
      const content = el.querySelector(".spotify-widget-content");
      if (content) {
        content.outerHTML = buildSpotifyHtml(w);
        wireSpotifyWidget(el, w);
      }
    });
    if (fetchNow) fetchSpotifyCurrentPlayback();
  }

  let spotifyPollTickCounter = 0;
  let _isStandaloneOsw = false;
  try {
    _isStandaloneOsw = !!(window.__PANTHEON_OS_WIDGET__ || new URLSearchParams(window.location.search || "").get("osWidget"));
  } catch (_) {}
  if (!_isStandaloneOsw) {
    setInterval(() => {
      checkNoteRemindersTick();
      spotifyPollTickCounter++;
      if (spotifyPollTickCounter % 4 === 0) {
        fetchSpotifyCurrentPlayback();
      } else {
        updateAllSpotifyWidgetDOMs();
      }
      state.widgets.forEach((w) => {
        const el = !w.hidden ? getWidgetEl(w.id) : null;
        if (w.type === "clock") updateClockDisplay(el, w);
        if (!el) return;
        if (w.type === "countdown") updateCountdownDisplay(el, w);
        if (w.type === "timepie") updateTimePieLiveIndicator(el);
      });
    }, 1000);
  }


  window.NHSpotify = {
    THEMES: SPOTIFY_THEMES,
    getThemes: getSpotifyThemes,
    registerTheme: registerSpotifyTheme,
    applyThemeToEl: applySpotifyThemeToEl,
    getLiveState: () => spotifyLiveState,
    getCmdEpoch: () => spotifyCmdEpoch,
    applyPayload: applySpotifyPlaybackPayload,
    lockOptimistic: lockSpotifyOptimistic,
  };

if (window.NHWidgets) NHWidgets.register("spotify", { buildHtml: buildSpotifyHtml, wire: wireSpotifyWidget });
