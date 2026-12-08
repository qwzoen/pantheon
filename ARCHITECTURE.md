# Not Hub — Mimari & LLM Geliştirme Kuralları (`ARCHITECTURE.md`)

Bu dosya, projede çalışan geliştiriciler ve yapay zeka (LLM) modelleri için **kesin sınırları, dosya haritasını ve kural sözleşmesini** tanımlar. Kod değiştirmeden önce buradaki kurallara uyulmalıdır.

---

## 1. Altın Kurallar (Kırılmayı Önleme Sözleşmesi)

1. **Tasarım ↔ Mantık Tam Ayrımı:**
   - **JS dosyaları** yalnızca durum (state), veri, olaylar ve DOM yapısını yönetir; tema rengi veya tema özelinde inline stil basmaz (kullanıcı özel rengi hariç).
   - **Tema CSS dosyaları (`css/02-*` – `css/09-*`)** yalnızca `@layer themes` içinde çalışır; yerleşim kıracak (`display`, `position`, `z-index`, `overflow`) genel kurallar yazmaz, bileşen kurallarını yüksek özgüllüklü `:is(..., textarea, ...)` gibi geniş seçicilerle ezmez.
   - Yeni görsel özellikler önce **`css/00-tokens.css`** içindeki tasarım token'larını (`--radius-widget`, `--radius-input`, `--radius-textarea`, `--radius-btn`, `--surface-card` vb.) kullanır.
2. **CSS Katman Sırası (`css/00-layers.css`):**
   ```css
   @layer tokens, base, components, themes, overrides;
   ```
   - `tokens`: Varsayılan tasarım değişkenleri (`css/00-tokens.css`).
   - `base`: Temel yerleşim ve varsayılan bileşen stilleri (`css/01-taban.css`).
   - `components`: İzole bileşen stilleri (yeni bileşenler buraya eklenir).
   - `themes`: Stil paketleri (`02-*` – `09-*`). Her stil paketi `base` ve `tokens` üstüne güvenle biner.
   - `overrides`: Kullanıcı özel ayarları ve geçici durum sınıfları.
3. **Sıfır Build / Klasik Script Yükleme:**
   - Uygulama hem doğrudan `file://` üzerinden hem de ileride **Tauri 2 (Windows) / Android WebView** içinde çalışır.
   - `index.html` içindeki `<script>` sırası korunmalıdır.
4. **Veri & Hafıza V2 (`NHStorage`):**
   - `state.schemaVersion = 2` ve kayıt bazlı `updatedAt` alanları korunur.
   - Büyük görsel/ses `data:` URL'leri `IndexedDB` kaydında otomatik olarak `blobs` deposuna (`nhblob://<id>`) ayrılır, okunurken şeffaf biçimde belleğe geri yüklenir.
   - Dışa aktarılan `hafiza.txt` ve JSON yedekleri taşınabilirlik için tam gömülü (`data:`) formatta kalır.

---

## 2. Dizin ve Dosya Haritası

### CSS (`css/`)
| Dosya | Katman | Sorumluluk |
| :--- | :--- | :--- |
| `00-layers.css` | *(bildirim)* | `@layer` katman öncelik sırası |
| `00-tokens.css` | `tokens` | Standart tasarım token sözleşmesi (Faz 2 ayarlar/stil oluşturucu temeli) |
| `00-yazi-tipleri.css` | `tokens` | Yerel yazı tipi `@font-face` tanımları |
| `01-taban.css` | `base` | Varsayılan yerleşim ve çekirdek bileşen stilleri |
| `components/*.css` | `components` | İzole yeni bileşen stilleri (örn. `components/timepie-blocks.css`) |
| `02-apple-ortak.css` … `09-neon-terminal.css` | `themes` | İzole stil paketleri (Linear, Apple Glass/Classic, Cyber HUD, Neon Terminal) |
| `98-theme-guards.css` | `overrides` | Dokunulmaz yapısal koruma kalkanı (z-index, çok satırlı metin, odak/daraltma) |

### JS (`js/`)
| Dosya | Sorumluluk |
| :--- | :--- |
| `01-kayit.js` | **Hafıza V2**: `IndexedDB` (`state` + `blobs`), `schemaVersion` migrasyonu, `hafiza.txt`, otomatik snapshot yedekleri (`window.NHStorage`) |
| `02-yardimcilar.js` | Küçük genel yardımcılar (`uid`, tarih, kaçış vb.) |
| `03-guvenlik.js` | Şifreleme/PBKDF2, HTML sanitizasyonu, WebP görsel sıkıştırma |
| `04-markdown-aktarim.js` | Markdown içe/dışa aktarım |
| `05-state.js` | Global `state` şeması ve `makeWidget()` fabrikası |
| `06-gorunum-stil.js` | Stil paketi/renk preset uygulaması, kamera/kanvas kontrolü |
| `07-takvim.js` | Tam ekran Takvim sayfası ve sekme çubuğu (`#page-switcher`) |
| `08-cizim.js` | Çizim katmanı (kalem, şekil, vektör damga, seçim & taşıma) |
| `09-render.js` | Widget DOM yaşam döngüsü, sürükle-bırak, dedektif ip bağlantıları |
| `10-resim-katmanlari.js` | Widget üstü görsel katmanları (overlays) |
| `11-undo-davranis.js` | Geri al / Yinele (Undo/Redo) yığını |
| `12-tum-notlar.js` | Sol "Tüm Notlar" kenar çubuğu, klasörler, çöp kutusu |
| `13-blok-editor.js` | Notion tarzı blok not editörü |
| `js/widgets/00-registry.js` | **Widget Kayıt Defteri (`window.NHWidgets`)** — yeni widget ekleme noktası |
| `js/widgets/*.js` | Her widget kendi izole dosyasında (`calendar`, `clock`, `countdown`, `habit`, `money`, `pensettings`, `spotify`, `timepie`, `today`) |
| `14-widgetler.js` | Widget yükleme köprüsü / ortak yardımcılar |
| `15-popoverlar.js` | Widget ayar popover'ları ve renk/ikon seçiciler |
| `16-ayarlar-paneli.js` | Global Ayarlar penceresi |
| `17-yedek-aktarim.js` | JSON / `hafiza.txt` yedekleme arayüzü |
| `18-gorunmez-mod.js` | AFK / Kilit / Görünmez ekran modu |
| `19-arayuz-bilesenleri.js` | Toast, modal onay kutuları, `Ctrl+K` Komut Paleti |
| `20-admin-overdrive.js` | Admin Overdrive modu |
| `21-baslangic.js` | Boot akışı, `init()` ve global dışa aktarımlar |

---

## 3. Yeni Widget Nasıl Eklenir?

1. `js/widgets/<yeni-widget>.js` dosyasını oluştur.
2. `NHWidgets.register("<tip>", { buildHtml(w), wire(el, w), ... })` ile kaydet.
3. `index.html` içinde `js/widgets/` bloğuna tek `<script>` satırı ekle.
4. Mevcut diğer widget dosyalarına dokunma.

---

## 4. Doğrulama

Her değişiklikten sonra Headless Chrome doğrulama paketi çalıştırılmalı ve **%100 PASS + 0 runtime hatası** alınmalıdır.
