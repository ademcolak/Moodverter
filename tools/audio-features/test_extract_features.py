"""extract_features.py için sentezlenmiş sesle testler.

Koşmak için (bu klasörde):
    python -m pytest -q
ya da pytest olmadan:
    python test_extract_features.py
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np
import soundfile as sf

import extract_features as ef

SR = 22050
BPMS = (100, 120, 140)
DURATION_SEC = 40.0


def synth_click_track(bpm: float, duration_sec: float = DURATION_SEC, lead_silence_sec: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """Bilinen BPM'de tık dizisi + 220 Hz (La) ton. Dönen: (sinyal, tık zamanları sn)."""
    total = int(SR * duration_sec)
    t = np.arange(total) / SR
    y = 0.05 * np.sin(2 * np.pi * 220.0 * t)
    rng = np.random.default_rng(7)
    burst = int(0.03 * SR)
    envelope = np.exp(-np.arange(burst) / (0.006 * SR))
    click_times = []
    for k in range(int((duration_sec - lead_silence_sec) * bpm / 60.0)):
        click_time = lead_silence_sec + k * 60.0 / bpm
        start = int(round(click_time * SR))
        if start + burst >= total:
            break
        y[start:start + burst] += 0.6 * envelope * rng.standard_normal(burst)
        click_times.append(click_time)
    if lead_silence_sec > 0:
        y[: int(lead_silence_sec * SR)] = 0.0
    return np.clip(y, -1.0, 1.0), np.array(click_times)


def write_wav(path: Path, y: np.ndarray) -> None:
    sf.write(str(path), y, SR, subtype="PCM_16")


_CACHE: dict = {}


def fixture_data() -> dict:
    """Sentez + çıkarım pahalı; bir kez üretip testler arasında paylaş."""
    if _CACHE:
        return _CACHE
    workdir = Path(tempfile.mkdtemp(prefix="mv-audio-features-"))
    audio_dir = workdir / "audio"
    audio_dir.mkdir()
    clicks = {}
    for bpm in BPMS:
        y, click_times = synth_click_track(bpm)
        write_wav(audio_dir / f"click{bpm}.wav", y)
        clicks[f"click{bpm}"] = click_times
    y, click_times = synth_click_track(120, duration_sec=30.0, lead_silence_sec=6.0)
    write_wav(audio_dir / f"Sessiz Giris [silence120].wav", y)
    clicks["silence120"] = click_times
    write_wav(audio_dir / "kisa.wav", np.zeros(SR))  # 1 sn: analiz edilemez

    # 20 sn sakin bölüm, ardından 55 Hz bas + yüksek seviyeli bölüm ("drop").
    y, click_times = synth_click_track(120, duration_sec=40.0)
    t = np.arange(y.size) / SR
    loud = t >= 20.0
    y[~loud] *= 0.25
    y[loud] += 0.5 * np.sin(2 * np.pi * 55.0 * t[loud])
    write_wav(audio_dir / "drop120.wav", np.clip(y, -1.0, 1.0))
    clicks["drop120"] = click_times

    first = workdir / "first.json"
    second = workdir / "second.json"
    document = ef.run(str(audio_dir), None, str(first), 12, 6.0)
    ef.run(str(audio_dir), None, str(second), 12, 6.0)
    _CACHE.update(
        workdir=workdir, audio_dir=audio_dir, clicks=clicks, document=document, first=first, second=second,
        tracks={track["trackId"]: track for track in document["tracks"]},
    )
    return _CACHE


def nearest_distance(times: np.ndarray, references: np.ndarray) -> np.ndarray:
    return np.array([np.min(np.abs(references - value)) for value in times])


def test_tempo_bilinen_bpm_icin_yuzde_uc_icinde():
    data = fixture_data()
    for bpm in BPMS:
        tempo = data["tracks"][f"click{bpm}"]["tempoBpm"]
        assert abs(tempo - bpm) / bpm <= 0.03, f"{bpm} BPM icin tempo {tempo}"


def test_vuruslar_ve_momentler_tiklarla_ortusur():
    data = fixture_data()
    for bpm in BPMS:
        track = data["tracks"][f"click{bpm}"]
        clicks = data["clicks"][f"click{bpm}"]
        beat_distances = nearest_distance(np.array(track["beatTimesMs"]) / 1000.0, clicks)
        assert np.mean(beat_distances <= 0.05) >= 0.9, f"{bpm} BPM vurus hizasi zayif"

        assert len(track["moments"]) >= 3
        moment_times = np.array([moment["timeMs"] for moment in track["moments"]]) / 1000.0
        assert np.all(nearest_distance(moment_times, clicks) <= 0.06), f"{bpm} BPM moment hizasi zayif"
        assert all(abs(moment["bpmLocal"] - bpm) / bpm <= 0.03 for moment in track["moments"])


def test_ayni_girdi_ayni_cikti_deterministik():
    data = fixture_data()
    assert data["first"].read_bytes() == data["second"].read_bytes()


def test_sema_ve_boyutlar():
    data = fixture_data()
    document = data["document"]
    assert document["schema"] == "moodverter.audio-features"
    assert document["schemaVersion"] == 1
    assert document["extractor"]["embeddingDim"] == 16
    assert document["extractor"]["chromaDim"] == 12
    assert [track["trackId"] for track in document["tracks"]] == sorted(data["tracks"])

    for track in document["tracks"]:
        assert re.fullmatch(r"[0-9a-f]{64}", track["audioSha256"])
        assert track["durationMs"] > 0
        assert track["loudnessCurve"]["hopMs"] == 1000
        assert abs(len(track["loudnessCurve"]["rmsDb"]) - track["durationMs"] / 1000) <= 2
        times = [moment["timeMs"] for moment in track["moments"]]
        assert times == sorted(times)
        assert all(later - earlier >= 6000 for earlier, later in zip(times, times[1:]))
        assert all(0 <= boundary <= track["durationMs"] for boundary in track["sectionBoundariesMs"])
        for moment in track["moments"]:
            assert moment["eventType"] in ef.EVENT_TYPES
            assert 0.0 <= moment["eventConfidence"] <= 1.0
            assert 0.0 <= moment["onsetStrength"] <= 1.0
            assert len(moment["embedding"]) == 16 and len(moment["chroma"]) == 12
            assert abs(np.linalg.norm(moment["embedding"]) - 1.0) < 1e-3
            assert abs(np.linalg.norm(moment["chroma"]) - 1.0) < 1e-3
            assert -80.0 <= moment["loudnessRmsDb"] <= 0.0


def test_chroma_baskin_perde_la():
    data = fixture_data()
    for bpm in BPMS:
        for moment in data["tracks"][f"click{bpm}"]["moments"]:
            assert int(np.argmax(moment["chroma"])) == 9  # C=0 ... A=9


def test_olay_tipi_sezgiseli_tik_ve_sessizlik_kirilmasi():
    data = fixture_data()
    click_types = {moment["eventType"] for moment in data["tracks"]["click120"]["moments"]}
    assert click_types == {"percussive-hit"}

    silence_track = data["tracks"]["silence120"]
    first = silence_track["moments"][0]
    assert abs(first["timeMs"] - 6000) <= 150
    assert first["eventType"] == "silence-break"
    # Sessizlikten çıkış sonrasındaki düz bölüm build-up sanılmamalı.
    assert all(moment["eventType"] != "build-up" for moment in silence_track["moments"])
    # Vokal/çığlık bu sezgisellerle ayırt edilemez; hiç üretilmemeli.
    all_types = {m["eventType"] for t in data["document"]["tracks"] for m in t["moments"]}
    assert not all_types & {"vocal-hit", "scream-hit"}


def test_drop_ve_bolum_siniri_yuksek_bas_girisinde_bulunur():
    track = fixture_data()["tracks"]["drop120"]
    near_drop = [moment for moment in track["moments"] if abs(moment["timeMs"] - 20000) <= 300]
    assert len(near_drop) == 1
    assert near_drop[0]["eventType"] == "drop"
    assert near_drop[0]["atSectionBoundary"] is True
    assert any(abs(boundary - 20000) <= 1000 for boundary in track["sectionBoundariesMs"])
    assert abs(track["tempoBpm"] - 120) / 120 <= 0.03


def test_build_up_duzenli_yukseliste_bulunur():
    workdir = fixture_data()["workdir"]
    y, _ = synth_click_track(120, duration_sec=30.0)
    t = np.arange(y.size) / SR
    # 5. saniyeden 25. saniyeye -24 dB'den 0 dB'ye doğrusal (dB ölçeğinde) yükseliş.
    gain_db = np.interp(t, [0.0, 5.0, 25.0, 30.0], [-24.0, -24.0, 0.0, 0.0])
    path = workdir / "buildup.wav"
    write_wav(path, y * 10 ** (gain_db / 20.0))
    track = ef.extract_track_features(path, "buildup")
    rising = [moment for moment in track["moments"] if 14000 <= moment["timeMs"] <= 24000]
    assert rising and all(moment["eventType"] == "build-up" for moment in rising)


def test_emin_olunmayan_durumda_other_doner():
    event_type, confidence = ef.classify_event(
        onset_strength=0.2, pre_db=-20.0, post_db=-19.0, slope_db_per_sec=0.0,
        low_ratio_pre=0.1, low_ratio_post=0.1, low_ratio_onset=0.1, percussive_ratio=0.3,
    )
    assert event_type == "other"
    assert confidence < 0.45


def test_dosya_adi_esleme_manifest_ve_hata_kaydi():
    data = fixture_data()
    assert "silence120" in data["tracks"]  # `Ad [kimlik].wav` -> kimlik
    assert [failure["trackId"] for failure in data["document"]["failures"]] == ["kisa"]

    manifest = data["workdir"] / "manifest.json"
    manifest.write_text(json.dumps([{"trackId": "ozel-kimlik", "path": "audio/click120.wav"}]), encoding="utf-8")
    inputs = ef.resolve_inputs(None, str(manifest))
    assert [(track_id, path.name) for track_id, path in inputs] == [("ozel-kimlik", "click120.wav")]

    document = ef.run(None, str(manifest), str(data["workdir"] / "manifest-out.json"), 12, 6.0)
    assert document["tracks"][0]["trackId"] == "ozel-kimlik"
    reference = dict(data["tracks"]["click120"], trackId="ozel-kimlik")
    assert document["tracks"][0] == reference


def test_sikistirilmis_bicimler_okunur():
    """mp3/m4a/flac: wav'dan ffmpeg ile üretilir; ffmpeg yoksa atlanır (m4a zaten ffmpeg ile çözülür)."""
    if not shutil.which("ffmpeg"):
        raise unittest.SkipTest("ffmpeg PATH'te yok")
    workdir = Path(tempfile.mkdtemp(prefix="mv-audio-formats-"))
    y, _ = synth_click_track(120, duration_sec=20.0)
    write_wav(workdir / "kaynak.wav", y)
    for extension in (".mp3", ".m4a", ".flac"):
        path = workdir / f"click{extension}"
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(workdir / "kaynak.wav"), str(path)], check=True
        )
        track = ef.extract_track_features(path, "click")
        assert abs(track["tempoBpm"] - 120) / 120 <= 0.03, f"{extension} tempo {track['tempoBpm']}"
        assert abs(track["durationMs"] - 20000) <= 100, f"{extension} sure {track['durationMs']}"
        assert track["moments"], f"{extension} moment yok"


def test_betik_ag_ya_da_indirme_araci_kullanmaz():
    source = Path(ef.__file__).read_text(encoding="utf-8")
    assert not re.search(r"^\s*(import|from)\s+(requests|urllib|http|socket|subprocess|yt_dlp)\b", source, re.M)


if __name__ == "__main__":
    failed = 0
    for name, function in sorted(globals().items()):
        if name.startswith("test_") and callable(function):
            try:
                function()
                print(f"ok   {name}")
            except unittest.SkipTest as skipped:
                print(f"skip {name}: {skipped}")
            except AssertionError as error:
                failed += 1
                print(f"FAIL {name}: {error}")
    raise SystemExit(1 if failed else 0)
