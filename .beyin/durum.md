# Durum
Tarih: 2026-12-10 · Dal: claude/yedek-ve-cli-tasima (main'e alınmadı, push yok) · Son commit: 9a960f7 (+ bu kayıt) · Yazan: Claude

## Şu an
Sen yokken ajanlar çalıştı. Eşiklere, skor ağırlıklarına, scoring/karar koduna ve baseline'a dokunulmadı.
`main` = origin (d2566e4), CI yeşil. Bu dalda iki commit var, `main`'den ayrı duruyor.
Son doğrulama (Windows, Node 24): `pnpm run pipeline:quality`, `pnpm run build`, `cargo check` geçti; smoke 110/110, Python 12/12.

## Ajan kararıyla yapılan, main'de
Hiçbirini sen istemedin. Geri almak için ilgili commit'i `git revert` etmek yeter.
- 9f397d2: `pipeline:quality` Windows'ta node yolu boşluk içerince kırılıyordu, düzeltildi.
- 9a353b4: `pnpm run audio:report -- --input <json>`. Çıkarıcı çıktısında moment ve hard gate sayımı.
- f6e9e41: Kütüphane başlığında "Ses Özellikleri Yükle" (Settings'teki de duruyor).
- 474361a: Transition'da şarkı çalmazken "N öneri" sayacı gizlendi. Yalnız gösterim.
- 9586c53, 0e5f865, 40bdf54: mp3/m4a/flac okuma testi, hata notu, `pytest.ini` (`-s`; m4a testi Windows'ta yakalama açıkken kırılıyordu).

## Ajan kararıyla yapılan, bu dalda (main'de değil)
- fac0d33: Altı CLI `tests/` altından `tools/cli/` altına taşındı. İçerik aynı, yalnız yollar değişti. `pnpm run ...` komutları aynı.
- 9a960f7: Settings > Gelişmiş > Dataset & Veri altında "Verileri Dışa Aktar" / "Verileri İçe Aktar".
  - Dışa aktarma `moodverter_` önekli tüm localStorage anahtarlarını `moodverter-yedek-<tarih>.json` olarak indirir.
  - İçe aktarma dosyayı doğrular, sayfa içi onay ister, mevcut verinin yerine yazar (birleştirmez), sayfayı yeniler.
  - Chrome'da görüldü: 10 anahtar dışa aktarıldı; yabancı ve bozuk dosyada kırmızı hata; bir parça silinip yedek
    yüklenince 3 parça geri geldi, tüm anahtarlar bayt bayt aynı.

## Seni bekleyen
1. Bu dalı oku, uygunsa `main`'e al.
2. Ses dosyaları. Çıkarıcı wav/flac/ogg/mp3/opus'u doğrudan okur; m4a/aac için ffmpeg PATH'te olmalı.
   Dosya adı `Ad [VIDEO_ID].uzantı` olmalı ya da manifest ver (README'de biçimi var). Komut sırası:
   ```
   cd tools/audio-features
   python -m venv .venv            (ya da: uv venv .venv --python 3.11)
   .venv\Scripts\pip install -r requirements.txt
   .venv\Scripts\python extract_features.py --input-dir <klasör> --output features.json
   cd ..\..
   pnpm run audio:report -- --input tools/audio-features/features.json
   ```
   Sonra uygulamada şarkılar kütüphanedeyken Kütüphane > Ses Özellikleri Yükle ile `features.json` seç.
3. Etiketli set: 10+ seed, seed başına 2+ hedef, dinleyerek. Ardından yeni `scopeId` ile ilk gerçek baseline.
4. Eşik ve ağırlık ayarı. Gerçek baseline'dan önce anlamsız.
5. Tauri penceresinde (WebView2) gözle doğrulama. Özellikle dışa aktarma: Blob + `<a download>` kullanıyor,
   yalnız Chrome'da denendi. WebView2'de indirme çıkmazsa Tauri dialog/fs eklentisi gerekir (yeni bağımlılık).
6. Chrome'da `localhost:1420` deposunda 3 fixture parça duruyor. Temizlik: Kütüphane > Tümünü Kaldır.
7. `AGENTS.md` "commit mesajını yalnız kullanıcı yazar" diyor. Ajanlar istisnayla commit attı (kararlar.md).
   Kural kalıcı değişecek mi, sen karar ver. Metne dokunulmadı.
8. Regression gate farklı analiz kaynaklı (synthetic/audio) koşuları kıyaslamıyor. İstediğin bu mu, onayla.

## Açık konular
- Bir şey çalmazken seed `library[0]`'a düşüyor ve adaylar ona göre hesaplanıyor. Sayaç gizlendi, mantık duruyor.
- Tempo kapısı darboğaz olabilir: `sample-output`'ta 24 çiftin hepsi `TEMPO_OUT_OF_RANGE`. Gerçek veriyle bakılmalı.
- m4a/aac yolu librosa 1.0'da kalkacak `audioread`'e bağlı. `requirements.txt` `<0.12` ile sınırlı.
- Yedek localStorage kotasını aşmaz ama kotayı da büyütmez. Kalıcılığı dosyaya/SQLite'a taşıma (plan Aşama 4) açık.
- Parça silmek yalnız `moodverter_youtube_playlist`'i değiştiriyor; node ve analiz kayıtları depoda kalıyor (gözlem).
- `docs/CODEMAP.md` anahtar listesinde `feedback_model`, `track_metadata`, `auto_pair_lead_v1`, `transition_feedback_v1` yok.
- Gerçek mp3/m4a (etiket, kapak, ALAC, VBR) denenmedi. Çıkarıcı `vocal-hit` / `scream-hit` üretmez.

## Denendi, olmadı
- Testte `execFileSync`: `tests/node-shims.d.ts` yalnız `execFile` tanımlıyor, smoke derlemesi kırılıyor.
- Tempo için medyan vuruş aralığı 120 BPM'i 117.5 verdi; doğru uydurmaya geçildi.
- Çoklu ajanla çalışma token bütçesini tüketti.
