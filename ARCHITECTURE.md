# Pantheon — Mimari & Geliştirme Kuralları (`ARCHITECTURE.md`)

Bu dosya, projede çalışan geliştiriciler ve yapay zekâ modelleri için **kesin sınırları, state/kayıt kontratını, modüler genişletme noktalarını ve doğrulama kurallarını** tanımlar.

---

## 1. Altın Kurallar (Kırılmayı Önleme Sözleşmesi)

1. **Tasarım ↔ Mantık Tam Ayrımı:**
   - **JS dosyaları** yalnızca durum (state), veri, olaylar ve DOM yapısını yönetir; tema rengi veya tema özelinde inline stil basmaz (kullanıcı özel rengi hariç).
   - **Tema CSS dosyaları (`css/02-*` – `css/09-*`)** yalnızca `@layer themes` içinde çalışır; yerleşim kıracak (`display`, `position`, `z-index`, `overflow`) genel kurallar yazmaz.
   - **Önemli gerçek sınıf adları:** Sürükleme sırasında `.dragging` (ve `body.is-widget-dragging`), boyutlandırmada `.is-resizing`, widget başlığında `.widget-titlebar`, arka plan katmanında `.widget-bg-layer`, üst çubuklarda `#page-switcher` ve `#control-panel`, masaüstü OS widget kartlarında `.osw-card` kullanılır.
2. **CSS Katman Sırası (`css/00-layers.css`):**
   ```css
   @layer tokens, base, components, themes, overrides;
   ```
   - `tokens`: Tasarım değişkenleri (`css/00-tokens.css`, `css/00-yazi-tipleri.css`).
   - `base`: Çekirdek yerleşim (`css/01-taban.css`).
   - `components`: İzole bileşen stilleri (`css/components/*.css`).
   - `themes`: Yerleşik stil paketleri (`02-*` – `09-*`).
   - `overrides`: Yapısal koruma kalkanı (`98-theme-guards.css`) ve kullanıcı özelleştirmeleri.
   - Aktif AI Skin `<style id="nh-active-skin-css">` elementi her zaman `98-theme-guards.css` öncesine enjekte edilir.
3. **Sıfır Build / Klasik Script Yükleme:**
   - Uygulama doğrudan `file://`, Tauri 2 (Windows) ve Capacitor WebView (Android) içinde çalışır.
   - `index.html` içindeki `<script>` yükleme sırası korunur (`21-baslangic.js` açılış motorudur; `24`–`27` arası köprüler onun ardından yüklenir).
4. **Veri, Hafıza V2 & Çakışma Güvenliği (`NHStorage` + `NHSync`):**
   - `IndexedDB` veritabanı adı **`"notHubDB"`** değiştirilmez; `state.schemaVersion = 2` korunur.
   - Büyük `data:image/`, `data:audio/`, `data:font/`, `data:application/` URL'leri kayıt sırasında `blobs` deposuna (`nhblob://<id>`) ayrılır ve açılış/içe aktarmada geri yüklenir.
   - `NHStorage.seedWidgetChecksums(state)` açılış ve içe aktarmada çağrılır; `gcOrphanBlobs()` yalnızca canlı `state` ve IDB kaydında ortak olarak bulunmayan yetim blob'ları siler.
   - Bulut senkron (`js/25-senkron.js`) `localDirty` bayrağı ve Cloudflare D1 üzerinde atomik `WHERE id = 1 AND rev = ?` kontrolü (`409` çakışma birleştirme tekrarı) ile çalışır.
5. **Tek Kaynak State & Yaşam Döngüsü Kancaları (`js/05-state.js`):**
   - Varsayılan uygulama durumu **`createDefaultState()`**, normalizasyon **`normalizeState(raw, opts)`** ve widget normalizasyonu **`normalizeWidgetState(w, opts)`** üzerinden geçer. Hem açılış (`21-baslangic.js`) hem yedek/senkron içe aktarma (`17-yedek-aktarim.js`) aynı fonksiyonları ve ortak **`applyCurrentStyleState()`** yardımcı fonksiyonunu kullanır.
   - Açılış hazır olduğunda **`window.__nhStateReady`** promise'i çözülür; senkron motoru buna dayanır.
   - State her uygulandığında (`boot` veya `import`) **`window.NHStateHooks.runApply(state, meta)`** tetiklenir (`26-native-ota.js` buradan `notificationSettings`, tray sesi ve Android bildirim planını otomatik eşitler).
   - Bağımsız masaüstü widget pencereleri (`?oswidget=1`) için `isStandaloneOsWidgetWindow()` koruması açılış yan etkilerini, OTA/senkron döngülerini ve ana zamanlayıcıları kapalı tutar.

---

## 2. Dizin ve Dosya Haritası

Tam dosya listesi için [HARITA.md](HARITA.md) dosyasına bakın. Ana sorumluluk alanları:
- `css/` — Katmanlı çekirdek stiller, `css/components/` (15 bileşen), `02`–`09` temaları, `98-theme-guards.css`
- `js/01`–`js/21` — Depolama, güvenlik, state, tasarım/skin, takvim, çizim, blok editörü, ayarlar, içe/dışa aktarma, açılış
- `js/widgets/` — `00-registry.js` ve tüm izole widget modülleri
- `js/22`–`js/27` — Mikro sesler, Liquid Glass filtresi, mobil arayüz, bulut senkron, Tauri/Android native OTA & bildirim köprüsü, OS widget köprüsü
- `skins/` — `pantheon-skin-v1` uyumlu örnek skin JSON dosyaları
- `src-tauri/` — Windows Tauri 2 Rust arka ucu (özel çerçevesiz başlık çubuğu, tray, `fetch_ota_json`, çoklu OS widget pencereleri)
- `native-templates/android-widgets/` — Android `AppWidgetProvider` sınıfları ve `PantheonReminderReceiver` alarm alıcısı
- `sync-worker/` — Cloudflare Workers (`src/worker.js`) + D1/R2 bulut eşitleme sunucusu
- `scripts/` — `sync-version.mjs`, `prepare-dist.mjs`, `inject-android-widgets.mjs`

---

## 3. Yeni Widget Nasıl Eklenir?

Çekirdek render/menü/senkron/state dosyalarına dokunmadan tek dosyayla yeni widget eklenebilir:

1. `js/widgets/<yeni-widget>.js` dosyasını oluşturup `NHWidgets.register(...)` çağırın:
   ```js
   "use strict";
   (function () {
     if (!window.NHWidgets) return;
     window.NHWidgets.register("pomodoro", {
       label: "Pomodoro",            // "+" ekleme menüsünde ve varsayılan başlıkta görünür
       icon: "clock",                // ICON anahtarı (veya özel SVG için iconSvg)
       showInAddMenu: true,          // true ise "+" menüsüne otomatik eklenir
       defaultSize: { w: 260, h: 180 },
       defaults: { minutes: 25, active: false },
       buildHtml(w) {
         return '<div class="pomo-box">' + (w.minutes || 25) + ' dk</div>';
       },
       wire(el, w) {
         // Olay bağlama
       },
       normalize(w) {
         if (typeof w.minutes !== "number") w.minutes = 25;
       },
       merge(localW, remoteW) {
         return (remoteW.updatedAt || 0) >= (localW.updatedAt || 0) ? remoteW : localW;
       },
       mobilePreview(w) {
         return (w.minutes || 25) + " dk";
       },
     });
   })();
   ```
2. `index.html` içinde `js/widgets/` bloğuna tek `<script src="js/widgets/<yeni-widget>.js"></script>` satırı ekleyin.
3. Bu kayıt `makeWidget()`, `normalizeState()`, `buildWidgetEl()`, `openAddMenu()`, `NHSync` birleştirmesi ve `NHMobile` kart önizlemeleriyle otomatik olarak çalışır.

---

## 4. AI Skin Sistemi (`pantheon-skin-v1`)

Ayrıntılı sözleşme için [SKIN_SPEC.md](SKIN_SPEC.md) dosyasına bakın:
- Token blokları `:root:root:root[data-skin-id="<id>"]` özgüllüğüyle derlenir.
- `base: "cyberpunk"` otomatik olarak gerçek **`"cyber-hud"`** iskeletine (`data-style-pack="cyber-hud"`) bağlanır.
- Varsayılan Neon Terminal kuralları (`css/09-neon-terminal.css`) `:not([data-skin-id])` ile sınırlandırılmıştır; böylece `base: "none"` seçilen özel skinler ezilmez.
- Yerleşik ID çakışmasında veya ID yeniden adlandırmasında `importSkinPack` tüm `[data-skin-id="<eski>"]` CSS seçicilerini otomatik yeni ID'ye günceller.

---

## 5. Sürüm Eşitleme ve Doğrulama

- Tüm dosyalarda sürüm numarasını eşitlemek için:
  ```bash
  npm run version:sync -- 1.0.4
  ```
  (`package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `js/26-native-ota.js` ve `js/16-ayarlar-paneli.js` güncellenir.)
- Dağıtım öncesi `npm run prepare:dist` web `dist/` paketini üretir ve yalnızca build aşamasında kullanılan `assets/` ikon/splash PNG'lerini dışarıda bırakır.
- Her kod değişikliğinden sonra Headless Chrome doğrulama paketi çalıştırılmalı ve **%100 PASS + 0 runtime hatası** alınmalıdır.
