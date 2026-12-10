# Kararlar

Yalnız sona eklenir.

## [2026-12-09] Asistan commit mesajı yazmaz
Neden: `AGENTS.md` kuralı: commit mesajlarını yalnız kullanıcı yazar; push öncesi
`pnpm run pipeline:quality` koşulur.
Kapsam: Tüm depo. `.beyin/` ve `AGENTS.md` değişikliği de commit edilmeden bırakıldı.

## [2026-12-09] Backlog tek kaynakta kalır
Neden: `AGENTS.md` backlog için `docs/PLAN.md` "Next" bölümünü tek kaynak sayıyor.
Kapsam: `.beyin/wiki/plan.md` inceleme bulgusu ve öneridir; kabul edilen maddeler `docs/PLAN.md` içine taşınır.

## [2026-12-09] Bu oturumda asistan commit atar
Neden: Proje sahibi bu oturumda yönetimi açıkça asistana devretti. "[2026-12-09] Asistan commit mesajı yazmaz"
kararının yerine geçer (o karar `AGENTS.md` kuralına dayanıyordu; kural metni değiştirilmedi).
Kapsam: Yalnız `claude/gercek-analiz` dalı. `main` dalına dokunulmaz, birleştirme ve push yapılmaz.

## [2026-12-09] Asistan commit istisnası `claude/gercek-veri-hazirlik` dalına genişledi
Neden: Üst ajan bu görevde commit atılmasını açıkça istedi. "[2026-12-09] Bu oturumda asistan commit atar"
kararının kapsamını genişletir; `AGENTS.md` kural metni değiştirilmedi.
Kapsam: Yalnız `claude/gercek-veri-hazirlik` dalı. `main` dalına dokunulmaz, birleştirme ve push yapılmaz.

## [2026-12-10] Asistan commit istisnası `claude/ses-bicimleri-kutuphane-girisi` dalına genişledi
Neden: Üst ajan bu görevde ayrı commit'ler atılmasını açıkça istedi. "[2026-12-09] Bu oturumda asistan commit atar"
kararının kapsamını genişletir; `AGENTS.md` kural metni değiştirilmedi.
Kapsam: Yalnız `claude/ses-bicimleri-kutuphane-girisi` dalı. Alt ajan `main`'e birleştirmez, push yapmaz.

## [2026-12-10] Yetki notu (üst ajanın yorumu)
Kullanıcı 2026-12-10'da "her şeye yetkin var, inisiyatif al" dedi. Üst ajanın yorumu: bu commit, merge, push ve geri
alınabilir tasarım kararlarını kapsar. Eşik/ağırlık ayarı ve gerçek baseline gerçek ses dosyalarını bekler.
Not: Bu, kullanıcının sözünün üst ajanca aktarılmış halidir; alt ajan kullanıcıdan doğrudan duymadı.

## [2026-12-10] m4a/aac için çıkarıcıya ffmpeg alt süreci eklenmedi
Neden: librosa'nın `audioread` yolu ffmpeg PATH'teyken m4a/aac'ı zaten okuyor; yeni kod ve bağımlılık gerekmedi.
Kapsam: `requirements.txt` librosa `<0.12` iken geçerli. librosa 1.0'a geçilirse bu karar yeniden ele alınır.

## [2026-12-10] Transition sayacı yalnız gösterimde düzeltildi
Neden: Bir şey çalmazken seed `library[0]`'a düşer ve adaylar gerçekten hesaplanır; seed'i kullanan başka akışlar incelenmedi, o yüzden dokunulmadı.
Kapsam: `TransitionPage` sayacı `currentTrack` yokken gizler. Seed ve aday hesabı değişmedi.

## [2026-12-10] Asistan commit istisnası `claude/yedek-ve-cli-tasima` dalına genişledi (ajan kararı)
Neden: Üst ajan bu görevde ayrı commit'ler atılmasını açıkça istedi. "[2026-12-09] Bu oturumda asistan commit atar"
kararının kapsamını genişletir; `AGENTS.md` kural metni değiştirilmedi.
Kapsam: Yalnız `claude/yedek-ve-cli-tasima` dalı. Alt ajan `main`'e birleştirmez, push yapmaz.

## [2026-12-10] Yedek anahtarları önekle seçer, liste tutmaz (ajan kararı)
Neden: Uygulamanın anahtarları altı dosyaya dağılmış; `clearYouTubeLocalData` zaten `moodverter_` önekini uygulama
alanı sayıyor. Önekle seçince yeni eklenen anahtar yedeğe kendiliğinden girer.
Kapsam: `src/services/local-data-backup.ts`. `moodverter_data_reset_20260209` yedeğe girmez ve içe aktarmada silinmez;
silinirse App açılışta tüm veriyi temizler.

## [2026-12-10] İçe aktarma mevcut verinin yerine yazar ve sayfayı yeniler (ajan kararı)
Neden: Birleştirme hangi kaydın kazanacağı sorusunu açar; yedekten dönüşte beklenen, dosyadaki durumun aynısıdır.
`service.ts` ve App durumu bellekte tutup depoya geri yazdığı için içe aktarmadan sonra sayfa yenilenir, yenilenene
kadar `Storage` yazmaları kapatılır. Yazma yarıda kalırsa önceki veri geri konur.
Kapsam: `DataBackupPanel`. Onay sayfa içi; `confirm()` kullanılmadı (otomasyonu kilitler).

## [2026-12-10] CLI'lar `tools/cli/` altında, test yardımcıları `tests/` altında kaldı (ajan kararı)
Neden: Görev yalnız taşımaydı. Üç CLI `tests/helpers/browser-mocks` ve `tests/node-shims.d.ts` kullanıyor; onları
taşımak testlerin tümüne dokunurdu.
Kapsam: `tools/cli/*.cli.ts`, `tsconfig.smoke.json` include, `.smoke-dist/tools/cli/` yolları.
