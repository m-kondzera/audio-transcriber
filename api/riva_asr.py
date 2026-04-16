"""Backwards-compatible shims.

Kept only so existing imports in api/main.py and api/diarize.py keep
working during the A1→A3 transition. Deleted in Task A11.
"""
from __future__ import annotations

from pathlib import Path

from .asr import TranscriptionResult, Segment, Word, get as _get


def transcribe_wav(
    wav_path: str | Path,
    language: str = "multi",
    translate: bool = False,
    offset_sec: float = 0.0,
) -> TranscriptionResult:
    return _get("whisper-large-v3").transcribe_path(
        Path(wav_path),
        language=language,
        translate=translate,
        diarize=False,
        offset_sec=offset_sec,
    )


def transcribe_wav_bytes(
    audio_bytes: bytes,
    language: str = "multi",
    translate: bool = False,
    offset_sec: float = 0.0,
) -> TranscriptionResult:
    return _get("whisper-large-v3").transcribe_bytes(
        audio_bytes,
        language=language,
        translate=translate,
        diarize=False,
        offset_sec=offset_sec,
    )


__all__ = [
    "Segment",
    "TranscriptionResult",
    "Word",
    "transcribe_wav",
    "transcribe_wav_bytes",
]
