# Pantheon — Bulut Paketleme Rehberi (Windows `.exe` + Android `.apk` + OTA)

Bilgisayarına hiçbir geliştirici aracı (Android Studio, Rust, Java vb.) kurmadan **GitHub Actions** üzerinden tek tıkla hem Windows `.exe` hem Android `.apk` hem de OTA web güncelleme paketi üretebilirsin.

## 1. GitHub'da Gizli (Private) Repo Aç
1. [github.com/new](https://github.com/new) sayfasına gir.
2. **Repository name:** `pantheon` (veya istediğin isim).
3. **Private** seç ve **Create repository** de.

## 2. Proje Klasörünü Yükle
- Bu klasörün (`not/`) içindeki tüm dosyaları (`index.html`, `css/`, `js/`, `assets/`, `src-tauri/`, `scripts/`, `.github/`, `package.json`, `capacitor.config.json`, `.gitignore`) repoya yükle.
- En kolayı: **GitHub Desktop** ile repoyu açıp dosyaları içine atıp **Commit → Push** demek.

## 3. Bulut Derlemeyi Başlat (~5–7 dakika)
1. GitHub reponda üstten **Actions** sekmesine tıkla.
2. Soldan **Pantheon Bulut Derleme (Windows .exe + Android .apk + OTA)** iş akışını seç.
3. Sağdaki **Run workflow** butonuna bas (sürüm varsayılan `1.0.0`).
4. 3 paralel iş çalışacak ve bitince sayfanın altındaki **Artifacts** bölümünden indirebileceksin:
   - **`pantheon-windows-exe`** → Windows kurulum `.exe` dosyası (sistem tepsisi + native bildirimli)
   - **`pantheon-android-apk`** → Android `.apk` dosyası (telefona doğrudan kurulabilir, OTA güncelleyici dahil)
   - **`pantheon-ota-bundle`** → İleride `.apk` yeniden kurmadan güncelleme için `pantheon-web.zip` + `version.json`

## 4. Verilerini Yeni Uygulamalara Aktar
- Windows `.exe` ve Android `.apk` kurulduktan sonra **Ayarlar → Yedekleme → Bulut Senkronizasyon** kısmına mevcut **Cloudflare eşleştirme kodunu** yapıştırıp **Şimdi Eşitle** demen yeterli — tüm notların, takvimin ve temaların saniyeler içinde gelir.

## 5. Sonraki Güncellemeler (Android OTA)
- İleride HTML/CSS/JS değişikliği yaptığımızda yeni `pantheon-web.zip` + `version.json` dosyalarını herhangi bir statik adrese (ör. Cloudflare Pages) koyup **Ayarlar → Yedekleme → Uygulama & Güncelleme** kısmına `version.json` linkini bir kez girmen yeterli; uygulama her açılışta yeni sürümü otomatik indirir.
