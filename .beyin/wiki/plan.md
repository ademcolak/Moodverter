# İnceleme ve plan (2026-12-09)

Kapsam: e1154dd. Typecheck, lint ve smoke testler koşuldu; uygulama çalıştırılmadı, dinleme yapılmadı.

## Temel sorun: analiz gerçek değil
`src/services/transition/analyzer.ts` (`extractTransitionNodesV1`) sesi hiç okumuyor.
- Moment zamanları her şarkıda sabit oranlarda: sürenin %14, %32, %52, %72 ve %90'ı.
- Olay tipi, yerel BPM, loudness, embedding ve chroma; şarkı kimliği, adı ve sanatçısının hash'inden
  türetilen sözde rastgele değerler.
- `docs/CODEMAP.md` bunu "mock-benzeri" diye not ediyor, ama Phase 03-05 boyunca kurulan her şey
  (scoring v2 tempo/harmonik uyum, hard gate, karar politikası, tuning döngüsü, Bottom-3 takibi,
  Hit@3/Hit@5 regresyon kapısı) bu değerlerin üzerinde çalışıyor.
Sonuç: ağırlık ayarı sesle ilişkisi olmayan sayılara uyum sağlıyor. Hit@K'deki iyileşme gerçek geçiş
kalitesine çevrilemez. Altyapı (kapılar, benchmark, raporlar) sağlam ve yeniden kullanılabilir; eksik
olan girdinin kendisi.

## Diğer bulgular
- Etiketli set küçük: belgelerdeki son koşu 5 seed, 3'ü etiketli. Hedef olan 10 seed x 2 hedef açık duruyor.
- Geçiş tek oynatıcıyla "pseudo-crossfade": önce kıs, sonra değiştir. İki parçanın üst üste bindiği gerçek
  geçiş yok.
- Büyük dosyalar: `transition/service.ts` 3269, `App.tsx` 2361, `providers/youtube.ts` 1476 satır.
- Komut satırı araçları (`tuning-loop.cli.ts`, `offline-tuning-assistant.cli.ts`, rapor CLI'ları) `tests/`
  altında duruyor; test değil, araç.
- Kalıcılık `localStorage`. Etiketler, benchmark geçmişi ve geri bildirim orada; WebView verisi silinirse gider.
- yt-dlp ikilisi yalnız Windows için mevcut; macOS elle indirme gerektiriyor.
- `tsconfig.node.tsbuildinfo` git'te takip ediliyor (derleme artığı).
- `docs/PLAN.md` başlığındaki son güncelleme tarihi 2026-03-03.

## Plan

### Aşama 0: Dürüst zemin
- Analiz için arayüz tanımla; mevcut üreticiyi `synthetic` kaynak etiketiyle işaretle, arayüzde göster.
- `docs/PLAN.md` içine "analiz sentetik, mevcut baseline'lar yalnız altyapı testi" notu.
- Kabul: her node kaynağını (`synthetic` / `audio`) taşır; benchmark raporu bunu yazar.

### Aşama 1: Gerçek özellik çıkarımı
İki yol var, karar kullanıcıda:
- A) Çevrimdışı: `dataset:pipeline` içinde Python (librosa ya da essentia) ile onset, tempo, RMS,
  chroma ve bölüm sınırları çıkarılır, JSON'a yazılır, uygulama import eder. Hızlı kanıt; uygulama
  içinde yeni şarkı analiz edilemez.
- B) Uygulama içi: Rust tarafında ses çözme + DSP, Tauri komutuyla. Kalıcı çözüm; daha çok iş.
Öneri: önce A ile 20-30 şarkılık sette kanıt, sonuç iyiyse B.
- Moment zamanları sabit oran yerine onset ve bölüm sınırlarından gelir.
- `ANALYSIS_VERSION` artar; mevcut otomatik yeniden analiz devreye girer.
- Kabul: aynı şarkı iki kez analiz edilince aynı sonuç; BPM bilinen 10 şarkıda kabul edilebilir hata.

### Aşama 2: Baseline'ı yeniden kur
- Etiketli set: en az 10 seed, seed başına en az 2 hedef; etiketler dinlenerek verilir.
- Yeni `scopeId` ile ilk gerçek baseline. Eski koşular karşılaştırmaya alınmaz.
- Kabul: benchmark kapıları gerçek özelliklerle geçer ya da neden geçmediği raporlanır.

### Aşama 3: Tuning
- Mevcut Bottom-3 ve tuning döngüsü, bu kez gerçek veriyle. Ağırlıklar sıfırdan gözden geçirilir.

### Aşama 4: Kod sağlığı (Aşama 1 ile paralel yürüyebilir)
- `service.ts`: scoring, gating, karar, kalıcılık ve benchmark ayrı modüllere.
- `App.tsx`: durum mantığı hook'lara.
- CLI araçları `tests/` dışına (`tools/`); `smoke:compile` kapsamı buna göre.
- `tsconfig.node.tsbuildinfo` takipten çıkar.
- Kalıcılık dosyaya ya da SQLite'a; dışa/içe aktarma.

### Aşama 5: Oynatma
- İki oynatıcıyla gerçek üst üste bindirme ve crossfade.
- Geçiş zamanlaması gerçek vuruş konumuna hizalanır.

### Aşama 6: Paketleme
- Platforma göre yt-dlp indiren betik, macOS derlemesi, sürüm notları.
