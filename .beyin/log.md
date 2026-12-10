# Log

Yalnız sona eklenir. Başlık biçimi: `## [YYYY-AA-GG] tür | başlık`

## [2026-12-09] kur | .beyin kuruldu
main zaten güncel (e1154dd). Typecheck, lint ve smoke testler koşuldu. Analizin sentetik olduğu saptandı, plan yazıldı.

## [2026-12-09] geliştirme | Analiz kaynağı etiketi ve gerçek ses özelliği yolu
Dal: claude/gercek-analiz (main'e dokunulmadı). Aşama 0 (kaynak etiketi, sağlayıcı arayüzü, rapor ve arayüz uyarısı),
Aşama 1A (Python çıkarıcı + sentez testleri), JSON içe aktarma servisi ve düğmesi, belgeler. Smoke 87 -> 105,
Python 11 test. pipeline:quality, build ve uygulama bu ortamda koşulamadı.

## [2026-12-09] birlestir | Dal main'e alındı
Üst ajan testleri yeniden koşup dalı `main`'e ileri sardı. Push kullanıcıda.

## [2026-12-09] doğrulama | Arayüz ekranda görüldü, audio:report eklendi
Dal: claude/gercek-veri-hazirlik. Vite dev + Chrome ile sentetik etiket ve "Ses Özellikleri Yükle" görüldü
(düğme Settings > Gelişmiş altında). `pnpm run audio:report` eklendi, sample-output ile denendi. pipeline:quality geçti.

## [2026-12-09] birleştirme | claude/gercek-veri-hazirlik doğrulandı, main'e alındı, push edildi; CI yeşil.

## [2026-12-10] geliştirme | Ses biçimleri sınandı, Kütüphane'ye yükleme girişi, sayaç düzeltmesi
Dal: claude/ses-bicimleri-kutuphane-girisi. Sentez mp3/m4a/flac/ogg/opus/aac okundu (m4a/aac ffmpeg ister), test ve
README eklendi. "Ses Özellikleri Yükle" Kütüphane başlığına da kondu. Transition'da çalmazken sayaç gizlendi.
İkisi Chrome'da görüldü. pipeline:quality geçti, Python 12 test.

## [2026-12-10] birleştirme | claude/ses-bicimleri-kutuphane-girisi doğrulandı, main'e alındı, push edildi; CI yeşil. pytest.ini eklendi (m4a testi yakalama açıkken kırılıyordu).

## [2026-12-10] geliştirme | Yerel veri yedeği ve CLI taşıma
Dal: claude/yedek-ve-cli-tasima (fac0d33, 9a960f7). CLI'lar `tools/cli/` altına taşındı. Settings > Gelişmiş'e
"Verileri Dışa Aktar / İçe Aktar" eklendi, saf mantık `local-data-backup.ts` içinde, 4 smoke test. Chrome'da
dışa aktarma, bozuk/yabancı dosya hatası, onay ve geri yükleme görüldü. pipeline:quality, build, cargo check geçti;
smoke 110, Python 12. Tauri penceresinde denenmedi.

## [2026-12-10] birleştirme | claude/yedek-ve-cli-tasima doğrulandı (pipeline, build), main'e alındı, push edildi.
