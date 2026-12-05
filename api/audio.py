"""Audio utilities: resolve ffmpeg, normalize any input to Riva-ready WAV,
probe duration, and chunk long files into consecutive pieces for chunked
transcription.
"""
from __future__ import annotations

import io
import os
import re
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Iterator

from . import settings

# Target format required by whisper-large-v3 on Riva NIM.
TARGET_SAMPLE_RATE = 16000
TARGET_CHANNELS = 1
TARGET_CODEC = "pcm_s16le"

_FFMPEG_BIN: str | None = None


def resolve_ffmpeg() -> str:
    """Find a usable ffmpeg binary.

    Priority: FFMPEG_BIN env → imageio-ffmpeg bundled binary → `ffmpeg` on PATH.
    Cached for the process.
    """
    global _FFMPEG_BIN
    if _FFMPEG_BIN:
        return _FFMPEG_BIN

    env_path = os.getenv("FFMPEG_BIN")
    if env_path and Path(env_path).exists():
        _FFMPEG_BIN = env_path
        return _FFMPEG_BIN

    try:
        import imageio_ffmpeg

        candidate = imageio_ffmpeg.get_ffmpeg_exe()
        if candidate and Path(candidate).exists():
            _FFMPEG_BIN = candidate
            return _FFMPEG_BIN
    except Exception:
        pass

    on_path = shutil.which("ffmpeg")
    if on_path:
        _FFMPEG_BIN = on_path
        return _FFMPEG_BIN

    raise RuntimeError(
        "ffmpeg not found. Install ffmpeg (`winget install Gyan.FFmpeg`) or "
        "`pip install imageio-ffmpeg`."
    )


def _run(args: list[str]) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        args,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )


_DURATION_RE = re.compile(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)")


def probe_duration(path: str | Path) -> float:
    """Return duration in seconds."""
    path = Path(path)
    # Fast path for WAV files.
    try:
        with wave.open(str(path), "rb") as wf:
            return wf.getnframes() / float(wf.getframerate())
    except wave.Error:
        pass
    # Ask ffmpeg to report; duration lives on stderr.
    ffmpeg = resolve_ffmpeg()
    proc = subprocess.run(
        [ffmpeg, "-i", str(path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    m = _DURATION_RE.search(proc.stderr or "")
    if not m:
        raise RuntimeError(f"Could not determine duration for {path}")
    hours, minutes, seconds = m.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def normalize_to_wav(src: str | Path, dst: str | Path) -> Path:
    """Convert any audio input to mono 16-bit 16 kHz WAV at ``dst``."""
    src = Path(src)
    dst = Path(dst)
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.resolve() == dst.resolve():
        raise ValueError(
            f"normalize_to_wav: src and dst resolve to the same path: {src}"
        )
    ffmpeg = resolve_ffmpeg()
    _run(
        [
            ffmpeg,
            "-y",
            "-i",
            str(src),
            "-vn",
            "-ac",
            str(TARGET_CHANNELS),
            "-ar",
            str(TARGET_SAMPLE_RATE),
            "-acodec",
            TARGET_CODEC,
            str(dst),
        ]
    )
    return dst


def encode_opus(src: str | Path, dst: str | Path) -> Path:
    """Encode audio to Ogg/Opus for playback storage.

    24 kbps VBR voip-tuned Opus is transparent for 16 kHz mono speech and
    ~20x smaller than the PCM WAV the pipeline transcribes from.
    """
    src = Path(src)
    dst = Path(dst)
    dst.parent.mkdir(parents=True, exist_ok=True)
    ffmpeg = resolve_ffmpeg()
    _run(
        [
            ffmpeg,
            "-y",
            "-i",
            str(src),
            "-vn",
            "-c:a",
            "libopus",
            "-b:a",
            "24k",
            "-application",
            "voip",
            str(dst),
        ]
    )
    return dst


def should_chunk(duration_sec: float) -> bool:
    return duration_sec > settings.CHUNK_MAX_SECONDS


def chunk_wav_to_bytes(
    src: str | Path,
    max_sec: int | None = None,
) -> Iterator[tuple[bytes, float]]:
    """Split a PCM WAV into consecutive chunks, yielding
    ``(wav_bytes, offset_sec)``.

    Slices frames in-process. This used to spawn one ffmpeg per chunk, each
    re-decoding the file from the start, and a failed spawn silently ended
    the loop — truncating the transcript without an error.
    """
    max_sec = max(1, max_sec or settings.CHUNK_MAX_SECONDS)
    MIN_TAIL = 0.5

    with wave.open(str(src), "rb") as wf:
        params = wf.getparams()
        rate = wf.getframerate()
        total = wf.getnframes()
        per_chunk = max_sec * rate
        pos = 0
        while pos < total - int(MIN_TAIL * rate):
            frames = wf.readframes(per_chunk)
            if not frames:
                break
            buf = io.BytesIO()
            with wave.open(buf, "wb") as out:
                out.setparams(params)
                out.writeframes(frames)
            yield buf.getvalue(), pos / rate
            pos += per_chunk
