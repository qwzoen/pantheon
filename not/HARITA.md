# Not Hub — dosya haritası

Uygulama `index.html` ile açılır. Kod `js/` klasöründe konuya göre ayrılmıştır.

**Önemli kurallar (Antigravity ve elle düzenleme için)**
- Dosyalar klasik `<script>` olarak, `index.html`'deki SIRAYLA yüklenir. Hepsi tek bir ortak alanı paylaşır: bir dosyada tanımlanan fonksiyon/değişken diğer dosyalardan doğrudan çağrılır (import/export yok, `file://` ile açabilmek için).
- Yükleme anında çalışan kod (üst düzey `const x = ...`, `setInterval`, olay dinleyicileri) SADECE kendisinden önce yüklenen dosyalardaki şeylere dokunabilir. Fonksiyonların içinden başka dosyadaki fonksiyonlar serbestçe çağrılır.
- Aynı isimde iki üst düzey fonksiyon/değişken tanımlama (tüm dosyalarda isimler benzersiz olmalı).
- Yeni dosya eklersen `index.html`'e doğru sıraya bir `<script src="js/...">` satırı ekle. `21-baslangic.js` HER ZAMAN sonda kalmalı.
- Her dosya `"use strict";` ile başlar.

| Dosya | İçerik |
|---|---|
| 01-kayit.js | IndexedDB kaydı, hafiza.txt canlı yazma, sürümlü otomatik yedek |
| 02-yardimcilar.js | uid, escapeHtml |
| 03-guvenlik.js | Tuzlu SHA-256, not şifresi, ekran kilidi/Overdrive durumu |
| 04-markdown-aktarim.js | Tekil not .md dışa/içe aktarma |
| 05-state.js | Uygulama state'i ve varsayılanları |
| 06-gorunum-stil.js | Kamera, arka plan, renkler, stil paketleri |
| 07-takvim.js | Takvim widget'ı ve takvim sayfası |
| 08-cizim.js | Kalem/çizim sistemi |
| 09-render.js | Widget render |
| 10-resim-katmanlari.js | PNG resim katmanları |
| 11-undo-davranis.js | Undo, widget davranışları, kopyala/yapıştır |
| 12-tum-notlar.js | Tüm Notlar paneli (klasörler, sürükle-bırak) |
| 13-blok-editor.js | Blok tabanlı metin editörü |
| 14-widgetler.js | Zaman, saat, para, alışkanlık, geri sayım, bugün |
| 15-popoverlar.js | Widget ayarları ve ekleme popover'ları |
| 16-ayarlar-paneli.js | Renk seçici, genel ayarlar, sürümler paneli |
| 17-yedek-aktarim.js | Yedek hatırlatıcısı, yedek dışa/içe aktarma |
| 18-gorunmez-mod.js | Kontrol paneli, görünmez mod, ekran kilidi |
| 19-arayuz-bilesenleri.js | Site içi pencereler (nhConfirm/nhPrompt), özel liste |
| 20-admin-overdrive.js | Admin Overdrive |
| 21-baslangic.js | Açılış ekranı, init, dışa verilenler (window.*) |

Tasarım: `css/` klasörü (9 dosya, `index.html`'deki `<link>` sırasıyla yüklenir — SIRAYI DEĞİŞTİRME, aynı özgüllükteki kurallarda sonraki dosya kazanır). Veri/yedek: `hafiza.txt`. `hash-araci.html`: ana şifre hash'i üretici.


## CSS dosyaları (`css/`)
| Dosya | İçerik |
|---|---|
| 00-yazi-tipleri.css | Gömülü yazı tipleri |
| 01-taban.css | Temel yapı + tüm temalar için ortak stiller (neon-terminal görünümü şimdilik burada karışık) |
| 02-apple-ortak.css | Apple glass + classic ortak kuralları |
| 03-cyber-ortak.css | Cyberpunk ailesi ortak |
| 04-ortak-karisik.css | Birden çok paketin paylaştığı kurallar |
| 05-linear-minimal.css | Linear Minimal teması |
| 06-cyber-hud.css | Cyber HUD teması |
| 07-apple-glass.css | Apple Liquid Glass'a özel |
| 08-apple-classic.css | Apple Klasik'e özel |

Kural: bir temaya özel değişiklik o temanın dosyasına yapılır. Taban dosyadaki bazı seçiciler (`.a.a`, `.a.a.a`) bilerek tekrarlı yazılmıştır: bölme öncesi kaynak sırasındaki kazananı korumak için özgüllük yükseltilmiştir; silme.
