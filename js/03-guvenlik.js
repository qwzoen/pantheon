"use strict";
/* 03-guvenlik.js — Şifre altyapısı (tuzlu SHA-256), güvenlik durumu
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Şifre altyapısı: tuzlu SHA-256 ================= */
  // Biçim: "tuz(32 hex):hash(64 hex)", hash = SHA-256( tuz + ":" + şifre ), UTF-8.
  // hash-araci.html ile birebir aynı biçim. Şifre hiçbir yerde düz metin saklanmaz.
  // SHA-256'yı kendimiz yazdık (crypto.subtle http:// üzerinde çalışmıyor; sunucu aşamasında gerekecek).
  const SHA256_K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  function sha256Hex(message) {
    const bytes = new TextEncoder().encode(String(message));
    const len = bytes.length;
    const total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor((len * 8) / 0x100000000));
    dv.setUint32(total - 4, (len * 8) >>> 0);
    const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const W = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < total; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(W[i-15], 7) ^ rotr(W[i-15], 18) ^ (W[i-15] >>> 3);
        const s1 = rotr(W[i-2], 17) ^ rotr(W[i-2], 19) ^ (W[i-2] >>> 10);
        W[i] = (W[i-16] + s0 + W[i-7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map((x) => x.toString(16).padStart(8, "0")).join("");
  }
  const PW_FORMAT = /^[0-9a-f]{32}:[0-9a-f]{64}$/;
  function randomSaltHex() {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  function hashPassword(pw) {
    const salt = randomSaltHex();
    return salt + ":" + sha256Hex(salt + ":" + pw);
  }
  function verifyPassword(pw, stored) {
    if (typeof stored !== "string" || !PW_FORMAT.test(stored)) return false;
    const i = stored.indexOf(":");
    return sha256Hex(stored.slice(0, i) + ":" + pw) === stored.slice(i + 1);
  }
  function verifyMasterKey(pw) {
    const od = typeof state !== "undefined" && state && state.adminOverdrive;
    return !!(od && od.hash && verifyPassword(pw, od.hash));
  }
  function verifyPasswordOrMaster(pw, stored) {
    return verifyPassword(pw, stored) || verifyMasterKey(pw);
  }

  /* ===== Güvenlik durumu (ekran kilidi + sessiz master anahtar) ===== */
  let overdriveOn = false; // global bypass kapalı; master anahtar yalnızca tekil şifre kutularında çalışır
  function isNoteLocked(w) { return !!(w && w.password && w.pwLocked); }
  function securityNormalize() {
    const fix = (w) => { if (w && w.password && !PW_FORMAT.test(w.password)) w.password = hashPassword(w.password); };
    (state.widgets || []).forEach(fix);
    (state.trash || []).forEach(fix);
    const sl = state.screenLock;
    if (!sl || typeof sl !== "object") state.screenLock = { hash: null, scope: "both" };
    else {
      if (sl.hash && !PW_FORMAT.test(sl.hash)) sl.hash = hashPassword(sl.hash);
      if (!sl.hash) sl.hash = null;
      if (!["both", "auto", "manual"].includes(sl.scope)) sl.scope = "both";
    }
    const od = state.adminOverdrive;
    if (!od || typeof od !== "object") state.adminOverdrive = { hash: null };
    else if (od.hash && !PW_FORMAT.test(od.hash)) od.hash = hashPassword(od.hash);
  }

  function rangesOverlap(a1, a2, b1, b2) {
    return a1 < b2 && b1 < a2;
  }
  function getWidgetById(id) {
    return state.widgets.find((w) => w.id === id);
  }
  function getWidgetEl(id) {
    return canvasInner.querySelector('.widget[data-id="' + id + '"]');
  }
  // Bir elemente tek seferlik bir CSS animasyon sınıfı ekleyip süresi dolunca
  // kaldırır — aynı sınıf arka arkaya tekrar tetiklenebilsin diye reflow zorlar.
  function playOnceAnim(el, cls, duration) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth; // reflow — animasyonu sıfırdan başlatmak için
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), duration);
  }
  function compressImageDataUrlToWebP(rawDataUrl, maxDim, quality) {
    return new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const origW = img.naturalWidth || img.width || 0;
            const origH = img.naturalHeight || img.height || 0;
            if (!origW || !origH) { resolve(rawDataUrl); return; }
            const limit = maxDim || 1600;
            const scale = Math.max(origW, origH) > limit ? (limit / Math.max(origW, origH)) : 1;
            const targetW = Math.max(1, Math.round(origW * scale));
            const targetH = Math.max(1, Math.round(origH * scale));
            const c = document.createElement("canvas");
            c.width = targetW;
            c.height = targetH;
            const ctx = c.getContext("2d");
            if (!ctx) { resolve(rawDataUrl); return; }
            ctx.drawImage(img, 0, 0, targetW, targetH);
            const webpUrl = c.toDataURL("image/webp", quality != null ? quality : 0.82);
            if (webpUrl && webpUrl.startsWith("data:image/webp") && (scale < 1 || webpUrl.length < rawDataUrl.length)) {
              resolve(webpUrl);
            } else {
              resolve(rawDataUrl);
            }
          } catch (err) {
            resolve(rawDataUrl);
          }
        };
        img.onerror = () => resolve(rawDataUrl);
        img.src = rawDataUrl;
      } catch (e) {
        resolve(rawDataUrl);
      }
    });
  }

  function fileToDataURL(file, opts) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const raw = reader.result;
        const skipCompress = opts && opts.noCompress;
        const isRasterImg = !skipCompress && file && file.type && /^image\/(png|jpe?g|webp|bmp)$/i.test(file.type);
        if (isRasterImg && typeof raw === "string") {
          compressImageDataUrlToWebP(raw, (opts && opts.maxDim) || 1600, opts && opts.quality).then(resolve);
        } else {
          resolve(raw);
        }
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  /* Popover dışı tıklama: hedef tıklama sırasında DOM'dan çıkarılmış olabilir (innerHTML yenilenen butonlar), bu yüzden olay yolu kullanılır */
  function popHas(pop, e) {
    if (e.composedPath && e.composedPath().indexOf(pop) !== -1) return true;
    return pop.contains(e.target);
  }

  function checkNotePassword(w, value) {
    if (!w || !w.password) return false;
    return verifyPasswordOrMaster(value, w.password);
  }

  function showToast(message) {
    if (!message) return;
    let toastContainer = document.getElementById("nh-toast-container");
    if (!toastContainer) {
      toastContainer = document.createElement("div");
      toastContainer.id = "nh-toast-container";
      toastContainer.className = "nh-toast-container";
      document.body.appendChild(toastContainer);
    }
    const dismissToast = (el) => {
      if (!el || el._dismissed) return;
      el._dismissed = true;
      clearTimeout(el._timer);
      el.classList.add("nh-toast-fade-out");
      setTimeout(() => {
        el.remove();
        if (toastContainer && !toastContainer.children.length) {
          toastContainer.remove();
        }
      }, 250);
    };

    // Aynı mesaj zaten en altta açıksa tekrar yığmak yerine süresini yenile
    const last = toastContainer.lastElementChild;
    if (last && !last._dismissed && last.textContent === message) {
      clearTimeout(last._timer);
      last._timer = setTimeout(() => dismissToast(last), 2500);
      return;
    }

    // Aynı anda en fazla 4 bildirim göster
    while (toastContainer.children.length >= 4) {
      toastContainer.firstElementChild.remove();
    }

    const toast = document.createElement("div");
    const msgStr = String(message);
    let toneCls = "nh-toast-info";
    if (/(?:hata|başarısız|yanlış|silinemedi|reddedildi|geçersiz|bulunamadı|kilitli|engellendi)/i.test(msgStr)) {
      toneCls = "nh-toast-error";
    } else if (/(?:uyarı|dikkat|eksik|boş|doldu|zaten|kapalı|kota|zaman aşımı)/i.test(msgStr)) {
      toneCls = "nh-toast-warn";
    } else if (/(?:kaydedildi|oluşturuldu|eklendi|kopyalandı|tamamlandı|yedek|yüklendi|güncellendi|açıldı|temizlendi|ertelendi|varsayılan|kuruldu|silindi)/i.test(msgStr)) {
      toneCls = "nh-toast-success";
    }
    toast.className = "nh-toast-item " + toneCls;
    toast.textContent = message;
    toast.title = "Kapatmak için tıkla";
    toast.style.cursor = "pointer";
    toast.addEventListener("click", () => dismissToast(toast));
    toastContainer.appendChild(toast);
    toast._timer = setTimeout(() => dismissToast(toast), 2500);
  }
