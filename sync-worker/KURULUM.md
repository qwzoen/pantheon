# Pantheon Sync — 5 Dakikada Ücretsiz Cloudflare Kurulumu (Kartsız, 5 GB)

Bu klasör, PC ve Android telefonun arasında **uçtan uca şifreli (AES-256-GCM)** veri senkronizasyonu sağlayan hafif Cloudflare Worker + D1 sunucusunu içerir.

- **Maliyet:** \$0 (Cloudflare Workers + D1 ücretsiz katman — **kredi kartı istemez**, 5 GB depolama, 5M okuma/gün)
- **Gizlilik:** Tüm notlar, takvim ve görseller cihazdan çıkmadan önce AES-256-GCM ile şifrelenir; Cloudflare sunucusu bile içeriği okuyamaz.

---

## Kurulum (Tarayıcıdan — Komut Satırı Gerektirmez)

1. [dash.cloudflare.com](https://dash.cloudflare.com) adresinde ücretsiz hesap aç (veya giriş yap).
2. Sol menüden **Storage & Databases → D1 SQL Database → Create** tıkla:
   - Adı: `pantheon-sync-db` → **Create**.
3. Sol menüden **Compute (Workers) → Workers & Pages → Create → Create Worker**:
   - Adı: `pantheon-sync` → **Deploy** → ardından **Edit Code** tıkla.
   - `sync-worker/src/worker.js` dosyasının tüm içeriğini yapıştır ve **Deploy** tıkla.
4. Worker ayarlarından (**Settings → Bindings → Add**):
   - **D1 Database** seç → Variable name: `DB`, Database: `pantheon-sync-db` → **Save**.
5. Worker ayarlarından (**Settings → Variables and Secrets → Add**):
   - Type: **Secret** → Variable name: `SYNC_TOKEN` → Value: kendi belirlediğin uzun rastgele bir anahtar (örn. 32 karakter) → **Save**.
   - *(Tablolar ilk istekte otomatik oluşturulur; ekstra SQL çalıştırmana bile gerek yok.)*
6. Worker'ın üstündeki URL'yi kopyala (örn. `https://pantheon-sync.<kullanici>.workers.dev`).

---

## Pantheon'a Bağlama (PC + Telefon)

1. **PC'de:** `Ayarlar → Yedekleme → Bulut Senkron (PC ↔ Mobil)` bölümünü aç.
   - **Sunucu URL'si**, **Erişim Anahtarı (`SYNC_TOKEN`)** ve kendi **Şifreleme Parolanı (E2EE)** gir.
   - **Bağlantıyı Test Et** → **Senkronu Etkinleştir** → **Şimdi Eşitle**.
2. **Telefonda:** PC'deki **"Eşleştirme Kodu Kopyala"** butonuna bas, kodu kendine gönder ve telefonda **"Eşleştirme Kodu Yapıştır"** ile tek seferde bağla. Bitti!
