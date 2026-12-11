# Pantheon AI Skin Pack Rehberi (`pantheon-skin-v1`)

Bu rehber, **tüm site kodunu paylaşmadan** başka bir yapay zekâya (ChatGPT, Claude, Gemini vb.) Pantheon Not Hub için sıfırdan görsel tema / **Skin Paketi** tasarlattırman için hazırlanmıştır.

Üretilen çıktıyı Pantheon içinde **Ayarlar → Görünüm → Temalar** altındaki:
- **`Skin Yükle (.json / .css)`** ile dosya olarak yükleyebilir, veya
- **`Kod Yapıştır`** ile doğrudan panodan yapıştırıp canlı uygulayabilirsin.

---

## 1. Hızlı Başlangıç: Kopyala-Yapıştır AI Promptu

Aşağıdaki bloğu kopyala, `[TEMA FİKRİ]` kısmını kendi istediğin tarza göre değiştir (örn. *"Braun Dieter Rams retro analog"*, *"MacOS Aqua 2005"*, *"Nordic Paper Light"*, *"Cyberpunk Arasaka"* vb.) ve başka bir AI'a gönder:

```text
Bana Pantheon Not Hub uygulaması için "pantheon-skin-v1" şemasında eksiksiz, tek parça bir JSON skin paketi tasarla.

İstenen tema fikri: [TEMA FİKRİ / RENK PALETİ / İLHAM]

Zorunlu Kurallar:
1. Çıktıyı geçerli tek bir JSON nesnesi (`.pantheon-skin.json`) olarak ver; başında/sonunda açıklama veya bozuk JSON olmasın.
2. "schema": "pantheon-skin-v1" kullan.
3. "id" küçük harf + tire (kebab-case), "name" kısa ve net tema adı olsun. "id" değerini [data-skin-id="<id>"] seçicisinde tutarlı kullan.
4. "base": "linear" | "cyberpunk" | "apple" | "none" arasından en uygun temel iskeleti seç. Açık (beyaz/kağıt) temada "tone": "light", koyu temada "tone": "dark" yaz.
5. "tokens" içinde en az temel renkleri (--bg-app, --bg-app-2, --bg-widget, --bg-titlebar-solid, --popover-bg, --border-subtle, --border-widget, --text-primary, --text-secondary, --accent, --accent-2, --accent-ink, --danger, --success, --shadow, --shadow-lift, --grid-dot) ve geometri token'larını (--nh-radius-sm, --nh-radius-md, --nh-radius-lg, --nh-radius-xl, --nh-border-width) tanımla.
6. "customCss" alanında yalnızca güvenli CSS kullan ve kuralları [data-skin-id="<id>"] ile kapsa:
   - YASAKLAR: @import, harici url(https://...), <style>/<script>, expression(), javascript:, -moz-binding, behavior:.
   - Arka plan dokuları için saf CSS linear-gradient / radial-gradient / repeating-linear-gradient kullan.
   - Drag/drop performansını bozacak "* { transition: all ... }" yazma; .widget.dragging ve .widget.is-resizing seçicilerine transform/transition verme.
   - Z-index değerlerini şişirme; --nh-z-* katman sırasını bozma.
   - --text-primary ile --bg-widget arası kontrast en az 4.5:1 olsun.

Şema:
{
  "schema": "pantheon-skin-v1",
  "id": "ornek-tema",
  "name": "Örnek Tema",
  "author": "AI Studio",
  "version": "1.0.0",
  "description": "Kısa tasarım özeti",
  "base": "linear",
  "tone": "dark",
  "fontPreset": "mono",
  "accent": "#3B82F6",
  "accentSecondary": "#93C5FD",
  "swatch": "#3B82F6",
  "glow": { "color": "#3B82F6", "opacity": 0.2, "enabled": true },
  "borderBrightness": 0.75,
  "liquidGlassBlur": 0.8,
  "tokens": {
    "--bg-app": "#0B0D12",
    "--bg-widget": "#131722",
    "--text-primary": "#F3F4F6",
    "--text-secondary": "#9CA3AF",
    "--accent": "#3B82F6",
    "--nh-radius-md": "14px"
  },
  "customCss": "[data-skin-id=\"ornek-tema\"] body { background-image: radial-gradient(circle, rgba(255,255,255,0.06) 1px, transparent 1px); background-size: 20px 20px; }"
}
```

---

## 2. `pantheon-skin-v1` JSON Alanları

| Alan | Tür | Zorunlu | Açıklama |
| :--- | :--- | :---: | :--- |
| `schema` | string | Evet | Sabit değer: `"pantheon-skin-v1"` |
| `id` | string | Evet | Kebab-case benzersiz kimlik (`nothing-os`, `nord-paper`). Yerleşik id'ler (`linear`, `cyberpunk`, `apple`) seçilirse otomatik `custom-...` öneki alır. |
| `name` | string | Evet | Ayarlar → Temalar listesinde görünen isim (maks. 40 karakter). |
| `author` | string | Hayır | Tasarımcı / AI adı. |
| `version` | string | Hayır | Örn. `"1.0.0"`. |
| `description` | string | Hayır | Kısa tema açıklaması. |
| `base` | string | Hayır | `"linear"` (varsayılan), `"cyberpunk"`, `"apple"` veya `"none"`. |
| `tone` | string | Hayır | `"dark"` (varsayılan) veya `"light"`. `"light"` seçildiğinde `<html data-skin-tone="light">` atanır ve OS Widget'lar ile Ayarlar modalları otomatik açık tona geçer. |
| `structural` | string | Hayır | İskelet CSS modu: `"linear-minimal"`, `"cyber-hud"`, `"apple-classic"`, `"apple-glass"` veya `""`. Genellikle `base` üzerinden otomatik belirlenir. |
| `fontPreset` | string | Hayır | Varsayılan `"mono"`. Özel font stack'i gerekirse `--font-ui` / `--font-mono` veya `customCss` ile sistem fontları belirlenebilir. |
| `accent` | string | Hayır | Ana vurgu rengi (`#hex`). Boşsa `tokens["--accent"]` okunur. |
| `accentSecondary` | string | Hayır | İkincil vurgu rengi. |
| `swatch` | string | Hayır | Tema çipindeki renk noktası. |
| `glow` | object | Hayır | `{ "color": "#hex", "opacity": 0.0..1.0, "enabled": true\|false }` |
| `borderBrightness` | number | Hayır | Kenarlık parlaklık katsayısı (`0.3` – `1.4`, varsayılan `0.7`). |
| `liquidGlassBlur` | number | Hayır | Cam bulanıklık çarpanı (`0` – `2`, varsayılan `1`). |
| `tokens` | object | Evet | `--*` CSS değişken sözlüğü. Güvenli olarak `:root:root:root[data-skin-id="<id>"]` bloğuna derlenir. |
| `customCss` | string | Hayır | Ek CSS kuralları. `sanitizeSkinCss` tarafından temizlenip `#nh-active-skin-css` etiketi içine (`98-theme-guards.css` öncesine) enjekte edilir. |

---

## 3. Desteklenen Tüm Tasarım Token'ları (`tokens`)

### Renk ve Yüzey Token'ları (`css/01-taban.css`)
- `--tb-h`: Üst bar yüksekliği (örn. `46px`)
- `--bg-app`: Ana tuval arkaplan rengi
- `--bg-app-2`: İkincil tuval / degrade yüzeyi
- `--bg-widget`: Kart / widget yüzey rengi
- `--bg-titlebar-solid`: Üst çubuk opak rengi
- `--popover-bg`: Açılır menü, context menu ve modal yüzeyi
- `--border-subtle`: İnce ayırıcı kenarlık (`rgba(...)`)
- `--border-widget`: Widget / kart dış kenarlığı (`rgba(...)`)
- `--text-primary`: Ana metin rengi
- `--text-secondary`: İkincil / etiket metin rengi
- `--accent`: Ana vurgu rengi
- `--accent-2`: İkincil vurgu / hover rengi
- `--accent-ink`: Vurgulu buton üzerindeki yazı rengi (`#ffffff` / `#000000`)
- `--danger`: Hata / silme rengi
- `--success`: Başarı / onay rengi
- `--shadow`: Standart kart gölgesi
- `--shadow-lift`: Yüzen / hover gölgesi
- `--glow-color`, `--glow-opacity`: Parıltı rengi ve opaklığı
- `--border-brightness`, `--border-pct`: Kenarlık yoğunluğu
- `--grid-dot`: Tuval nokta ızgara rengi (`transparent` ile kapatılabilir)
- `--scanline-color`, `--scanline-blend`: Tarama çizgisi katmanı (`transparent` ile kapatılabilir)

### Geometri ve Katman Token'ları (`css/00-tokens.css`)
- `--nh-radius-sm`: Küçük chip ve buton yarıçapı (örn. `8px`)
- `--nh-radius-md`: Standart kart ve input yarıçapı (örn. `14px`)
- `--nh-radius-lg`: Widget ve panel yarıçapı (örn. `18px`)
- `--nh-radius-xl`: Büyük modal ve dock yarıçapı (örn. `24px`)
- `--nh-border-width`: Genel kenarlık kalınlığı (örn. `1px`)
- `--nh-blur-surface`: Cam / backdrop blur miktarı (örn. `16px`)

---

## 4. Hedeflenebilir Güvenli DOM Seçicileri (`customCss`)

AI tasarımlarında tüm stilleri `[data-skin-id="<id>"]` önekiyle yazmak tema değişiminde sıfır artık bırakır:

- `[data-skin-id="<id>"] body` — Tuval arkaplan desenleri (dot-matrix, ince grid, kağıt dokusu)
- `[data-skin-id="<id>"] :is(#page-switcher, #control-panel)` — Üst navigasyon barı ve pil kontrolleri
- `[data-skin-id="<id>"] .widget` / `.widget:not(.dragging)` / `.widget > .widget-bg-layer` — Widget kartları ve yüzey malzemesi
- `[data-skin-id="<id>"] .widget-titlebar` — Widget başlık şeridi
- `[data-skin-id="<id>"] .widget-content` — Boş widget içeriği ve gövde alanı
- `[data-skin-id="<id>"] .global-settings-panel` — Ayarlar paneli yüzeyi
- `[data-skin-id="<id>"] .style-pack-chip` / `.style-pack-chip.active` — Tema seçim çipleri
- `[data-skin-id="<id>"] .osw-card` — Desktop / OS widget önizlemeleri

### Güvenlik ve Stabilite Koruma Kuralları (`98-theme-guards.css`)
Pantheon, aktif skin `<style id="nh-active-skin-css">` etiketini **`css/98-theme-guards.css` öncesine** yerleştirir ve içe aktarma sırasında güvenlik temizleyicisi (`sanitizeSkinCss`) çalıştırır:
1. `@import`, `@charset`, `@namespace`, `<style>`, `<script>`, `javascript:`, `vbscript:`, `expression()`, `-moz-binding`, `behavior:` otomatik temizlenir.
2. Dış internet bağlantılı `url(https://...)` çağrıları `none` olarak etkisizleştirilir; yalnızca CSS gradient'leri, yerel `#id` SVG referansları ve küçük `data:image/(png|jpeg|webp|gif);base64,...` kabul edilir.
3. `.widget.dragging`, `.widget.is-resizing` ve `.resize-handle` kuralları `98-theme-guards.css` ile korunur; drag sırasında `transition: all` veya zorunlu `transform` verilmemelidir.

---

## 5. Alternatif Format: Doğrudan `.css` Skin Dosyası

JSON yerine yalnızca CSS üretmek istersen, dosyanın en üstüne `@anahtar: değer` yorum bloğu eklemen yeterlidir:

```css
/*
  @name: Retro Amber CRT
  @id: retro-amber
  @base: linear
  @tone: dark
  @author: AI Studio
  @accent: #FFB000
  @bg: #0C0904
*/

:root:root:root[data-skin-id="retro-amber"] {
  --bg-app: #0C0904;
  --bg-widget: #161108;
  --border-widget: rgba(255, 176, 0, 0.32);
  --text-primary: #FFE4A3;
  --text-secondary: #C88A1E;
  --accent: #FFB000;
  --accent-ink: #120B02;
  --nh-radius-md: 4px;
  --nh-radius-lg: 6px;
}

[data-skin-id="retro-amber"] body {
  background-image: repeating-linear-gradient(
    0deg,
    rgba(255, 176, 0, 0.03) 0px,
    rgba(255, 176, 0, 0.03) 1px,
    transparent 1px,
    transparent 3px
  );
}
```

---

## 6. Hazır Referans Paketler

Tam çalışan örnekleri incelemek veya doğrudan yüklemek için repodaki referans dosyaları kullanabilirsin:
- [skins/aqua-2005.pantheon-skin.json](skins/aqua-2005.pantheon-skin.json)
- [skins/mavi-plan.pantheon-skin.json](skins/mavi-plan.pantheon-skin.json)
- [skins/orman-yosunu.pantheon-skin.json](skins/orman-yosunu.pantheon-skin.json)
