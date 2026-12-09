# Gerçek ses analizi yolu (2026-12-09)

Koddan okunabilen ayrıntı burada yok; yalnız kararların nedeni ve tuzaklar var.
Kullanım: `tools/audio-features/README.md`. Akış: `docs/CODEMAP.md` bölüm 4-B2.

## Neden böyle
- **İçe aktarılan özellikler node olarak saklanır**, ayrı bir özellik deposu yok. Böylece scoring, retrieval ve
  kalıcılık hiç değişmeden çalışıyor. Bedeli: "Veriyi Temizle" sonrası dosya yeniden yüklenmeli.
- **`audio` parça korunur.** Kütüphaneye yeniden ekleme ve `ensureTrackAnalyzed` her fırsatta sentetik analizi
  çağırıyor; koruma olmasa gerçek veri sessizce ezilirdi. `ANALYSIS_VERSION` artışı da `audio` parçayı silmez,
  çünkü o sürüm sentetik üreticinin sürümü; JSON'un kendi `schemaVersion` alanı var.
- **Kütüphanede olmayan parça içe aktarılmaz.** Aday havuzu "node'u olan her parça" olduğu için, kütüphanede
  olmayan bir parça çalınamayan hedef olarak önerilirdi.
- **Farklı kaynaklı koşular kıyaslanmaz.** Sentetik Hit@K ile gerçek Hit@K aynı ölçek değil; regression gate
  yalnız aynı kaynak etiketli (synthetic/audio/mixed) önceki koşuya bakar.
- **`runMode` ile karıştırma.** `runMode: 'synthetic' | 'real'` runtime örneklerinin (oynatma ölçümleri) kaynağıdır;
  analiz kaynağı ayrı alandır (`analysisSourceSummary`).

## Tuzaklar
- Sezgisel eşikleri (drop 6 dB, sessizlik -45 dB, build-up 0.6 dB/sn) sentez sesle seçildi. Gerçek, sıkıştırılmış
  (mastering'li) müzikte seviye farkları çok daha küçük olur; `drop` ve `build-up` büyük olasılıkla az tetiklenir.
- `other` momentlerinin güveni 0.3-0.6. Hard gate eşiği 0.45 iki ucun en küçüğüne bakıyor; zayıf onset'li
  `other` momentleri elenir. Gerçek veride "aday bulunamadı" görülürse ilk bakılacak yer burası.
- Embedding MFCC ortalamasıdır; kosinüs benzerlikleri sentetik rastgele vektörlere göre çok daha yüksek ve
  birbirine yakın çıkar. `embeddingSimilarity` ağırlığı gerçek veride ayırt ediciliğini yitirebilir.
- Gerçek loudness aralığı sentetikten (-18..-6 dB) geniştir; `maxLoudnessJumpDb` 9 daha sık tetiklenebilir.
- `.mp3`/`.m4a` okumak için sistemde çözücü gerekir; test yalnız `.wav` ile yapıldı.
- Çıktı aynı makinede bayt düzeyinde deterministik; farklı librosa/numpy sürümleri arasında küçük sayısal
  farklar olabilir (JSON `extractor.librosaVersion` taşır).

## Ortam notu
- Linux VM'de `$HOME` kardeş ajanlarla paylaşılıyor; ortak adlı yardımcı betikler (`gc.sh` gibi) birbirini ezebilir.
  Yardımcı dosyaları depoya özel bir alt klasörde tut.
