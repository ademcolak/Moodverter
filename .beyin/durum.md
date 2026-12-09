# Durum
Tarih: 2026-12-09 · Dal: main · Son commit: 99f8b75 · Yazan: Claude

## Şu an
Üst ajan dalı bağımsız doğruladı (testleri yeniden koştu) ve `main`'e ileri sararak birleştirdi. `main` GitHub'ın önünde; push bekliyor (bu ortamdan push engelli, kullanıcı atacak). Aşağıdaki dal ve birleştirme notları birleştirme öncesine aittir.
`claude/gercek-analiz` dalı `main` (e1154dd) üzerine 9 commit + bu checkpoint. `main` değişmedi, push yapılmadı.
Gerçek ses özelliklerinin sisteme girebileceği yol kuruldu; varsayılan analiz hâlâ sentetik ve artık öyle etiketli.
Doğrulama (Linux VM, Node 22): `tsc --noEmit` temiz, `eslint src` temiz, smoke 105/105, Python testleri 11/11.
Koşulamadı: `pnpm run pipeline:quality` (pnpm yok), `vite build`, Tauri/Rust derlemesi, uygulamanın kendisi.
Yeni arayüz parçaları (uyarı etiketi, "Ses Özellikleri Yükle") yalnız typecheck + lint ile doğrulandı, ekranda görülmedi.

## Yapılan
- Aşama 0: her node/analiz durumu/baseline koşusu kaynağını taşıyor (`synthetic` / `audio`, özet: `mixed`).
  Analiz sağlayıcı zinciri arkasında (`analyzeTrack`, `registerTransitionAnalysisProvider`).
- Aşama 1A: `tools/audio-features/` Python çıkarıcı (librosa) + sentez sesle testler + örnek çıktı.
- İçe aktarma: `audio-features.ts` (doğrulama/çevirme), `audio-features-import.ts`, kütüphane sekmesinde düğme.
- Belgeler: `docs/PLAN.md` "Önemli Not", `docs/CODEMAP.md`; `tsconfig.node.tsbuildinfo` takipten çıktı.
- Ayrıntı ve tuzaklar: wiki/gercek-analiz.md.

## Sıradaki
1. Windows'ta dalı aç: `pnpm run pipeline:quality` + `pnpm run build`, uygulamada yeni düğmeyi ve etiketi gözle doğrula.
2. Gerçek müzikle kanıt: 20-30 şarkının yerel sesinden özellik çıkar, içe aktar, sezgisel eşiklerine bak
   (şimdiye dek yalnız sentez sesle doğrulandı).
3. Etiketli seti 10+ seed x 2 hedefe çıkar; yeni `scopeId` ile ilk gerçek baseline (wiki/plan.md Aşama 2).
4. Gate eşiklerini ve ağırlıkları gerçek veriyle gözden geçir (bu dalda bilerek dokunulmadı).

## Açık konular
- Ses dosyalarının temini kullanıcıda; araç indirme yapmaz. Kullanım koşulları kararı hâlâ kullanıcıda.
- `ANALYSIS_VERSION` 2'de bırakıldı: sentetik değerler değişmedi, eski kayıtlar okunurken `synthetic` etiketleniyor.
- Regression gate artık farklı analiz kaynaklı koşuları kıyaslamıyor; istenen davranış bu mu, onay bekliyor.
- Çıkarıcı `vocal-hit` / `scream-hit` üretmez; emin olmadığı momentte `other` + düşük güven verir.
  Hard gate (`minEventConfidence` 0.45) bu momentleri eleyebilir; gerçek veride aday sayısına bakılmalı.
- Tempo kestirilemeyen parça içe aktarmada reddedilir, sentetikte kalır.
- `AGENTS.md` içindeki "commit mesajını yalnız kullanıcı yazar" kuralı metinde duruyor; bu oturum için
  kararlar.md'de istisna kaydı var. Kural kalıcı değişecekse `AGENTS.md` güncellenmeli.
- macOS için yt-dlp ikilisi yok (değişmedi).

## Denendi, olmadı
- Tempo için medyan vuruş aralığı: kare nicemlemesi yüzünden 120 BPM'i 117.5 verdi; doğru uydurmaya geçildi.
- Kare düzeyinde RMS eğimiyle build-up: vuruş dalgalanması yüzünden tutmadı; 1 sn yumuşatma + korelasyon şartı eklendi.
- (Önceki oturum) Çoklu ajanla çalışma token bütçesini tüketti.
