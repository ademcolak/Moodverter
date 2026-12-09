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
