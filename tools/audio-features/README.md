# Çevrimdışı ses özelliği çıkarıcı

Uygulamadaki geçiş analizi varsayılan olarak **sentetiktir** (sesi okumaz). Bu araç, elinizdeki
**yerel** ses dosyalarından gerçek özellikleri çıkarır ve uygulamanın içe aktarabildiği bir JSON üretir.
İçe aktarılan parçalar `audio` kaynağıyla etiketlenir; diğerleri sentetik kalır.

> Bu betik internete çıkmaz, ses indirmez ve yt-dlp çağırmaz. Ses dosyalarını nasıl temin ettiğiniz
> sizin sorumluluğunuzdadır; yalnız kullanma hakkınız olan dosyaları işleyin.

## Kurulum

```bash
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

Python 3.10+ gerekir.

**Desteklenen biçimler.** Klasör modu şu uzantıları alır: `.wav`, `.flac`, `.ogg`, `.mp3`, `.m4a`,
`.aac`, `.opus`.

- `.wav`, `.flac`, `.ogg`, `.mp3`, `.opus`: libsndfile ile doğrudan okunur (`soundfile` paketiyle gelir;
  mp3 ve opus için libsndfile 1.1+ gerekir).
- `.m4a`, `.aac`: libsndfile okuyamaz; librosa `audioread` üzerinden **ffmpeg**'e düşer. `ffmpeg`
  PATH'te değilse bu dosyalar `failures[]` listesine `NoBackendError` ile yazılır, diğerleri işlenir.
  ffmpeg'in çözemediği bozuk bir dosya da aynı hatayı verir.

Sentez sinyalden ffmpeg ile üretilen dosyalarla denendi (Windows, libsndfile 1.2.2, librosa 0.11).
Kayıplı biçimlerde süre birkaç ms, moment sayısı bir iki adet oynayabilir; tempo aynı kalır.
librosa `audioread` yolunu 1.0 sürümünde kaldıracak. `requirements.txt` librosa'yı `<0.12` ile sınırlar,
o yüzden bugün sorun değil.

## Kullanım

```bash
# Klasör: trackId dosya adından alınır
python extract_features.py --input-dir ./sesler --output features.json

# Manifest: trackId -> dosya eşlemesi açıkça verilir
python extract_features.py --manifest manifest.json --output features.json
```

**trackId eşlemesi.** Uygulamada trackId, YouTube video kimliğidir. Klasör modunda dosya adı
`Herhangi Ad [VIDEO_ID].wav` biçimindeyse köşeli parantez içi, değilse uzantısız dosya adı kullanılır.
Manifest iki biçimde olabilir (göreli yollar manifest dosyasına göre çözülür):

```json
[{ "trackId": "VIDEO_ID", "path": "sesler/parca.wav" }]
```
```json
{ "VIDEO_ID": "sesler/parca.wav" }
```

Seçenekler: `--max-moments` (parça başına en çok moment, varsayılan 12), `--min-gap-sec`
(momentler arası en az süre, varsayılan 6).

Çıkan dosya uygulamada **Kütüphane** sekmesinin başlığındaki **Ses Özellikleri Yükle** düğmesiyle içe
aktarılır. Aynı düğme **Settings > Gelişmiş > Dataset & Veri** altında da durur.

İçe aktarmadan önce dosyanın hard gate karşısındaki durumuna bakmak için (depo kökünde):

```bash
pnpm run audio:report -- --input features.json
```

Olay tipi başına moment sayısını, `minEventConfidence` altında kalan momentleri ve parçalar arası
kaynak->hedef çiftlerinden kaçının hard gate'i geçtiğini (ret nedenleriyle) yazar. Yalnız sayar.

## Çıktı şeması (`moodverter.audio-features`, `schemaVersion: 1`)

| Alan | Açıklama |
| --- | --- |
| `schema`, `schemaVersion` | Uygulama bunları doğrular; uyuşmazsa dosyayı reddeder. |
| `extractor` | Araç sürümü, örnekleme hızı, `embeddingDim` (16), `chromaDim` (12), birimler. |
| `tracks[].trackId`, `durationMs`, `audioSha256` | Kimlik, süre, girdi dosyasının özeti. |
| `tracks[].tempoBpm`, `beatTimesMs` | Genel tempo ve vuruş zamanları. |
| `tracks[].sectionBoundariesMs` | Bölüm sınırı **tahmini** (vuruşa hizalı chroma+MFCC kümeleme). |
| `tracks[].loudnessRmsDb`, `loudnessCurve` | Genel RMS (dBFS) ve 1 sn adımlı RMS eğrisi. |
| `tracks[].moments[]` | Onset tabanlı aday momentler (aşağıda). |
| `failures[]` | İşlenemeyen dosyalar (`trackId`, `error`). |

Moment alanları: `timeMs`, `onsetStrength` (0-1), `loudnessRmsDb` (±1,5 sn pencere), `bpmLocal`
(±8 sn içindeki vuruşlardan), `chroma` (12, C=0, L2 normlu), `embedding` (16, MFCC 1-16 pencere
ortalaması, L2 normlu), `eventType`, `eventConfidence`, `atSectionBoundary`.

### Olay tipi sezgiseli ve sınırları

Sınıflama kural tabanlıdır ve bilerek temkinlidir:

- `silence-break`: öncesi sessiz (≤ -45 dB), sonrası duyulur.
- `drop`: seviye en az 6 dB sıçrar ve 150 Hz altı enerji payı artar.
- `build-up`: önceki 8 sn boyunca seviye düzenli yükselir, sıçrama yoktur.
- `bass-hit` / `percussive-hit`: güçlü onset; enerji bas ağırlıklı ya da perküsif.
- `other`: hiçbir kural tutmadı. Güven yalnız onset belirginliğini yansıtır (0,3-0,6).

`vocal-hit` ve `scream-hit` bu sezgisellerle güvenilir ayırt edilemediği için **hiç üretilmez**.
Embedding basit bir tını özetidir; öğrenilmiş bir model değildir. Eşikler sentezlenmiş sesle
doğrulandı, gerçek müzikle henüz kalibre edilmedi.

## Test

Testler ses indirmez; bilinen BPM'de tık dizisi + ton sentezler ve şunları doğrular: tempo ±%3,
vuruş/moment zamanlarının tıklarla örtüşmesi, aynı girdiyle bayt düzeyinde aynı çıktı, şema ve
boyutlar, sessizlik kırılması ve drop sezgiselleri. Bir test wav'ı ffmpeg ile mp3/m4a/flac'a çevirip
okur; ffmpeg yoksa atlanır.

```bash
python -m pytest -q            # bu klasörde
python test_extract_features.py  # pytest olmadan
```

`sample-output.json`, iki sentez parçadan üretilmiş örnek çıktıdır (şema örneği; uygulama
tarafındaki içe aktarma testleri de bunu okur).
