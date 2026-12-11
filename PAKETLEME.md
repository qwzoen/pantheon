# Pantheon — Bulut Paketleme & Yayınlama Rehberi

Bilgisayarına Rust, Android Studio veya Java kurmadan **GitHub Actions** (`.github/workflows/build.yml`) üzerinden tek tıkla **Web OTA paketi**, **Windows kurulum (`.exe`)** ve **Android kurulum (`.apk`)** üretebilirsin.

---

## 1. GitHub Reposu Kurulumu
1. GitHub reponda yalnızca **`.github/workflows/build.yml`** dosyasının bulunduğundan emin ol (eski/ikinci bir `.yml` iş akışı varsa Actions sekmesinde çift görünmemesi için sil).
2. OTA güncellemelerinin uygulama içinden doğrudan indirilebilmesi için reponun **Public** olması önerilir (`ota-latest` GitHub Release bağlantısı authentication gerektirmez).

---

## 2. Sürüm Numarasını Eşitleme (Yeni Yayın Öncesi)
Yeni bir `.exe` veya `.apk` derlemeden önce sürümü artırmak istersen:
```bash
npm run version:sync -- 1.0.4
```
Bu komut `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `js/26-native-ota.js` (`APP_VERSION`) ve `js/16-ayarlar-paneli.js` yedek sürüm bilgisini otomatik günceller. Ardından dosyaları GitHub Desktop üzerinden **Commit → Push** yap.

> **Önemli:** İsteğe bağlı olarak Android derleme işinde tag / input ile geçici sürüm versen bile kalıcı olarak `npm run version:sync` kullanmak tüm kaynakları uyumlu tutar.

---

## 3. Bulut Derlemeyi Başlatma (GitHub Actions)
1. GitHub reponda **Actions → Pantheon Bulut Derleme (Windows .exe + Android .apk + OTA)** sekmesini aç.
2. **Run workflow** butonuna tıkla; isteğe bağlı ayarları seç:
   - `version`: Boş bırakılırsa `package.json` sürümü kullanılır (`v` öneki olsa da otomatik temizlenir).
   - `ota_manifest_url`: Boş bırakılırsa otomatik olarak `https://github.com/<kullanici>/<repo>/releases/download/ota-latest/version.json` bağlanır.
   - `build_windows`: Windows `.exe` derlemesini aç/kapat.
   - `build_android`: Android `.apk` derlemesini aç/kapat.
   - Alternatif tetikleme: `git tag v1.0.4 && git push origin v1.0.4` yaptığında da aynı workflow otomatik başlar.

### İş Akışı Çıktıları (4 Adım)
1. **`build-ota-bundle`**: `scripts/prepare-dist.mjs` ile temiz `dist/` hazırlar (build'e özel ikon PNG'lerini dışlar), `pantheon-web.zip` ve `version.json` üretir.
2. **`build-windows-exe`**: Tauri 2 + `rust-cache` kullanarak `Pantheon-Setup.exe` (NSIS kurulumu) derler.
3. **`build-android-apk`**: Capacitor Android projesini kurar, `scripts/inject-android-widgets.mjs` ile 7 yerel widget + alarm alıcısını enjekte eder, sürüm adına göre `versionCode` ve `versionName` yaması yapıp `app-debug.apk` üretir.
4. **`publish-release`**: `version.json`, `pantheon-web.zip` ve (derlendiyse) `Pantheon-Setup.exe` dosyalarını atomik olarak **`ota-latest`** GitHub Release etiketine yükler. Android `.apk` ise `pantheon-android-apk` workflow artifact'ından indirilir.

---

## 4. Kalıcı Android İmza Anahtarı (`ANDROID_DEBUG_KEYSTORE_B64` — İsteğe Bağlı)
Workflow varsayılan olarak `.android/debug.keystore` dosyasını oluşturup GitHub Actions cache'ine kaydeder. Cache süresi dolsa bile yeni `.apk` sürümlerini eskisini kaldırmadan doğrudan üzerine kurabilmek için tek seferlik imza anahtarı sabitleyebilirsin:
1. İlk başarılı derlemeden veya yerelden `~/.android/debug.keystore` dosyanı base64'e çevir.
2. GitHub Repo → **Settings → Secrets and variables → Actions** altına **`ANDROID_DEBUG_KEYSTORE_B64`** adıyla secret olarak ekle.

---

## 5. Bulut Senkronizasyon (Cloudflare Worker)
- `sync-worker/src/worker.js` değişikliklerinden sonra Cloudflare Worker'ını yeniden deploy et (`sync-worker/KURULUM.md` adımlarına göre `wrangler deploy`).
- Kurulumdan sonra yeni cihazda **Ayarlar → Yedekleme → Bulut Senkronizasyon** alanına mevcut eşleştirme kodunu girip **Şimdi Eşitle** dediğinde tüm çalışma alanın, takvimin ve skinlerin yüklenir.
