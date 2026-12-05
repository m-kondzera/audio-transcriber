"""Whisper-large-v3 backend (offline, no word timestamps).

Retained for: translate-to-English mode (Whisper still wins at translate),
and as the Parakeet fallback when a language isn't in the Parakeet set.
"""
from __future__ import annotations

import io
import wave
from pathlib import Path

import riva.client
from riva.client import ASRService, AudioEncoding, Auth, RecognitionConfig

from .. import settings
from ..lang import normalize_lang
from .base import (
    ASRBackend,
    Segment,
    TranscriptionResult,
    Word,
    detokenize_text,
    recognize,
)


WHISPER_FUNCTION_ID = "b702f636-f60c-4a3d-a6f4-f3568c13bd7d"

# Source: NIM model card + what the previous in-production config used.
_WHISPER_LANGS = [
    "multi", "en", "es", "fr", "de", "it", "pt", "pl", "nl", "ru",
    "uk", "ja", "ko", "zh", "ar", "hi",
]


class WhisperBackend:
    model_id: str = "whisper-large-v3"
    function_id: str = WHISPER_FUNCTION_ID
    label: str = "Whisper multilingual"
    supports_word_timestamps: bool = False
    supports_diarization: bool = False
    supports_translate: bool = True
    available_languages: list[str] = _WHISPER_LANGS

    def __init__(self) -> None:
        self._service: ASRService | None = None

    def _svc(self) -> ASRService:
        if self._service is None:
            if not settings.NVIDIA_API_KEY:
                raise RuntimeError("NVIDIA_API_KEY is not set")
            auth = Auth(
                uri=settings.RIVA_SERVER,
                use_ssl=True,
                metadata_args=[
                    ["function-id", self.function_id],
                    ["authorization", f"Bearer {settings.NVIDIA_API_KEY}"],
                ],
            )
            self._service = ASRService(auth)
        return self._service

    def transcribe_bytes(
        self,
        audio_bytes: bytes,
        *,
        language: str,
        translate: bool,
        diarize: bool,  # ignored — whisper does not support diarization
        offset_sec: float,
    ) -> TranscriptionResult:
        rate, channels, duration = _wav_params_from_bytes(audio_bytes)
        return self._call(audio_bytes, rate, channels, duration, language, translate, offset_sec)

    def transcribe_path(
        self,
        wav_path: Path,
        *,
        language: str,
        translate: bool,
        diarize: bool,  # ignored
        offset_sec: float,
    ) -> TranscriptionResult:
        rate, channels, duration = _wav_params(wav_path)
        audio_bytes = wav_path.read_bytes()
        return self._call(audio_bytes, rate, channels, duration, language, translate, offset_sec)

    def _call(
        self,
        audio_bytes: bytes,
        sample_rate: int,
        channels: int,
        duration: float,
        language: str,
        translate: bool,
        offset_sec: float,
    ) -> TranscriptionResult:
        config = RecognitionConfig(
            encoding=AudioEncoding.LINEAR_PCM,
            sample_rate_hertz=sample_rate,
            audio_channel_count=channels,
            # Whisper's catalog is bare ISO codes; a region-coded request
            # (e.g. ru-RU arriving via the Parakeet fallback) must be
            # normalized or the NIM rejects it.
            language_code=normalize_lang(language) or "multi",
            max_alternatives=1,
            enable_automatic_punctuation=True,
            enable_word_time_offsets=True,  # whisper NIM still ignores this
            verbatim_transcripts=False,
        )
        if translate:
            config.custom_configuration["task"] = "translate"

        response = recognize(self._svc(), audio_bytes, config)

        detected: str | None = None
        text_parts: list[str] = []
        all_words: list[Word] = []
        for result in response.results:
            rlang = getattr(result, "language_code", "") or ""
            if rlang and not detected:
                detected = rlang
            if not result.alternatives:
                continue
            alt = result.alternatives[0]
            text_parts.append(alt.transcript)
            for w in alt.words:
                all_words.append(
                    Word(
                        start=float(w.start_time) / 1000.0,
                        end=float(w.end_time) / 1000.0,
                        word=w.word,
                        confidence=float(getattr(w, "confidence", 0.0) or 0.0),
                    )
                )

        if offset_sec:
            for w in all_words:
                w.start += offset_sec
                w.end += offset_sec

        text = " ".join(p.strip() for p in text_parts if p.strip()).strip()
        text = detokenize_text(text)

        # Whisper NIM: no word timestamps in practice — one chunk = one segment.
        if all_words:
            from .base import segments_from_words
            segments = segments_from_words(all_words)
        elif text:
            segments = [Segment(start=offset_sec, end=offset_sec + duration, text=text)]
        else:
            segments = []

        return TranscriptionResult(
            language=detected or (language if language != "multi" else None),
            duration_sec=duration,
            segments=segments,
            text=text,
        )


def _wav_params(path: Path) -> tuple[int, int, float]:
    with wave.open(str(path), "rb") as wf:
        return wf.getframerate(), wf.getnchannels(), wf.getnframes() / float(wf.getframerate())


def _wav_params_from_bytes(data: bytes) -> tuple[int, int, float]:
    with wave.open(io.BytesIO(data), "rb") as wf:
        return wf.getframerate(), wf.getnchannels(), wf.getnframes() / float(wf.getframerate())


# Register on import.
from . import register as _register  # noqa: E402  circular-safe (registry is created first)

_register(WhisperBackend())
