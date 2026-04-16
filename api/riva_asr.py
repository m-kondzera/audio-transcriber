"""Wrapper around nvidia-riva-client for whisper-large-v3 offline ASR.

All interaction with NVCF Riva goes through `transcribe_wav`. The output is
normalized to a plain dict shape the rest of the app can consume:

    {
        "language": "en",
        "duration_sec": 123.4,
        "segments": [
            {"start": 0.0, "end": 3.21, "text": "Hello world.",
             "words": [{"start": 0.0, "end": 0.4, "word": "Hello", "speaker": None}, ...]}
        ],
        "text": "Hello world.",
    }

Segments come from Riva's own SpeechRecognitionResult boundaries. If the
caller later runs diarization, words get speaker ids assigned externally and
segments get re-grouped by speaker.
"""
from __future__ import annotations

import io
import wave
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import riva.client
from riva.client import ASRService, AudioEncoding, Auth, RecognitionConfig
from riva.client.proto import riva_asr_pb2 as rasr  # noqa: F401  (kept for future proto access)

from . import settings


@dataclass
class Word:
    start: float
    end: float
    word: str
    confidence: float = 0.0
    speaker: str | None = None


@dataclass
class Segment:
    start: float
    end: float
    text: str
    speaker: str | None = None
    words: list[Word] = field(default_factory=list)


@dataclass
class TranscriptionResult:
    language: str | None
    duration_sec: float
    segments: list[Segment]
    text: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "language": self.language,
            "duration_sec": self.duration_sec,
            "segments": [
                {
                    "start": s.start,
                    "end": s.end,
                    "text": s.text,
                    "speaker": s.speaker,
                    "words": [
                        {
                            "start": w.start,
                            "end": w.end,
                            "word": w.word,
                            "confidence": w.confidence,
                            "speaker": w.speaker,
                        }
                        for w in s.words
                    ],
                }
                for s in self.segments
            ],
            "text": self.text,
        }


_asr_service: ASRService | None = None


def _get_service() -> ASRService:
    global _asr_service
    if _asr_service is None:
        if not settings.NVIDIA_API_KEY:
            raise RuntimeError(
                "NVIDIA_API_KEY is not set. Put it in api/.env or root .env."
            )
        auth = Auth(
            uri=settings.RIVA_SERVER,
            use_ssl=True,
            metadata_args=[
                ["function-id", settings.RIVA_FUNCTION_ID],
                ["authorization", f"Bearer {settings.NVIDIA_API_KEY}"],
            ],
        )
        _asr_service = ASRService(auth)
    return _asr_service


def _wav_parameters(path: Path) -> tuple[int, int, float]:
    """Return (sample_rate, channels, duration_sec) for a WAV file."""
    with wave.open(str(path), "rb") as wf:
        rate = wf.getframerate()
        channels = wf.getnchannels()
        frames = wf.getnframes()
    return rate, channels, frames / float(rate)


def _wav_parameters_from_bytes(data: bytes) -> tuple[int, int, float]:
    with wave.open(io.BytesIO(data), "rb") as wf:
        rate = wf.getframerate()
        channels = wf.getnchannels()
        frames = wf.getnframes()
    return rate, channels, frames / float(rate)


def _build_config(
    sample_rate: int,
    channels: int,
    language: str,
    translate: bool,
) -> RecognitionConfig:
    config = RecognitionConfig(
        encoding=AudioEncoding.LINEAR_PCM,
        sample_rate_hertz=sample_rate,
        audio_channel_count=channels,
        language_code=language or "multi",
        max_alternatives=1,
        enable_automatic_punctuation=True,
        enable_word_time_offsets=True,
        verbatim_transcripts=False,
    )
    if translate:
        config.custom_configuration["task"] = "translate"
    return config


def _words_from_alternative(alt) -> list[Word]:
    out: list[Word] = []
    for w in alt.words:
        # Riva returns start/end in milliseconds on word info.
        start = float(w.start_time) / 1000.0
        end = float(w.end_time) / 1000.0
        out.append(
            Word(
                start=start,
                end=end,
                word=w.word,
                confidence=float(getattr(w, "confidence", 0.0) or 0.0),
            )
        )
    return out


def _build_segments(words: list[Word], transcript: str) -> list[Segment]:
    """Group words into reasonable segments.

    Riva's offline_recognize returns one "result" per audio; to keep the UI
    scannable we split on punctuation boundaries (. ! ?) with a hard cap of
    roughly 15s. If the result has no words (unlikely for whisper), we fall
    back to a single segment spanning the whole transcript.
    """
    if not words:
        return [Segment(start=0.0, end=0.0, text=transcript.strip())]

    segments: list[Segment] = []
    cur: list[Word] = []
    SENT_END = {".", "!", "?", "。", "！", "？"}
    MAX_LEN = 15.0  # seconds

    def flush() -> None:
        if not cur:
            return
        text = " ".join(w.word for w in cur).strip()
        segments.append(
            Segment(start=cur[0].start, end=cur[-1].end, text=text, words=list(cur))
        )
        cur.clear()

    for w in words:
        cur.append(w)
        ends_sentence = w.word and w.word[-1] in SENT_END
        too_long = cur[-1].end - cur[0].start >= MAX_LEN
        if ends_sentence or too_long:
            flush()
    flush()

    return segments


def _transcribe_bytes(
    audio_bytes: bytes,
    sample_rate: int,
    channels: int,
    duration: float,
    language: str,
    translate: bool,
    offset_sec: float,
) -> TranscriptionResult:
    """Core Riva call. Takes raw WAV bytes and their parsed parameters."""
    config = _build_config(sample_rate, channels, language, translate)
    response = _get_service().offline_recognize(audio_bytes, config)

    detected_language: str | None = None
    all_words: list[Word] = []
    all_text_parts: list[str] = []

    for result in response.results:
        rlang = getattr(result, "language_code", "") or ""
        if rlang and not detected_language:
            detected_language = rlang
        if not result.alternatives:
            continue
        alt = result.alternatives[0]
        all_text_parts.append(alt.transcript)
        all_words.extend(_words_from_alternative(alt))

    if offset_sec:
        for w in all_words:
            w.start += offset_sec
            w.end += offset_sec

    text = " ".join(p.strip() for p in all_text_parts if p.strip()).strip()

    if all_words:
        segments = _build_segments(all_words, text)
    else:
        segments = (
            [Segment(start=offset_sec, end=offset_sec + duration, text=text)]
            if text
            else []
        )

    return TranscriptionResult(
        language=detected_language or (language if language != "multi" else None),
        duration_sec=duration,
        segments=segments,
        text=text,
    )


def transcribe_wav(
    wav_path: str | Path,
    language: str = "multi",
    translate: bool = False,
    offset_sec: float = 0.0,
) -> TranscriptionResult:
    """Transcribe a WAV file on disk via Riva whisper-large-v3."""
    wav_path = Path(wav_path)
    sample_rate, channels, duration = _wav_parameters(wav_path)
    with open(wav_path, "rb") as f:
        audio_bytes = f.read()
    return _transcribe_bytes(
        audio_bytes, sample_rate, channels, duration, language, translate, offset_sec
    )


def transcribe_wav_bytes(
    audio_bytes: bytes,
    language: str = "multi",
    translate: bool = False,
    offset_sec: float = 0.0,
) -> TranscriptionResult:
    """Transcribe in-memory WAV bytes via Riva whisper-large-v3.

    Used by the chunked pipeline so we don't have to round-trip audio through
    the shared filesystem (see ``audio.chunk_wav_to_bytes``).
    """
    sample_rate, channels, duration = _wav_parameters_from_bytes(audio_bytes)
    return _transcribe_bytes(
        audio_bytes, sample_rate, channels, duration, language, translate, offset_sec
    )
