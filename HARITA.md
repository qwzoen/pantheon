# Pantheon — Dosya Haritası

Uygulama `index.html` üzerinden açılır ve klasik `<script>` / `<link>` etiketleriyle sıfır derleme (zero-build) yapısında yüklenir. Hem doğrudan `file://` hem de Tauri 2 (Windows) / Capacitor (Android) ortamlarında çalışır.

## Yükleme ve Kapsam Kuralları
- JS dosyaları `index.html`'deki **tam sırayla** yüklenir; ES module (`import`/`export`) yoktur.
- Yükleme anında doğrudan çalışan kodlar yalnızca kendisinden **önce** yüklenen dosyalara güvenebilir.
- `24-mobil-ui.js` – `27-os-widgets-bridge.js` modülleri `21-baslangic.js`'ten sonra yüklenir; `DOMContentLoaded`, `NHStateHooks.onApply(...)` ve köprü API'leri üzerinden devreye girer.
- Üst düzey değişken/fonksiyon adları tüm dosyalar arasında benzersiz olmalı ve her dosya `"use strict";` ile başlamalıdır.
- Yeni widget eklenecekse `index.html` içinde `js/widgets/` bloğuna (`js/widgets/00-registry.js` sonrasına) eklenir; `21-baslangic.js` açılış yaşam döngüsü noktası olarak kalır.

---

## JS Dosyaları (`js/`, `index.html` sırasıyla)

| Sıra | Dosya | Sorumluluk |
| :---: | :--- | :--- |
| 1 | `js/01-kayit.js` | **Hafıza V2 (`NHStorage`)**: `IndexedDB` (`notHubDB`, `state` + `blobs`), `nhblob://` medya ayrıştırma/geri yükleme, `seedWidgetChecksums`, `gcOrphanBlobs`, `hafiza.txt` ve sürümlü snapshot yedekleri |
| 2 | `js/02-yardimcilar.js` | `uid`, `escapeHtml`, tarih ve genel yardımcı fonksiyonlar |
| 3 | `js/03-guvenlik.js` | Tuzlu SHA-256 / PBKDF2 not şifreleme, HTML sanitizasyonu, WebP sıkıştırma, Overdrive/kilit doğrulaması |
| 4 | `js/04-markdown-aktarim.js` | Tekil ve toplu Markdown (`.md`) içe / dışa aktarım |
| 5 | `js/05-state.js` | Tek kaynak `createDefaultState()`, `normalizeWidgetState()`, `normalizeState()`, `window.NHStateHooks` (`onApply` / `runApply`), `state` ve `makeWidget()` fabrikası |
| 6 | `js/06-gorunum-stil.js` | Kamera, arka plan, renk presetleri, `syncActiveStylePackConfig()`, `applyCurrentStyleState()`, **AI Skin (`NHTheme` / `pantheon-skin-v1`)** içe-dışa aktarım ve özel token derleyici |
| 7 | `js/07-takvim.js` | Tam ekran Takvim sayfası ve sayfa sekme çubuğu (`#page-switcher`) |
| 8 | `js/08-cizim.js` | Çizim katmanı (serbest kalem, şekiller, vektör damga, silgi, seçim ve taşıma) |
| 9 | `js/09-render.js` | Widget DOM yaşam döngüsü (`buildWidgetEl`), `NHWidgets.get(w.type)` yönlendirmesi ve dedektif ip bağlantıları (`scheduleRenderConnections`) |
| 10 | `js/10-resim-katmanlari.js` | Widget üstü görsel katmanları (image overlays) |
| 11 | `js/11-undo-davranis.js` | Undo / Redo yığını ve ortak widget davranışları |
| 12 | `js/12-tum-notlar.js` | Sol "Tüm Notlar" kenar çubuğu (`#all-notes-panel`), klasörler, çöp kutusu, sürükle-bırak ve boyutlandırma |
| 13 | `js/13-blok-editor.js` | Notion benzeri blok tabanlı not editörü |
| 14 | `js/widgets/00-registry.js` | **Widget Kayıt Defteri (`window.NHWidgets`)** (`register`, `get`, `has`, `list`) ve ortak sayı animasyonu |
| 15 | `js/widgets/tooltip-helper.js` | Widget içi ortak ipucu / tooltip yardımcısı |
| 16 | `js/widgets/timepie.js` | 24 Saat zaman dilimi pasta grafiği & blok takibi widget'ı |
| 17 | `js/widgets/clock-alarms.js` | Saat ve alarm motoru (`triggerClockAlarm`, `ignoreDnd` desteği) |
| 18 | `js/widgets/note-reminders.js` | Not / Bugün / Yapışkan not hatırlatıcı motoru |
| 19 | `js/widgets/spotify.js` | Spotify PKCE bağlantısı, oynatıcı kontrolleri ve widget arayüzü |
| 20 | `js/widgets/money.js` | Bütçe / gelir-gider ve arşiv takibi widget'ı |
| 21 | `js/widgets/habit.js` | Alışkanlık zinciri / günlük rutin takip widget'ı |
| 22 | `js/widgets/countdown.js` | Geri sayım widget'ı |
| 23 | `js/widgets/today.js` | "Bugün" özet ve takvim planı widget'ı |
| 24 | `js/widgets/sticky-pensettings.js` | Yapışkan not ve Kalem Ayarları widget mantığı |
| 25 | `js/widgets/weather.js` | Hava durumu widget'ı ve kilit ekranı hava durumu önbelleği |
| 26 | `js/widgets/bookmarks.js` | Yer imleri widget'ı |
| 27 | `js/widgets/series.js` | Dizi takip widget'ı |
| 28 | `js/22-mikro-sesler.js` | WebAudio mikro etkileşim sesleri (`defaultSoundSettings`) |
| 29 | `js/23-liquid-glass.js` | Apple Liquid Glass SVG kırılma filtresi (`window.NHLiquidGlass`) |
| 30 | `js/14-widgetler.js` | Çekirdek widget ve yardımcı katman köprüsü |
| 31 | `js/15-popoverlar.js` | Widget `+` ekleme menüsü (`openAddMenu` — özel kayıtlı widgetları otomatik listeler) ve ayar popover'ları |
| 32 | `js/16-ayarlar-paneli.js` | Global Ayarlar penceresi (Genel, Tasarım/Skin, Ses & Bildirim, Masaüstü Widget, Yedekleme/Senkron) |
| 33 | `js/17-yedek-aktarim.js` | JSON / `hafiza.txt` yedek alma ve `applyImportedStateObject` içe aktarma motoru |
| 34 | `js/18-gorunmez-mod.js` | Kontrol paneli (`#control-panel`), AFK algılama ve kilit ekranı modları |
| 35 | `js/19-arayuz-bilesenleri.js` | Modal onay/giriş (`nhConfirm` / `nhPrompt`), özel `<select>` senkronu ve `Ctrl+K` Komut Paleti |
| 36 | `js/20-admin-overdrive.js` | Admin Overdrive görsel/kontrol modu |
| 37 | `js/21-baslangic.js` | Açılış ekranı, `init()`, `window.__nhStateReady` ve ana başlatma |
| 38 | `js/24-mobil-ui.js` | Mobil navigasyon, alt sekme çubuğu, dokunmatik kaydırma ve mobil kart önizlemeleri (`window.NHMobile`) |
| 39 | `js/25-senkron.js` | Uçtan uca şifreli bulut senkronizasyon istemcisi (`window.NHSync`, rev/çakışma birleştirme, `localDirty`) |
| 40 | `js/26-native-ota.js` | Windows Tauri 2 & Android Capacitor köprüsü (`window.NHNative`), OTA güncelleyici, özel başlık çubuğu, bildirim/DND/haptics tercihleri |
| 41 | `js/27-os-widgets-bridge.js` | Masaüstü / Android yerel widget veri anlık görüntüsü ve standalone OS widget köprüsü (`window.NHOSWidgets`) |

---

## CSS Dosyaları (`css/`, `index.html` sırasıyla)

`@layer tokens, base, components, themes, overrides;` katman hiyerarşisini izler:

| Dosya | İçerik / Katman |
| :--- | :--- |
| `css/00-layers.css` | `@layer` katman öncelik sırası bildirimi |
| `css/00-tokens.css` | `tokens`: Temel tasarım değişkenleri (`--nh-radius-*`, `--nh-border-width`, vb.) |
| `css/00-yazi-tipleri.css` | `tokens`: Yerel / sistem yazı tipi tanımları |
| `css/01-taban.css` | `base`: Çekirdek yerleşim, widget kabuğu ve ortak stiller |
| `css/components/timepie-blocks.css` | `components`: 24 Saat zaman dilimi ve blok bileşenleri |
| `css/components/settings-polish.css` | `components`: Global Ayarlar penceresi ve tema çipleri |
| `css/components/afk-screen.css` | `components`: Kilit / AFK ekranı |
| `css/components/lock-variants.css` | `components`: Kilit ekranı saat ve yerleşim varyantları |
| `css/components/weather-widget.css` | `components`: Hava durumu widget'ı |
| `css/components/spotify-polish.css` | `components`: Spotify oynatıcı stilleri |
| `css/components/bookmarks-widget.css` | `components`: Yer imleri widget'ı |
| `css/components/series-widget.css` | `components`: Dizi takip widget'ı |
| `css/components/alarm-snooze.css` | `components`: Alarm erteleme / bildirim katmanı |
| `css/components/widget-responsive.css` | `components`: Dar widget responsive uyarlamaları |
| `css/02-apple-ortak.css` | `themes`: Apple Glass & Classic ortak kuralları |
| `css/03-cyber-ortak.css` | `themes`: Cyberpunk ailesi ortak kuralları |
| `css/04-ortak-karisik.css` | `themes`: Birden çok temanın paylaştığı kurallar |
| `css/05-linear-minimal.css` | `themes`: Linear Minimal teması (`dark` / `arctic`) |
| `css/06-cyber-hud.css` | `themes`: Cyber HUD (`cyber-hud`) teması |
| `css/07-apple-glass.css` | `themes`: Apple Liquid Glass teması |
| `css/components/liquid-glass-pro.css` | `components`: Dinamik cam kırılma ve sürükleme performans kuralları |
| `css/08-apple-classic.css` | `themes`: Apple Klasik teması |
| `css/09-neon-terminal.css` | `themes`: Varsayılan Neon Terminal teması (`:not([data-skin-id])` korumalı) |
| `css/components/mobile-ui.css` | `components`: Mobil arayüz yerleşimi |
| `css/components/sync-ui.css` | `components`: Bulut senkronizasyon kartları |
| `css/components/os-widgets.css` | `components`: Masaüstü bağımsız OS widget kartları (`.osw-card`) |
| `css/components/tauri-titlebar.css` | `components`: Çerçevesiz Windows Tauri özel başlık çubuğu (`#tauri-titlebar`) |
| `css/98-theme-guards.css` | `overrides`: Dokunulmaz yapısal koruma kalkanı (z-index, drag/resize, çok satırlı blok) |

> **Önemli not:** `index.html` içindeki `<link>` sırası değiştirilmemelidir. Taban dosyadaki bazı tekrarlı seçiciler (`.a.a`, `.a.a.a`) bölme öncesi kaynak sırasındaki özgüllük önceliğini korumak için bilerek yazılmıştır. Aktif AI Skin `<style id="nh-active-skin-css">` etiketi `98-theme-guards.css` öncesine enjekte edilir.

---

## Diğer Klasörler ve Kök Dosyalar

| Yol | Açıklama |
| :--- | :--- |
| `skins/` | Hazır örnek `.pantheon-skin.json` paketleri (`aqua-2005`, `mavi-plan`, `orman-yosunu`) |
| `scripts/` | Build/paketleme yardımcıları (`sync-version.mjs`, `prepare-dist.mjs`, `inject-android-widgets.mjs`) |
| `src-tauri/` | Windows Tauri 2 masaüstü kabuğu (`Cargo.toml`, `tauri.conf.json`, `capabilities/default.json`, `src/lib.rs`, `src/main.rs`, `src/os_widgets.rs`) |
| `native-templates/android-widgets/` | Android yerel widget'lar ve alarm alıcısı (`java/PantheonReminderReceiver.java`, `PantheonWidgetBridgePlugin.java`, `PantheonWidgetStore.java`, provider sınıfları, `res/`) |
| `sync-worker/` | Cloudflare Workers + D1 + R2 senkron arka ucu (`src/worker.js`, `schema.sql`, `wrangler.toml`, `KURULUM.md`) |
| `assets/` | Uygulama ikonu (`logo-900.png`) ve bulut derlemede üretilen Capacitor splash/ikon görselleri |
| `.github/workflows/build.yml` | Windows `.exe`, Android `.apk` ve OTA `version.json` yayınlayan tek GitHub Actions iş akışı |
| `ARCHITECTURE.md` | Geliştirme kuralları, state/kayıt kontratı ve yeni widget ekleme şablonu |
| `SKIN_SPEC.md` | Harici yapay zekâlara sıfırdan AI Skin ürettirme rehberi (`pantheon-skin-v1`) |
| `PAKETLEME.md` | Sürüm eşitleme, GitHub Actions bulut derleme ve OTA güncelleme rehberi |
| `hash-araci.html` | Admin/kilit şifresi için çevrimdışı hash üretim aracı |
