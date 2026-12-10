#!/usr/bin/env python3
"""Moodverter çevrimdışı ses özelliği çıkarıcı.

YEREL ses dosyalarını okur ve uygulamanın içe aktarabildiği şemalı bir JSON üretir
(schema: moodverter.audio-features, schemaVersion: 1).

Bu betik internete çıkmaz, ses indirmez, yt-dlp çağırmaz. Ses dosyalarını temin etmek
kullanıcının sorumluluğundadır.

Kullanım:
    python extract_features.py --input-dir ./sesler --output features.json
    python extract_features.py --manifest manifest.json --output features.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
from pathlib import Path

import numpy as np

SCHEMA_NAME = "moodverter.audio-features"
SCHEMA_VERSION = 1
EXTRACTOR_NAME = "moodverter-audio-features"
EXTRACTOR_VERSION = "0.1.0"

SAMPLE_RATE = 22050
N_FFT = 2048
HOP_LENGTH = 512
EMBEDDING_DIM = 16  # uygulamadaki TransitionNode.embedding boyutu
CHROMA_DIM = 12
SUPPORTED_EXTENSIONS = (".wav", ".flac", ".ogg", ".mp3", ".m4a", ".aac", ".opus")
EVENT_TYPES = (
    "scream-hit",
    "drop",
    "vocal-hit",
    "build-up",
    "bass-hit",
    "silence-break",
    "percussive-hit",
    "other",
)
SILENCE_DB = -80.0
BRACKET_ID_PATTERN = re.compile(r"\[([A-Za-z0-9_-]{6,})\]\s*$")


def _round(value: float, digits: int = 6) -> float:
    value = float(value)
    if not math.isfinite(value):
        return 0.0
    rounded = round(value, digits)
    return 0.0 if rounded == 0 else rounded


def _to_db(amplitude: np.ndarray | float) -> np.ndarray | float:
    return np.maximum(20.0 * np.log10(np.maximum(amplitude, 1e-10)), SILENCE_DB)


def _l2_normalize(vector: np.ndarray) -> np.ndarray:
    norm = float(np.linalg.norm(vector))
    if norm < 1e-12:
        return np.zeros_like(vector)
    return vector / norm


def track_id_from_path(path: Path) -> str:
    """Dosya adından trackId: sonda `[kimlik]` varsa o, yoksa uzantısız dosya adı."""
    stem = path.stem.strip()
    match = BRACKET_ID_PATTERN.search(stem)
    return match.group(1) if match else stem


def resolve_inputs(input_dir: str | None, manifest: str | None) -> list[tuple[str, Path]]:
    pairs: dict[str, Path] = {}

    if manifest:
        manifest_path = Path(manifest)
        raw = json.loads(manifest_path.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            entries = [{"trackId": key, "path": value} for key, value in raw.items()]
        elif isinstance(raw, list):
            entries = raw
        else:
            raise ValueError("Manifest bir liste ya da {trackId: yol} nesnesi olmalı.")
        for entry in entries:
            if not isinstance(entry, dict):
                raise ValueError("Manifest girdisi nesne olmalı: {trackId, path}.")
            track_id = str(entry.get("trackId", "")).strip()
            raw_path = str(entry.get("path", "")).strip()
            if not track_id or not raw_path:
                raise ValueError("Manifest girdisinde trackId ve path zorunlu.")
            file_path = Path(raw_path)
            if not file_path.is_absolute():
                file_path = manifest_path.parent / file_path
            if track_id in pairs:
                raise ValueError(f"Manifestte yinelenen trackId: {track_id}")
            pairs[track_id] = file_path

    if input_dir:
        directory = Path(input_dir)
        if not directory.is_dir():
            raise ValueError(f"Klasör bulunamadı: {input_dir}")
        for file_path in sorted(directory.iterdir()):
            if not file_path.is_file() or file_path.suffix.lower() not in SUPPORTED_EXTENSIONS:
                continue
            track_id = track_id_from_path(file_path)
            if track_id in pairs:
                raise ValueError(f"Aynı trackId birden fazla dosyada: {track_id}")
            pairs[track_id] = file_path

    if not pairs:
        raise ValueError("İşlenecek ses dosyası bulunamadı (--input-dir ya da --manifest verin).")

    missing = [str(path) for path in pairs.values() if not path.is_file()]
    if missing:
        raise ValueError(f"Dosya bulunamadı: {missing[0]}")
    return sorted(pairs.items(), key=lambda item: item[0])


def _window_mean(values: np.ndarray, center: int, before: int, after: int) -> np.ndarray:
    start = max(0, center - before)
    end = min(values.shape[-1], center + after)
    if end <= start:
        return np.zeros(values.shape[:-1])
    return values[..., start:end].mean(axis=-1)


def _window_rms_db(rms: np.ndarray, start: int, end: int) -> float:
    start = max(0, start)
    end = min(len(rms), end)
    if end <= start:
        return SILENCE_DB
    return float(_to_db(math.sqrt(float(np.mean(rms[start:end] ** 2)))))


def _tempo_from_beats(beat_times: np.ndarray) -> float | None:
    """Vuruş zamanlarına doğru uydurup periyodu bulur (kare nicemlemesine medyan aralıktan daha dayanıklı)."""
    if len(beat_times) < 4:
        return None
    slope = float(np.polyfit(np.arange(len(beat_times)), beat_times, 1)[0])
    if not math.isfinite(slope) or slope <= 0:
        return None
    return 60.0 / slope


def classify_event(
    *,
    onset_strength: float,
    pre_db: float,
    post_db: float,
    slope_db_per_sec: float,
    low_ratio_pre: float,
    low_ratio_post: float,
    low_ratio_onset: float,
    percussive_ratio: float,
) -> tuple[str, float]:
    """Olay tipi için dürüst, kural tabanlı sezgisel sınıflama.

    Yalnız sinyalden makul güvenle ayırt edilebilen tipler üretilir. Vokal ve çığlık
    (`vocal-hit`, `scream-hit`) bu sezgisellerle güvenilir ayırt edilemediği için HİÇ
    üretilmez. Kural tutmazsa `other` döner; `other` için güven yalnız onset belirginliğini
    yansıtır (0.3-0.6).
    """
    jump_db = post_db - pre_db

    if pre_db <= -45.0 and post_db >= -35.0:
        confidence = 0.6 + 0.3 * min(1.0, (post_db - pre_db) / 40.0)
        return "silence-break", confidence

    low_gain = low_ratio_post - low_ratio_pre
    if jump_db >= 6.0 and low_gain >= 0.08:
        confidence = 0.5 + 0.2 * min(1.0, (jump_db - 6.0) / 6.0) + 0.2 * min(1.0, low_gain / 0.3)
        return "drop", confidence

    if slope_db_per_sec >= 0.6 and jump_db < 6.0 and post_db > -40.0:
        confidence = 0.45 + 0.3 * min(1.0, (slope_db_per_sec - 0.6) / 1.2)
        return "build-up", confidence

    if onset_strength >= 0.5 and low_ratio_onset >= 0.5:
        confidence = 0.45 + 0.2 * onset_strength + 0.2 * min(1.0, (low_ratio_onset - 0.5) / 0.3)
        return "bass-hit", confidence

    if onset_strength >= 0.5 and percussive_ratio >= 0.6:
        confidence = 0.45 + 0.2 * onset_strength + 0.2 * min(1.0, (percussive_ratio - 0.6) / 0.3)
        return "percussive-hit", confidence

    return "other", 0.3 + 0.3 * onset_strength


def select_moments(
    onset_frames: np.ndarray,
    strengths: np.ndarray,
    frame_times: np.ndarray,
    boundary_times: list[float],
    duration_sec: float,
    max_moments: int,
    min_gap_sec: float,
) -> list[int]:
    """En belirgin onset'leri, aralarında en az `min_gap_sec` olacak şekilde seçer."""
    candidates = []
    for frame, strength in zip(onset_frames.tolist(), strengths.tolist()):
        time_sec = float(frame_times[frame])
        if time_sec < 1.0 or time_sec > duration_sec - 2.0:
            continue
        near_boundary = any(abs(time_sec - boundary) <= 1.0 for boundary in boundary_times)
        salience = strength + (0.25 if near_boundary else 0.0)
        candidates.append((salience, frame))

    # Deterministik sıralama: önce belirginlik (azalan), eşitlikte zaman (artan).
    candidates.sort(key=lambda item: (-item[0], item[1]))
    selected: list[int] = []
    for _, frame in candidates:
        time_sec = float(frame_times[frame])
        if all(abs(time_sec - float(frame_times[other])) >= min_gap_sec for other in selected):
            selected.append(frame)
        if len(selected) >= max_moments:
            break
    return sorted(selected)


def extract_track_features(
    path: Path,
    track_id: str,
    *,
    max_moments: int = 12,
    min_gap_sec: float = 6.0,
) -> dict:
    import librosa  # geç içe aktarma: --help hızlı kalsın

    y, sr = librosa.load(str(path), sr=SAMPLE_RATE, mono=True)
    if y.size < SAMPLE_RATE * 3:
        raise ValueError("Ses 3 saniyeden kısa; analiz edilemez.")
    duration_sec = float(y.size) / sr

    magnitude = np.abs(librosa.stft(y, n_fft=N_FFT, hop_length=HOP_LENGTH))
    power = magnitude**2
    frame_count = magnitude.shape[1]
    frame_times = librosa.frames_to_time(np.arange(frame_count), sr=sr, hop_length=HOP_LENGTH)
    frames_per_sec = sr / HOP_LENGTH

    rms = librosa.feature.rms(S=magnitude, frame_length=N_FFT, hop_length=HOP_LENGTH)[0]
    mel = librosa.feature.melspectrogram(S=power, sr=sr, n_mels=64)
    mel_db = librosa.power_to_db(mel, ref=1.0, top_db=None)
    onset_env = librosa.onset.onset_strength(S=mel_db, sr=sr, hop_length=HOP_LENGTH)
    mfcc = librosa.feature.mfcc(S=mel_db, n_mfcc=EMBEDDING_DIM + 1)[1:]
    chroma = librosa.feature.chroma_stft(S=power, sr=sr, n_fft=N_FFT, hop_length=HOP_LENGTH)

    frequencies = librosa.fft_frequencies(sr=sr, n_fft=N_FFT)
    total_energy = power.sum(axis=0) + 1e-12
    low_ratio = power[frequencies < 150.0].sum(axis=0) / total_energy
    harmonic, percussive = librosa.decompose.hpss(magnitude)
    percussive_energy = (percussive**2).sum(axis=0)
    percussive_ratio = percussive_energy / (percussive_energy + (harmonic**2).sum(axis=0) + 1e-12)

    # Tempo ve vuruşlar
    tempo_raw, beat_frames = librosa.beat.beat_track(
        onset_envelope=onset_env, sr=sr, hop_length=HOP_LENGTH, units="frames"
    )
    tempo_bpm = float(np.atleast_1d(tempo_raw)[0])
    beat_times = frame_times[beat_frames] if len(beat_frames) else np.array([])
    tempo_bpm = _tempo_from_beats(beat_times) or tempo_bpm
    if not math.isfinite(tempo_bpm) or tempo_bpm <= 0:
        tempo_bpm = 0.0

    # Bölüm sınırları: vuruşa hizalı chroma+MFCC üzerinde zaman kısıtlı kümeleme (tahmin).
    boundary_times: list[float] = []
    segment_count = int(min(8, max(2, round(duration_sec / 30.0))))
    if len(beat_frames) >= segment_count * 4:
        stacked = np.vstack([
            librosa.util.normalize(chroma, axis=0),
            librosa.util.normalize(mfcc, axis=0),
        ])
        synced = librosa.util.sync(stacked, beat_frames, aggregate=np.median)
        boundaries = librosa.segment.agglomerative(synced, segment_count)
        sync_frames = librosa.util.fix_frames(beat_frames, x_min=0)
        for boundary in boundaries.tolist():
            if boundary <= 0 or boundary >= len(sync_frames):
                continue
            boundary_times.append(float(frame_times[min(sync_frames[boundary], frame_count - 1)]))
    boundary_times = sorted(set(boundary_times))

    # Onset tabanlı aday momentler
    onset_frames = librosa.onset.onset_detect(
        onset_envelope=onset_env, sr=sr, hop_length=HOP_LENGTH, units="frames", backtrack=False
    )
    reference = float(np.percentile(onset_env, 99)) if onset_env.size else 0.0
    if reference <= 1e-9:
        reference = float(onset_env.max()) if onset_env.size else 1.0
    strengths = np.clip(onset_env[onset_frames] / max(reference, 1e-9), 0.0, 1.0)
    strength_by_frame = dict(zip(onset_frames.tolist(), strengths.tolist()))
    selected_frames = select_moments(
        onset_frames, strengths, frame_times, boundary_times, duration_sec, max_moments, min_gap_sec
    )

    half_window = int(round(1.5 * frames_per_sec))
    context = int(round(3.0 * frames_per_sec))
    guard = int(round(0.1 * frames_per_sec))
    slope_span = int(round(8.0 * frames_per_sec))
    # Eğim için 1 sn'lik hareketli ortalama: tek tek vuruşların dalgalanması eğimi bozmasın.
    smooth_span = max(1, int(round(frames_per_sec)))
    smooth_power = np.convolve(rms**2, np.ones(smooth_span) / smooth_span, mode="same")
    rms_db_frames = np.asarray(_to_db(np.sqrt(smooth_power)))

    moments = []
    for frame in selected_frames:
        time_sec = float(frame_times[frame])
        pre_db = _window_rms_db(rms, frame - context, frame - guard)
        post_db = _window_rms_db(rms, frame + guard, frame + context)

        slope_start = max(0, frame - slope_span)
        slope = 0.0
        if frame - slope_start >= int(2 * frames_per_sec):
            segment = rms_db_frames[slope_start:frame]
            segment_times = frame_times[slope_start:frame]
            # Yükseliş "düzenli" olmalı: pencere sessizlik içermemeli ve doğruya iyi uymalı.
            # Aksi halde sessizlikten çıkış gibi basamaklar build-up sanılır.
            if float(segment.min()) > -60.0 and float(np.std(segment)) > 1e-6:
                correlation = float(np.corrcoef(segment_times, segment)[0, 1])
                if math.isfinite(correlation) and correlation >= 0.7:
                    slope = float(np.polyfit(segment_times, segment, 1)[0])

        local_beats = beat_times[np.abs(beat_times - time_sec) <= 8.0] if len(beat_times) else np.array([])
        bpm_local = _tempo_from_beats(local_beats) or tempo_bpm

        onset_strength = float(strength_by_frame.get(frame, 0.0))
        event_type, event_confidence = classify_event(
            onset_strength=onset_strength,
            pre_db=pre_db,
            post_db=post_db,
            slope_db_per_sec=slope,
            low_ratio_pre=float(_window_mean(low_ratio, frame - context // 2, context // 2, 0)),
            low_ratio_post=float(_window_mean(low_ratio, frame, 0, context // 2)),
            low_ratio_onset=float(_window_mean(low_ratio, frame, 0, 5)),
            percussive_ratio=float(percussive_ratio[max(0, frame - 2):frame + 3].max()),
        )

        chroma_local = _l2_normalize(_window_mean(chroma, frame, half_window, half_window))
        embedding = _l2_normalize(_window_mean(mfcc, frame, half_window, half_window))

        moments.append({
            "timeMs": int(round(time_sec * 1000)),
            "onsetStrength": _round(onset_strength, 4),
            "loudnessRmsDb": _round(_window_rms_db(rms, frame - half_window, frame + half_window), 3),
            "bpmLocal": _round(bpm_local, 3),
            "eventType": event_type,
            "eventConfidence": _round(min(0.95, max(0.0, event_confidence)), 4),
            "atSectionBoundary": any(abs(time_sec - boundary) <= 1.0 for boundary in boundary_times),
            "chroma": [_round(value) for value in chroma_local.tolist()],
            "embedding": [_round(value) for value in embedding.tolist()],
        })

    # Kısa pencere loudness eğrisi (1 sn adım)
    curve_hop = int(round(frames_per_sec))
    loudness_curve = [
        _round(_window_rms_db(rms, start, start + curve_hop), 2)
        for start in range(0, frame_count, curve_hop)
    ]

    return {
        "trackId": track_id,
        "audioSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "durationMs": int(round(duration_sec * 1000)),
        "tempoBpm": _round(tempo_bpm, 3),
        "beatTimesMs": [int(round(float(value) * 1000)) for value in beat_times.tolist()],
        "sectionBoundariesMs": [int(round(value * 1000)) for value in boundary_times],
        "loudnessRmsDb": _round(float(_to_db(math.sqrt(float(np.mean(rms**2))))), 3),
        "loudnessCurve": {"hopMs": 1000, "rmsDb": loudness_curve},
        "moments": moments,
    }


def build_document(tracks: list[dict], failures: list[dict]) -> dict:
    import librosa

    return {
        "schema": SCHEMA_NAME,
        "schemaVersion": SCHEMA_VERSION,
        "extractor": {
            "name": EXTRACTOR_NAME,
            "version": EXTRACTOR_VERSION,
            "librosaVersion": librosa.__version__,
            "sampleRate": SAMPLE_RATE,
            "hopLength": HOP_LENGTH,
            "embeddingDim": EMBEDDING_DIM,
            "embeddingKind": "mfcc-1-16-window-mean-l2",
            "chromaDim": CHROMA_DIM,
            "chromaKind": "stft-window-mean-l2 (C=0)",
            "loudnessUnit": "dBFS-RMS",
            "eventTypes": list(EVENT_TYPES),
        },
        "tracks": tracks,
        "failures": failures,
    }


def run(input_dir: str | None, manifest: str | None, output: str, max_moments: int, min_gap_sec: float) -> dict:
    inputs = resolve_inputs(input_dir, manifest)
    tracks: list[dict] = []
    failures: list[dict] = []
    for index, (track_id, path) in enumerate(inputs, start=1):
        print(f"[{index}/{len(inputs)}] {track_id}", file=sys.stderr)
        try:
            tracks.append(
                extract_track_features(path, track_id, max_moments=max_moments, min_gap_sec=min_gap_sec)
            )
        except Exception as error:  # tek dosya hatası tüm koşuyu düşürmesin
            message = f"{type(error).__name__}: {error}"
            if type(error).__name__ == "NoBackendError":  # audioread: mesajı boş gelir
                message += "dosya çözülemedi. .m4a/.aac için ffmpeg PATH'te olmalı; ffmpeg varsa dosya bozuk olabilir."
            failures.append({"trackId": track_id, "error": message})
            print(f"  HATA: {message}", file=sys.stderr)

    document = build_document(tracks, failures)
    output_path = Path(output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(document, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    return document


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Yerel ses dosyalarından Moodverter özellik JSON'u üretir.")
    parser.add_argument("--input-dir", help="Ses dosyalarının bulunduğu klasör (alt klasörlere inilmez).")
    parser.add_argument("--manifest", help="trackId -> dosya eşlemesi içeren JSON.")
    parser.add_argument("--output", required=True, help="Yazılacak JSON dosyası.")
    parser.add_argument("--max-moments", type=int, default=12, help="Parça başına en çok moment (varsayılan 12).")
    parser.add_argument("--min-gap-sec", type=float, default=6.0, help="Momentler arası en az süre (varsayılan 6 sn).")
    args = parser.parse_args(argv)

    if args.max_moments < 1 or args.max_moments > 32:
        parser.error("--max-moments 1 ile 32 arasında olmalı.")
    try:
        document = run(args.input_dir, args.manifest, args.output, args.max_moments, args.min_gap_sec)
    except ValueError as error:
        print(f"Hata: {error}", file=sys.stderr)
        return 2

    print(
        f"Tamamlandı: {len(document['tracks'])} parça, {len(document['failures'])} hata -> {args.output}",
        file=sys.stderr,
    )
    return 0 if document["tracks"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
