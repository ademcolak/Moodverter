# Durum
Tarih: 2026-12-09 · Dal: main · Son commit: 3525a4e (+ bu kayıt) · Yazan: Claude

## Şu an
`main` (9f397d2) origin'e push edildi, CI yeşil. `claude/gercek-veri-hazirlik` üst ajanca doğrulanıp `main`'e alındı ve push edildi; CI yine yeşil.
Chrome'da `localhost:1420` localStorage'ında doğrulamadan kalan 3 uydurma parça duruyor (kullanıcı temizleyecek).
Arayüz parçaları ekranda görüldü, gerçek veri için sayım komutu hazır. Gerçek ses dosyaları hâlâ kullanıcıda;
eşiklere dokunulmadı, gerçek baseline koşulmadı.
Doğrulama (Windows, Node 24): `pnpm run pipeline:quality` geçti (build ve smoke dahil).

## Yapılan
- Arayüz doğrulaması, vite dev (1420) + Chrome ile; Tauri penceresi açılmadı (görecek araç yok).
  - "Ses Özellikleri Yükle" **Settings > Gelişmiş > Dataset & Veri** altında, Kütüphane sekmesinde değil.
    README düzeltildi.
  - Boş kütüphanede `sample-output.json`: "0 şarkı gerçek ses analizine geçti, 2 kütüphanede yok."
  - Üç fixture parça "Dataset JSON Yükle" ile eklenince Transition sekmesinde amber "Sentetik analiz" etiketi;
    sample-output yeniden yüklenince "2 şarkı gerçek ses analizine geçti." ve etiket "Kısmen sentetik analiz".
- `pnpm run audio:report -- --input <features.json>`: olay tipi başına moment, `minEventConfidence` altındaki
  moment, parçalar arası kaynak->hedef çiftlerinden hard gate'i geçenler ve ret nedenleri.
  Uygulamanın `applyHardGate` ve varsayılan eşiklerini kullanır. Smoke testi var.

## Sıradaki
1. Kullanıcı ses dosyalarını verince:
   `python tools/audio-features/extract_features.py --input-dir <klasör> --output features.json`
   ardından `pnpm run audio:report -- --input features.json`.
2. Rapora göre sezgisel ve gate eşiklerini gözden geçir (kullanıcı kararıyla).
3. Etiketli seti 10+ seed x 2 hedefe çıkar; yeni `scopeId` ile ilk gerçek baseline (wiki/plan.md Aşama 2).

## Açık konular
- Chrome'da `localhost:1420` localStorage'ında 3 fixture parça kaldı (temizleme izni reddedildi). Tauri uygulamasının
  verisi ayrı, etkilenmez. Temizlemek için: Chrome'da Settings > Gelişmiş > Veriyi Temizle.
- Tauri penceresinde (WebView2) gözle doğrulama yapılmadı; aynı React kodu tarayıcıda görüldü.
- sample-output'ta 24 çiftin hepsi `TEMPO_OUT_OF_RANGE` ile eleniyor (120 ve 100 BPM sentez parça). Gerçek veride
  güven kapısından önce tempo kapısı darboğaz olabilir; rapor ikisini ayrı gösterir.
- Transition sekmesi şarkı çalmazken "Önce bir şarkı çal" yanında "2 öneri" sayacı gösteriyor (eski sayım kalıyor).
- Ses dosyalarının temini kullanıcıda; araç indirme yapmaz.
- Regression gate farklı analiz kaynaklı koşuları kıyaslamıyor; istenen davranış bu mu, onay bekliyor.
- Çıkarıcı `vocal-hit` / `scream-hit` üretmez; emin olmadığı momentte `other` + düşük güven verir.
- Tempo kestirilemeyen parça içe aktarmada reddedilir, sentetikte kalır.
- `AGENTS.md` "commit mesajını yalnız kullanıcı yazar" diyor; istisnalar dal bazında kararlar.md'de.
  Kural kalıcı değişecekse `AGENTS.md` güncellenmeli.
- macOS için yt-dlp ikilisi yok (değişmedi).

## Denendi, olmadı
- Tempo için medyan vuruş aralığı: kare nicemlemesi yüzünden 120 BPM'i 117.5 verdi; doğru uydurmaya geçildi.
- Kare düzeyinde RMS eğimiyle build-up: vuruş dalgalanması yüzünden tutmadı; 1 sn yumuşatma + korelasyon şartı eklendi.
- Testte `execFileSync`: `tests/node-shims.d.ts` yalnız `execFile` tanımlıyor, smoke derlemesi kırıldı.
- (Önceki oturum) Çoklu ajanla çalışma token bütçesini tüketti.
