"""Parakeet-1.1B-RNNT-multilingual backend.

Returns word timestamps and (pending probe confirmation) honors Riva's native
SpeakerDiarizationConfig. 25 languages. Default ASR in this app.
"""
from __future__ import annotations

import io
import wave
from pathlib import Path

import riva.client
from riva.client import ASRService, AudioEncoding, Auth, RecognitionConfig
from riva.client.proto.riva_asr_pb2 import SpeakerDiarizationConfig

from .. import settings
from ..lang import normalize_lang
from .base import (
    ASRBackend,
    Segment,
    TranscriptionResult,
    Word,
    detokenize_text,
    recognize,
    segments_from_words,
)


PARAKEET_FUNCTION_ID = "71203149-d3b7-4460-8231-1be2543a1fca"

# Probe (2026-04-17) confirmed only "en-US" because we lacked multilingual
# samples, but the NVCF function-id targets Parakeet-TDT-0.6B-v3 multilingual.
# Seed from NVIDIA's published 25-language list plus "multi" for auto-detect.
# UI filters against this exact set; if a user-selected code isn't here,
# api/main.py falls back to Whisper (Task A5).
PARAKEET_LANGUAGES: list[str] = [
    "multi",
    "en-US", "es-ES", "fr-FR", "de-DE", "it-IT", "pt-BR", "pt-PT",
    "nl-NL", "pl-PL", "ru-RU", "uk-UA", "cs-CZ", "sk-SK", "sv-SE",
    "da-DK", "nb-NO", "fi-FI", "el-GR", "hu-HU", "ro-RO", "bg-BG",
    "hr-HR", "et-EE", "lv-LV", "lt-LT", "mt-MT",
]

# Probe was inconclusive (no 2-speaker clip locally). Default to True; Task
# A11 validates with a real conversation clip and flips to False if Parakeet
# ignores SpeakerDiarizationConfig.
PARAKEET_SUPPORTS_DIARIZATION: bool = True


class ParakeetBackend:
    model_id: str = "parakeet-1.1b-rnnt-multilingual"
    function_id: str = PARAKEET_FUNCTION_ID
    label: str = "Parakeet multilingual"
    supports_word_timestamps: bool = True
    supports_diarization: bool = PARAKEET_SUPPORTS_DIARIZATION
    supports_translate: bool = False
    available_languages: list[str] = PARAKEET_LANGUAGES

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
        diarize: bool,
        offset_sec: float,
    ) -> TranscriptionResult:
        rate, channels, duration = _wav_params_from_bytes(audio_bytes)
        return self._call(audio_bytes, rate, channels, duration, language, diarize, offset_sec)

    def transcribe_path(
        self,
        wav_path: Path,
        *,
        language: str,
        translate: bool,
        diarize: bool,
        offset_sec: float,
    ) -> TranscriptionResult:
        rate, channels, duration = _wav_params(wav_path)
        audio_bytes = wav_path.read_bytes()
        return self._call(audio_bytes, rate, channels, duration, language, diarize, offset_sec)

    def _call(
        self,
        audio_bytes: bytes,
        sample_rate: int,
        channels: int,
        duration: float,
        language: str,
        diarize: bool,
        offset_sec: float,
    ) -> TranscriptionResult:
        wire_language = _resolve_wire_language(
            language, self.available_languages, self.model_id
        )

        config = RecognitionConfig(
            encoding=AudioEncoding.LINEAR_PCM,
            sample_rate_hertz=sample_rate,
            audio_channel_count=channels,
            language_code=wire_language,
            max_alternatives=1,
            enable_automatic_punctuation=True,
            enable_word_time_offsets=True,
            verbatim_transcripts=False,
        )
        if diarize and self.supports_diarization:
            diar = SpeakerDiarizationConfig(
                enable_speaker_diarization=True,
                max_speaker_count=8,
            )
            config.diarization_config.CopyFrom(diar)

        response = recognize(self._svc(), audio_bytes, config)

        # Parakeet exposes language_code on WordInfo (NOT on the result), per
        # the 2026-04-17 probe. We read both — defensive for future model
        # changes — and prefer the word-level value.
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
                wlang = getattr(w, "language_code", "") or ""
                if wlang and not detected:
                    detected = wlang
                tag = getattr(w, "speaker_tag", 0)
                speaker = f"SPEAKER_{int(tag):02d}" if (diarize and tag is not None) else None
                all_words.append(
                    Word(
                        start=float(w.start_time) / 1000.0,
                        end=float(w.end_time) / 1000.0,
                        word=w.word,
                        confidence=float(getattr(w, "confidence", 0.0) or 0.0),
                        speaker=speaker,
                    )
                )

        if offset_sec:
            for w in all_words:
                w.start += offset_sec
                w.end += offset_sec

        text = " ".join(p.strip() for p in text_parts if p.strip()).strip()
        text = detokenize_text(text)
        segments = segments_from_words(all_words) if all_words else (
            [Segment(start=offset_sec, end=offset_sec + duration, text=text)] if text else []
        )
        return TranscriptionResult(
            language=detected or (language if language != "multi" else None),
            duration_sec=duration,
            segments=segments,
            text=text,
        )


def _resolve_wire_language(
    language: str | None,
    available: list[str],
    model_id: str = ParakeetBackend.model_id,
) -> str:
    """Map a requested language to the region-coded id Riva expects.

    Comparison happens on bare ISO codes so ``ru`` matches ``ru-RU`` — the
    web catalog is region-coded but callers (retries, stored transcripts)
    may hold bare codes. Raises UnsupportedLanguageError only for languages
    genuinely absent from the catalog.
    """
    base = normalize_lang(language)
    if not base or base in {"multi", "auto", "und"}:
        return "multi"
    for candidate in available:
        if normalize_lang(candidate) == base:
            return candidate
    raise UnsupportedLanguageError(language or "", model_id)


class UnsupportedLanguageError(RuntimeError):
    """Raised when the caller requests a language Parakeet doesn't serve.

    Caught in api/main.py to trigger the Whisper fallback.
    """
    def __init__(self, language: str, model_id: str) -> None:
        super().__init__(f"{model_id!r} does not support language {language!r}")
        self.language = language
        self.model_id = model_id


def _wav_params(path: Path) -> tuple[int, int, float]:
    with wave.open(str(path), "rb") as wf:
        return wf.getframerate(), wf.getnchannels(), wf.getnframes() / float(wf.getframerate())


def _wav_params_from_bytes(data: bytes) -> tuple[int, int, float]:
    with wave.open(io.BytesIO(data), "rb") as wf:
        return wf.getframerate(), wf.getnchannels(), wf.getnframes() / float(wf.getframerate())


# Register on import.
from . import register as _register  # noqa: E402

_register(ParakeetBackend())
