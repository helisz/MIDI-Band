#!/usr/bin/env python3
"""
BAUHAUS BAND · Local MP3 → Multi-Track MIDI Converter
=====================================================
Separates an MP3 (or WAV/M4A/FLAC/OGG) into instrument stems using Meta Demucs,
transcribes each melodic stem to MIDI notes via Spotify Basic Pitch, classifies
the drum stem into GM percussion lanes (Kick/Snare/Tom/Hi-Hat/Crash), merges
everything into a clean multi-track .mid file, and optionally uploads both the
original audio and paired .mid directly to your Supabase Cloud Library.

Usage:
  python convert.py song.mp3
  python convert.py song.mp3 --upload --folder Pop
  python convert.py ./my_mp3s --stems 6 --upload --folder "J-Pop"
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import ssl
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac"}
SUPABASE_BUCKET = "midi-files"


@dataclass(frozen=True)
class StemSpec:
    name: str
    track_label: str
    gm_program: int
    min_midi: int
    max_midi: int
    onset_threshold: float
    frame_threshold: float
    min_note_len_ms: float
    monophonic: bool
    min_rms: float


# Tuned per-stem transcription profiles matched to BAUHAUS BAND's midiParser.ts archetypes
STEM_SPECS: Dict[str, StemSpec] = {
    "vocals": StemSpec(
        name="vocals",
        track_label="Vocals",
        gm_program=52,  # Choir Aahs -> vocal archetype
        min_midi=48,    # C3
        max_midi=84,    # C6
        onset_threshold=0.56,
        frame_threshold=0.36,
        min_note_len_ms=95.0,
        monophonic=True,
        min_rms=0.008,
    ),
    "bass": StemSpec(
        name="bass",
        track_label="Bass",
        gm_program=33,  # Electric Bass (finger) -> bass archetype
        min_midi=28,    # E1
        max_midi=55,    # G3
        onset_threshold=0.50,
        frame_threshold=0.32,
        min_note_len_ms=85.0,
        monophonic=True,
        min_rms=0.010,
    ),
    "piano": StemSpec(
        name="piano",
        track_label="Piano",
        gm_program=0,   # Acoustic Grand Piano -> keys archetype
        min_midi=33,    # A1
        max_midi=96,    # C7
        onset_threshold=0.54,
        frame_threshold=0.34,
        min_note_len_ms=75.0,
        monophonic=False,
        min_rms=0.008,
    ),
    "guitar": StemSpec(
        name="guitar",
        track_label="Guitar",
        gm_program=25,  # Acoustic Guitar (steel) -> guitar archetype
        min_midi=40,    # E2
        max_midi=88,    # E6
        onset_threshold=0.54,
        frame_threshold=0.34,
        min_note_len_ms=75.0,
        monophonic=False,
        min_rms=0.008,
    ),
    "other": StemSpec(
        name="other",
        track_label="Synth & Strings",
        gm_program=81,  # Lead 2 (sawtooth) -> synth archetype
        min_midi=36,    # C2
        max_midi=96,    # C7
        onset_threshold=0.58,
        frame_threshold=0.38,
        min_note_len_ms=85.0,
        monophonic=False,
        min_rms=0.010,
    ),
}


def find_repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in [here.parent, here.parent.parent, here.parent.parent.parent]:
        if (parent / "package.json").exists():
            return parent
    return here.parent


def load_dotenv_file(env_path: Path) -> Dict[str, str]:
    values: Dict[str, str] = {}
    if not env_path.exists():
        return values
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        values[k] = v
    return values


def resolve_supabase_config() -> Tuple[str, str]:
    repo_root = find_repo_root()
    env_file = load_dotenv_file(repo_root / ".env.local")
    if not env_file:
        env_file = load_dotenv_file(repo_root / ".env")
    url = (os.environ.get("VITE_SUPABASE_URL") or env_file.get("VITE_SUPABASE_URL") or "").rstrip("/")
    key = os.environ.get("VITE_SUPABASE_ANON_KEY") or env_file.get("VITE_SUPABASE_ANON_KEY") or ""
    return url, key


def sanitize_stem_name(stem: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "_", stem)
    cleaned = re.sub(r"_+", "_", cleaned).strip("_")
    return cleaned or "track"


def clean_display_title(stem: str) -> str:
    cleaned = re.sub(r"[_]+", " ", stem)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned or "Untitled"


def detect_torch_device(preferred: str) -> str:
    if preferred != "auto":
        return preferred
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            return "cuda"
        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


def run_demucs(audio_path: Path, work_dir: Path, model_name: str, device: str) -> Dict[str, Path]:
    cmd = [
        sys.executable,
        "-m",
        "demucs.separate",
        "-n",
        model_name,
        "-d",
        device,
        "-o",
        str(work_dir),
        str(audio_path),
    ]
    print(f"  [Demucs] Separating stems with {model_name} on {device}...")
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if result.returncode != 0:
        if device == "mps":
            print("  [Demucs] MPS fallback triggered; retrying on CPU...")
            return run_demucs(audio_path, work_dir, model_name, "cpu")
        raise RuntimeError(f"Demucs failed:\n{result.stdout[-1500:]}")

    stem_dir = work_dir / model_name / audio_path.stem
    if not stem_dir.exists():
        # Demucs occasionally normalizes folder names; fall back to first child under model dir
        model_dir = work_dir / model_name
        subdirs = [p for p in model_dir.iterdir() if p.is_dir()] if model_dir.exists() else []
        if not subdirs:
            raise RuntimeError(f"Demucs output directory not found under {model_dir}")
        stem_dir = subdirs[0]

    stems: Dict[str, Path] = {}
    for wav in sorted(stem_dir.glob("*.wav")):
        stems[wav.stem.lower()] = wav
    return stems


def estimate_bpm_and_duration(audio_path: Path) -> Tuple[float, float]:
    import librosa  # type: ignore
    import numpy as np  # type: ignore

    y, sr = librosa.load(str(audio_path), sr=22050, mono=True)
    duration = float(len(y)) / float(sr) if sr > 0 else 0.0
    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
    if isinstance(tempo, np.ndarray):
        bpm = float(tempo.flat[0]) if tempo.size > 0 else 120.0
    else:
        bpm = float(tempo)

    # Fold extreme double/half-time estimates into a comfortable band tempo range
    while bpm < 68.0 and bpm > 0:
        bpm *= 2.0
    while bpm > 182.0:
        bpm /= 2.0
    if not (40.0 <= bpm <= 220.0):
        bpm = 120.0
    return round(bpm, 1), duration


def compute_wav_rms(wav_path: Path) -> float:
    import numpy as np  # type: ignore
    import soundfile as sf  # type: ignore

    audio, _ = sf.read(str(wav_path), dtype="float32")
    if audio.size == 0:
        return 0.0
    return float(np.sqrt(np.mean(np.square(audio))))


def filter_monophonic_notes(notes: List[Tuple[float, float, int, float]]) -> List[Tuple[float, float, int, float]]:
    """
    For monophonic leads (vocals, bass), trims or suppresses weak overlapping notes
    so the Bauhaus singer/bassist plays crisp single-line phrases.
    Input/Output tuple: (start_sec, end_sec, pitch, amplitude)
    """
    if not notes:
        return []
    ordered = sorted(notes, key=lambda n: (n[0], -n[3]))
    kept: List[Tuple[float, float, int, float]] = []

    for start, end, pitch, amp in ordered:
        if not kept:
            kept.append((start, end, pitch, amp))
            continue
        p_start, p_end, p_pitch, p_amp = kept[-1]
        if start < p_end:
            # Simultaneous onset: keep stronger voice
            if abs(start - p_start) < 0.045:
                if amp > p_amp:
                    kept[-1] = (start, end, pitch, amp)
                continue
            # Truncate previous note cleanly at new onset
            trimmed_end = max(p_start + 0.05, start - 0.008)
            kept[-1] = (p_start, trimmed_end, p_pitch, p_amp)
        kept.append((start, end, pitch, amp))

    return kept


def split_lead_and_harmony(
    notes: List[Tuple[float, float, int, float]]
) -> Tuple[List[Tuple[float, float, int, float]], List[Tuple[float, float, int, float]]]:
    """
    Separates polyphonic vocal detections into a clean monophonic Lead Vocal line
    (favoring higher/stronger melody notes) and a secondary Backing Harmony layer.
    """
    if not notes:
        return [], []
    ordered = sorted(notes, key=lambda n: (n[0], -n[2], -n[3]))
    lead: List[Tuple[float, float, int, float]] = []
    harmony: List[Tuple[float, float, int, float]] = []

    for start, end, pitch, amp in ordered:
        if not lead:
            lead.append((start, end, pitch, amp))
            continue
        p_start, p_end, p_pitch, p_amp = lead[-1]
        if start < p_end:
            # Simultaneous or overlapping note -> higher/stronger stays in lead, other goes to harmony
            if abs(start - p_start) < 0.08:
                if (pitch > p_pitch and amp >= p_amp * 0.65) or amp > p_amp * 1.25:
                    harmony.append(lead[-1])
                    lead[-1] = (start, end, pitch, amp)
                else:
                    harmony.append((start, end, pitch, amp))
                continue
            if end <= p_end + 0.05 and pitch < p_pitch:
                harmony.append((start, end, pitch, amp))
                continue
            trimmed_end = max(p_start + 0.05, start - 0.008)
            lead[-1] = (p_start, trimmed_end, p_pitch, p_amp)
        lead.append((start, end, pitch, amp))

    return lead, filter_monophonic_notes(harmony)


def split_by_pitch_register(
    notes: List[Tuple[float, float, int, float]],
    default_split: int = 60,
    min_per_side: int = 14,
    min_spread: int = 10,
) -> Optional[Tuple[List[Tuple[float, float, int, float]], List[Tuple[float, float, int, float]]]]:
    """
    Splits a polyphonic instrument (Piano or Guitar) into Upper (melody/lead) and
    Lower (chords/rhythm) registers only when pitch spread & note counts justify 2 performers.
    """
    if len(notes) < min_per_side * 2:
        return None
    pitches = sorted(n[2] for n in notes)
    p10 = pitches[int(len(pitches) * 0.1)]
    p90 = pitches[int(len(pitches) * 0.9)]
    if (p90 - p10) < min_spread:
        return None

    median_pitch = pitches[len(pitches) // 2]
    # Blend natural instrument split point with song's actual median register
    split_pitch = int(round(default_split * 0.45 + median_pitch * 0.55))
    upper = [n for n in notes if n[2] >= split_pitch]
    lower = [n for n in notes if n[2] < split_pitch]
    if len(upper) < min_per_side or len(lower) < min_per_side:
        return None
    return upper, lower


def build_instrument(
    pretty_midi_mod,
    notes: List[Tuple[float, float, int, float]],
    gm_program: int,
    name: str,
):
    inst = pretty_midi_mod.Instrument(program=gm_program, is_drum=False, name=name)
    for start_s, end_s, pitch, amp in notes:
        vel = max(36, min(120, int(round(42 + amp * 82))))
        inst.notes.append(
            pretty_midi_mod.Note(
                velocity=vel,
                pitch=pitch,
                start=round(start_s, 4),
                end=round(max(start_s + 0.05, end_s), 4),
            )
        )
    return inst


def split_other_stem_textures(
    pretty_midi_mod,
    notes: List[Tuple[float, float, int, float]],
    min_track_notes: int = 12,
) -> List[Any]:
    """
    Splits the rich Demucs 'other' stem (strings, brass, synth lead, pads, bells/harp)
    into up to 4 distinct Bauhaus Band instrument tracks using note sustain & register:
      - Sustained (>= 0.42s) -> Violin Strings (high/mid) + Cello Strings (low)
      - Rhythmic / Lead (< 0.42s) -> Brass & Synth Lead (mid) + Harp & Vibraphone (high sparkle)
    """
    sustained = [n for n in notes if (n[1] - n[0]) >= 0.42]
    melodic = [n for n in notes if (n[1] - n[0]) < 0.42]

    tracks: List[Any] = []

    # 1. Sustained pads / strings
    if len(sustained) >= min_track_notes:
        split_str = split_by_pitch_register(sustained, default_split=58, min_per_side=12, min_spread=12)
        if split_str:
            high_str, low_str = split_str
            tracks.append(build_instrument(pretty_midi_mod, high_str, 40, "Violin Strings"))
            tracks.append(build_instrument(pretty_midi_mod, low_str, 42, "Cello Strings"))
        else:
            avg_p = sum(n[2] for n in sustained) / len(sustained)
            if avg_p < 56:
                tracks.append(build_instrument(pretty_midi_mod, sustained, 42, "Cello Strings"))
            else:
                tracks.append(build_instrument(pretty_midi_mod, sustained, 48, "Violin Strings"))

    # 2. Punchy lead / brass / high arpeggios
    if len(melodic) >= min_track_notes:
        high_sparkle = [n for n in melodic if n[2] >= 72]
        mid_lead = [n for n in melodic if n[2] < 72]
        if len(high_sparkle) >= min_track_notes and len(mid_lead) >= min_track_notes:
            tracks.append(build_instrument(pretty_midi_mod, mid_lead, 62, "Brass & Synth Lead"))
            tracks.append(build_instrument(pretty_midi_mod, high_sparkle, 46, "Harp & Vibes"))
        elif len(melodic) >= min_track_notes:
            avg_m = sum(n[2] for n in melodic) / len(melodic)
            if avg_m >= 74:
                tracks.append(build_instrument(pretty_midi_mod, melodic, 11, "Vibraphone Sparkle"))
            else:
                tracks.append(build_instrument(pretty_midi_mod, melodic, 81, "Synth & Brass Lead"))

    # Fallback: if splitting left too few notes in buckets, return unified track
    if not tracks and len(notes) >= 6:
        tracks.append(build_instrument(pretty_midi_mod, notes, 81, "Synth & Strings"))

    return tracks


def transcribe_melodic_stem(
    wav_path: Path,
    spec: StemSpec,
    song_duration: float,
    bp_model_path: str,
    ensemble_mode: bool = False,
) -> List[Any]:
    import librosa  # type: ignore
    import pretty_midi  # type: ignore
    from basic_pitch.inference import predict  # type: ignore

    rms = compute_wav_rms(wav_path)
    if rms < spec.min_rms:
        print(f"  [Skip] {spec.name:7s} is nearly silent (RMS={rms:.4f})")
        return []

    min_hz = float(librosa.midi_to_hz(spec.min_midi))
    max_hz = float(librosa.midi_to_hz(spec.max_midi))

    print(f"  [MIDI] Transcribing {spec.name:7s} (RMS={rms:.3f})...")
    _, _, note_events = predict(
        str(wav_path),
        model_or_model_path=bp_model_path,
        onset_threshold=spec.onset_threshold,
        frame_threshold=spec.frame_threshold,
        minimum_note_length=spec.min_note_len_ms,
        minimum_frequency=min_hz,
        maximum_frequency=max_hz,
        melodia_trick=True,
    )

    cleaned: List[Tuple[float, float, int, float]] = []
    min_dur_sec = spec.min_note_len_ms / 1000.0
    for ev in note_events:
        start_s = max(0.0, float(ev[0]))
        end_s = min(song_duration, float(ev[1]))
        pitch = int(round(float(ev[2])))
        amp = float(ev[3])
        if end_s - start_s < min_dur_sec:
            continue
        if pitch < spec.min_midi or pitch > spec.max_midi:
            continue
        if amp < 0.14:
            continue
        cleaned.append((start_s, end_s, pitch, amp))

    if len(cleaned) < 6:
        print(f"  [Skip] {spec.name:7s} produced too few notes ({len(cleaned)})")
        return []

    # --- Standard 4/6-stem mode: 1 instrument per physical stem ---
    if not ensemble_mode:
        if spec.monophonic:
            cleaned = filter_monophonic_notes(cleaned)
        if len(cleaned) < 6:
            return []
        inst = build_instrument(pretty_midi, cleaned, spec.gm_program, spec.track_label)
        print(f"  [Done] {spec.name:7s} -> {len(inst.notes)} notes ({spec.track_label})")
        return [inst]

    # --- Ensemble 12-track mode: intelligent musical voice & texture splitting ---
    out_tracks: List[Any] = []
    if spec.name == "vocals":
        lead, harmony = split_lead_and_harmony(cleaned)
        if len(lead) >= 6:
            out_tracks.append(build_instrument(pretty_midi, lead, 52, "Lead Vocal"))
        if len(harmony) >= 14:
            out_tracks.append(build_instrument(pretty_midi, harmony, 53, "Backing Vocal"))
    elif spec.name == "piano":
        split_p = split_by_pitch_register(cleaned, default_split=60, min_per_side=14, min_spread=11)
        if split_p:
            upper, lower = split_p
            out_tracks.append(build_instrument(pretty_midi, upper, 0, "Piano Melody"))
            out_tracks.append(build_instrument(pretty_midi, lower, 4, "Electric Piano"))
        else:
            out_tracks.append(build_instrument(pretty_midi, cleaned, 0, "Piano"))
    elif spec.name == "guitar":
        split_g = split_by_pitch_register(cleaned, default_split=57, min_per_side=14, min_spread=10)
        if split_g:
            upper, lower = split_g
            out_tracks.append(build_instrument(pretty_midi, upper, 25, "Lead Guitar"))
            out_tracks.append(build_instrument(pretty_midi, lower, 27, "Rhythm Guitar"))
        else:
            out_tracks.append(build_instrument(pretty_midi, cleaned, 25, "Guitar"))
    elif spec.name == "other":
        out_tracks.extend(split_other_stem_textures(pretty_midi, cleaned))
    else:
        # bass (keep crisp monophonic single performer)
        mono = filter_monophonic_notes(cleaned) if spec.monophonic else cleaned
        if len(mono) >= 6:
            out_tracks.append(build_instrument(pretty_midi, mono, spec.gm_program, spec.track_label))

    for tr in out_tracks:
        print(f"  [Done] {spec.name:7s} -> {len(tr.notes)} notes ({tr.name})")
    return out_tracks


def transcribe_drum_stem(
    wav_path: Path,
    song_duration: float,
    split_cymbals: bool = False,
) -> List[Any]:
    """
    Multi-band spectral onset classifier for the Demucs drums stem.
    Emits GM Channel 10 notes mapped to BAUHAUS BAND's 5 drum lanes:
      36 = Kick (KK), 38 = Snare (SN), 45 = Tom (TM), 42 = Closed HH (HH), 49 = Crash (CY)
    When split_cymbals=True (12-track ensemble mode), separates Kick/Snare/Tom from Hi-Hat/Crash
    when both have enough hits so two percussionists share the rhythm section.
    """
    import librosa  # type: ignore
    import numpy as np  # type: ignore
    import pretty_midi  # type: ignore
    from scipy.signal import butter, sosfiltfilt  # type: ignore

    rms = compute_wav_rms(wav_path)
    if rms < 0.009:
        print(f"  [Skip] drums   is nearly silent (RMS={rms:.4f})")
        return []

    print(f"  [Drum] Classifying drum hits (RMS={rms:.3f})...")
    y, sr = librosa.load(str(wav_path), sr=44100, mono=True)
    hop = 512

    def band_signal(low_hz: Optional[float], high_hz: Optional[float]):
        nyq = sr * 0.5
        if low_hz and high_hz:
            sos = butter(4, [low_hz / nyq, min(0.98, high_hz / nyq)], btype="bandpass", output="sos")
        elif low_hz:
            sos = butter(4, low_hz / nyq, btype="highpass", output="sos")
        else:
            sos = butter(4, min(0.98, (high_hz or 200.0) / nyq), btype="lowpass", output="sos")
        return sosfiltfilt(sos, y)

    def detect_band_hits(
        sig: np.ndarray,
        delta: float,
        min_gap_sec: float,
        energy_floor: float,
    ) -> List[Tuple[float, float]]:
        env = librosa.onset.onset_strength(y=sig, sr=sr, hop_length=hop)
        if env.size == 0 or float(np.max(env)) <= 1e-6:
            return []
        env_norm = env / (float(np.percentile(env, 99.2)) + 1e-6)
        wait_frames = max(1, int(round(min_gap_sec * sr / hop)))
        peaks = librosa.onset.onset_detect(
            onset_envelope=env_norm,
            sr=sr,
            hop_length=hop,
            backtrack=False,
            pre_max=2,
            post_max=2,
            pre_avg=4,
            post_avg=4,
            delta=delta,
            wait=wait_frames,
        )
        hits: List[Tuple[float, float]] = []
        for f_idx in peaks:
            strength = float(env_norm[min(f_idx, len(env_norm) - 1)])
            if strength < energy_floor:
                continue
            t = float(librosa.frames_to_time(f_idx, sr=sr, hop_length=hop))
            if 0.0 <= t < song_duration:
                hits.append((t, min(1.0, strength)))
        return hits

    y_low = band_signal(28.0, 145.0)       # Kick body
    y_mid = band_signal(190.0, 2400.0)     # Snare / Tom body
    y_high = band_signal(5200.0, 16500.0)  # Hi-hat / Crash shimmer

    kick_hits = detect_band_hits(y_low, delta=0.22, min_gap_sec=0.11, energy_floor=0.24)
    mid_hits = detect_band_hits(y_mid, delta=0.24, min_gap_sec=0.11, energy_floor=0.26)
    high_hits = detect_band_hits(y_high, delta=0.20, min_gap_sec=0.075, energy_floor=0.22)

    kit_notes: List[Any] = []
    cymbal_notes: List[Any] = []

    def make_hit(t: float, midi_note: int, strength: float, dur: float = 0.09):
        vel = max(42, min(122, int(round(48 + strength * 72))))
        return pretty_midi.Note(
            velocity=vel,
            pitch=midi_note,
            start=round(t, 4),
            end=round(min(song_duration, t + dur), 4),
        )

    # 1. Kick (36)
    for t, s in kick_hits:
        kit_notes.append(make_hit(t, 36, s, 0.10))

    # 2. Snare (38) vs Tom (45) based on high-frequency crack ratio at each mid transient
    win = int(0.035 * sr)
    for t, s in mid_hits:
        center = int(t * sr)
        a = max(0, center - win // 4)
        b = min(len(y), center + win)
        mid_e = float(np.sqrt(np.mean(np.square(y_mid[a:b])))) + 1e-7
        high_e = float(np.sqrt(np.mean(np.square(y_high[a:b]))))
        low_e = float(np.sqrt(np.mean(np.square(y_low[a:b]))))
        if low_e > mid_e * 2.1 and high_e < mid_e * 0.25:
            continue
        crack_ratio = high_e / mid_e
        if crack_ratio >= 0.22:
            kit_notes.append(make_hit(t, 38, s, 0.09))  # Snare
        else:
            kit_notes.append(make_hit(t, 45, s * 0.9, 0.11))  # Low/Mid Tom

    # 3. Closed Hi-Hat (42) vs Crash Cymbal (49)
    tail_win = int(0.28 * sr)
    last_crash = -2.0
    for t, s in high_hits:
        idx = int(t * sr)
        b_attack = min(len(y_high), idx + int(0.04 * sr))
        b_tail = min(len(y_high), idx + tail_win)
        attack_rms = float(np.sqrt(np.mean(np.square(y_high[idx:b_attack])))) + 1e-7
        tail_rms = float(np.sqrt(np.mean(np.square(y_high[b_attack:b_tail])))) if b_tail > b_attack else 0.0
        if s >= 0.78 and tail_rms > attack_rms * 0.48 and (t - last_crash) > 1.2:
            cymbal_notes.append(make_hit(t, 49, s, 0.28))  # Crash Cymbal
            last_crash = t
        else:
            cymbal_notes.append(make_hit(t, 42, s * 0.85, 0.07))  # Closed Hi-Hat

    if split_cymbals and len(kit_notes) >= 12 and len(cymbal_notes) >= 18:
        kit_inst = pretty_midi.Instrument(program=0, is_drum=True, name="Drums")
        kit_inst.notes = sorted(kit_notes, key=lambda n: n.start)
        cym_inst = pretty_midi.Instrument(program=0, is_drum=True, name="Hi-Hat & Cymbals")
        cym_inst.notes = sorted(cymbal_notes, key=lambda n: n.start)
        print(
            f"  [Done] drums   -> {len(kit_inst.notes)} hits (Drums) + "
            f"{len(cym_inst.notes)} hits (Hi-Hat & Cymbals)"
        )
        return [kit_inst, cym_inst]

    all_hits = sorted(kit_notes + cymbal_notes, key=lambda n: n.start)
    if len(all_hits) < 8:
        print(f"  [Skip] drums   produced too few hits ({len(all_hits)})")
        return []

    drum_inst = pretty_midi.Instrument(program=0, is_drum=True, name="Drums")
    drum_inst.notes = all_hits
    print(f"  [Done] drums   -> {len(drum_inst.notes)} hits (Drums)")
    return [drum_inst]


def build_ssl_context() -> ssl.SSLContext:
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        pass
    for ca_path in (
        "/etc/ssl/cert.pem",
        "/opt/homebrew/etc/openssl@3/cert.pem",
        "/usr/local/etc/openssl@3/cert.pem",
    ):
        if Path(ca_path).exists():
            return ssl.create_default_context(cafile=ca_path)
    return ssl.create_default_context()


SSL_CONTEXT = build_ssl_context()


def upload_to_supabase(
    midi_path: Path,
    audio_path: Path,
    folder_path: str,
    title: str,
    track_count: int,
    bpm: float,
    duration: float,
) -> None:
    sb_url, sb_key = resolve_supabase_config()
    if not sb_url or not sb_key:
        raise RuntimeError(
            "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env.local or environment."
        )

    clean_folder = folder_path.strip().strip("/")
    safe_stem = sanitize_stem_name(audio_path.stem)
    audio_ext = audio_path.suffix.lower()
    audio_mime_map = {
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".aac": "audio/mp4",
        ".wav": "audio/wav",
        ".ogg": "audio/ogg",
        ".flac": "audio/flac",
    }
    audio_mime = audio_mime_map.get(audio_ext, "audio/mpeg")

    midi_storage_path = f"{clean_folder}/{safe_stem}.mid" if clean_folder else f"{safe_stem}.mid"
    audio_storage_path = (
        f"{clean_folder}/{safe_stem}{audio_ext}" if clean_folder else f"{safe_stem}{audio_ext}"
    )

    def put_storage(storage_path: str, local_file: Path, content_type: str):
        encoded = urllib.parse.quote(storage_path, safe="/")
        endpoint = f"{sb_url}/storage/v1/object/{SUPABASE_BUCKET}/{encoded}"
        data = local_file.read_bytes()
        req = urllib.request.Request(
            endpoint,
            data=data,
            method="POST",
            headers={
                "apikey": sb_key,
                "Authorization": f"Bearer {sb_key}",
                "Content-Type": content_type,
                "x-upsert": "true",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=120, context=SSL_CONTEXT) as resp:
                resp.read()
        except urllib.error.HTTPError as err:
            body = err.read().decode("utf-8", errors="replace")
            raise RuntimeError(f"Storage upload failed ({err.code}) for {storage_path}: {body}") from err

    print(f"  [Upload] Uploading {audio_storage_path} ({audio_path.stat().st_size / 1e6:.2f} MB)...")
    put_storage(audio_storage_path, audio_path, audio_mime)

    print(f"  [Upload] Uploading {midi_storage_path} ({midi_path.stat().st_size / 1e3:.1f} KB)...")
    put_storage(midi_storage_path, midi_path, "audio/midi")

    # Best-effort metadata upsert into midi_files table so BPM/tracks/duration show immediately
    payload = json.dumps(
        {
            "folder_id": None,
            "title": title,
            "file_name": f"{safe_stem}.mid",
            "storage_path": midi_storage_path,
            "file_size": midi_path.stat().st_size,
            "track_count": track_count,
            "bpm": round(bpm, 1),
            "duration": round(duration, 2),
            "time_sig_num": 4,
            "time_sig_den": 4,
        }
    ).encode("utf-8")
    db_req = urllib.request.Request(
        f"{sb_url}/rest/v1/midi_files",
        data=payload,
        method="POST",
        headers={
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Content-Type": "application/json",
            "Prefer": "return=minimal",
        },
    )
    try:
        with urllib.request.urlopen(db_req, timeout=30, context=SSL_CONTEXT) as resp:
            resp.read()
    except urllib.error.HTTPError as err:
        # Non-fatal: the Storage scanner in the web app still discovers & pairs the files!
        print(f"  [Note] Metadata row insert skipped ({err.code}); Storage files uploaded cleanly.")

    print(f"  [Cloud OK] Paired song ready in Supabase folder '{clean_folder or '/'}'!")


def convert_single_audio(
    audio_path: Path,
    output_dir: Path,
    model_name: str,
    device: str,
    copy_audio: bool,
    keep_stems: bool,
    do_upload: bool,
    upload_folder: str,
    ensemble_mode: bool = False,
    max_tracks: int = 12,
) -> Path:
    import pretty_midi  # type: ignore
    from basic_pitch import ICASSP_2022_MODEL_PATH  # type: ignore

    print(f"\n=== Converting: {audio_path.name} ===")
    bpm, duration = estimate_bpm_and_duration(audio_path)
    print(f"  [Meta] Detected BPM={bpm:.1f}, Duration={duration:.2f}s")

    output_dir.mkdir(parents=True, exist_ok=True)
    safe_stem = sanitize_stem_name(audio_path.stem)
    out_midi = output_dir / f"{safe_stem}.mid"

    tmp_ctx = tempfile.TemporaryDirectory(prefix="bauhaus_demucs_")
    work_dir = Path(tmp_ctx.name)
    try:
        stems = run_demucs(audio_path, work_dir, model_name=model_name, device=device)

        pm = pretty_midi.PrettyMIDI(initial_tempo=bpm)
        pm.time_signature_changes.append(pretty_midi.TimeSignature(4, 4, 0.0))

        # Transcribe melodic stems in musical hierarchy order
        for stem_key in ["vocals", "piano", "guitar", "other", "bass"]:
            wav = stems.get(stem_key)
            if not wav:
                continue
            spec = STEM_SPECS[stem_key]
            tracks = transcribe_melodic_stem(
                wav,
                spec=spec,
                song_duration=duration,
                bp_model_path=str(ICASSP_2022_MODEL_PATH),
                ensemble_mode=ensemble_mode,
            )
            pm.instruments.extend(tracks)

        # Transcribe drum stem into GM Channel 10 (optionally split Kit + Cymbals in 12-track mode)
        if "drums" in stems:
            can_split_drums = ensemble_mode and len(pm.instruments) <= (max_tracks - 2)
            drum_tracks = transcribe_drum_stem(
                stems["drums"],
                song_duration=duration,
                split_cymbals=can_split_drums,
            )
            pm.instruments.extend(drum_tracks)

        # Enforce hard track cap (max 12 tracks in ensemble mode), preserving drums + highest-activity melodic tracks
        if len(pm.instruments) > max_tracks:
            drums_list = [i for i in pm.instruments if i.is_drum]
            melodic_list = [i for i in pm.instruments if not i.is_drum]
            melodic_list.sort(key=lambda i: len(i.notes), reverse=True)
            keep_m = max(1, max_tracks - len(drums_list))
            pm.instruments = melodic_list[:keep_m] + drums_list[:max_tracks - keep_m]

        if not pm.instruments:
            raise RuntimeError("No audible musical stems produced notes. Check input audio.")

        pm.write(str(out_midi))
        print(
            f"  [Saved] {out_midi} ({len(pm.instruments)} tracks, "
            f"{sum(len(i.notes) for i in pm.instruments)} total notes)"
        )

        paired_audio = audio_path
        if copy_audio:
            dest_audio = output_dir / f"{safe_stem}{audio_path.suffix.lower()}"
            if dest_audio.resolve() != audio_path.resolve():
                shutil.copy2(audio_path, dest_audio)
            paired_audio = dest_audio
            print(f"  [Paired] {paired_audio}")

        if keep_stems:
            stems_out = output_dir / f"{safe_stem}_stems"
            stems_out.mkdir(parents=True, exist_ok=True)
            for k, wav in stems.items():
                shutil.copy2(wav, stems_out / f"{k}.wav")
            print(f"  [Stems] Saved separated WAVs to {stems_out}")

        if do_upload:
            upload_to_supabase(
                midi_path=out_midi,
                audio_path=paired_audio,
                folder_path=upload_folder,
                title=clean_display_title(audio_path.stem),
                track_count=len(pm.instruments),
                bpm=bpm,
                duration=duration,
            )

        return out_midi
    finally:
        tmp_ctx.cleanup()


def parse_args(argv: Optional[List[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Convert MP3/WAV/M4A into multi-track MIDI for BAUHAUS BAND (with optional Supabase upload)."
    )
    parser.add_argument(
        "input",
        type=Path,
        help="Path to an audio file (.mp3/.wav/.m4a/.flac/.ogg) or a folder of audio files.",
    )
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        default=Path(__file__).resolve().parent / "output",
        help="Output folder for paired .mid and audio files (default: tools/mp3_to_midi/output).",
    )
    parser.add_argument(
        "--stems",
        type=int,
        choices=[4, 6, 12],
        default=12,
        help="Track mode: 12 = Big Band ensemble (htdemucs_6s + smart voice/texture split, max 12 tracks, default), 6 = htdemucs_6s, 4 = htdemucs.",
    )
    parser.add_argument(
        "--device",
        choices=["auto", "mps", "cuda", "cpu"],
        default="auto",
        help="PyTorch compute device for Demucs (default: auto).",
    )
    parser.add_argument(
        "--no-copy-audio",
        action="store_true",
        help="Do not copy the original audio file beside the output .mid.",
    )
    parser.add_argument(
        "--keep-stems",
        action="store_true",
        help="Save separated Demucs .wav stems alongside the output.",
    )
    parser.add_argument(
        "--upload",
        action="store_true",
        help="Upload BOTH the original audio and generated .mid to Supabase Storage (reads .env.local).",
    )
    parser.add_argument(
        "--folder",
        type=str,
        default="",
        help="Target Supabase Cloud Library folder path when --upload is set (e.g. 'Pop' or 'Pop/2026').",
    )
    return parser.parse_args(argv)


def main(argv: Optional[List[str]] = None) -> int:
    args = parse_args(argv)
    target = args.input.expanduser().resolve()
    if not target.exists():
        print(f"ERROR: Input path does not exist: {target}", file=sys.stderr)
        return 1

    if target.is_dir():
        files = sorted(p for p in target.iterdir() if p.is_file() and p.suffix.lower() in AUDIO_EXTENSIONS)
        if not files:
            print(f"ERROR: No supported audio files found in {target}", file=sys.stderr)
            return 1
    else:
        if target.suffix.lower() not in AUDIO_EXTENSIONS:
            print(f"ERROR: Unsupported audio format: {target.suffix}", file=sys.stderr)
            return 1
        files = [target]

    model_name = "htdemucs" if args.stems == 4 else "htdemucs_6s"
    ensemble_mode = args.stems == 12
    device = detect_torch_device(args.device)
    mode_label = "ensemble(max 12)" if ensemble_mode else f"{args.stems}-stem"
    print(f"BAUHAUS BAND Converter · {len(files)} file(s) · model={model_name} · mode={mode_label} · device={device}")

    for audio_file in files:
        convert_single_audio(
            audio_path=audio_file,
            output_dir=args.output.expanduser().resolve(),
            model_name=model_name,
            device=device,
            copy_audio=not args.no_copy_audio,
            keep_stems=args.keep_stems,
            do_upload=args.upload,
            upload_folder=args.folder,
            ensemble_mode=ensemble_mode,
            max_tracks=12,
        )

    print("\nAll conversions completed!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
