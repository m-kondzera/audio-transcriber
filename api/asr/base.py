"""Shared types and helpers for all ASR backends.

Every backend returns the same ``TranscriptionResult`` shape so ``main.py``
and the UI don't have to special-case individual models. Word-level helpers
live here so both current and future backends can share them.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol, runtime_checkable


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


@runtime_checkable
class ASRBackend(Protocol):
    model_id: str
    function_id: str
    label: str
    supports_word_timestamps: bool
    supports_diarization: bool
    supports_translate: bool
    available_languages: list[str]  # ISO codes; ["multi"] means "accepts any"

    def transcribe_bytes(
        self,
        audio_bytes: bytes,
        *,
        language: str,
        translate: bool,
        diarize: bool,
        offset_sec: float,
    ) -> TranscriptionResult: ...

    def transcribe_path(
        self,
        wav_path: Path,
        *,
        language: str,
        translate: bool,
        diarize: bool,
        offset_sec: float,
    ) -> TranscriptionResult: ...


_TRAILING_PUNCT_RE = re.compile(r"\s+([,.!?;:\)\]\}»”’])")
_LEADING_PUNCT_RE = re.compile(r"([\(\[\{«“‘])\s+")


def detokenize(words: list[Word]) -> str:
    """Join word tokens, gluing standalone punctuation to adjacent words.

    NVIDIA Parakeet returns punctuation tokens (",", ".", "?") as separate
    WordInfo entries. Naively space-joining them produces "hello , world .".
    This function applies the space-join and then two regex passes to
    collapse the whitespace that surrounds attach-to-neighbor punctuation.

    Whisper-path tokens (already-punctuated like "world.") contain no
    whitespace before their punctuation, so they pass through unchanged.
    """
    if not words:
        return ""
    text = " ".join(w.word for w in words)
    text = _TRAILING_PUNCT_RE.sub(r"\1", text)
    text = _LEADING_PUNCT_RE.sub(r"\1", text)
    return text.strip()


def detokenize_text(text: str) -> str:
    """Clean already-assembled text (e.g. a concatenation of alt.transcript chunks).

    Parallel to detokenize() but operates on a pre-assembled string instead of
    a Word list. Same two regex passes, same order, so a future third rule added
    to detokenize() should also be added here — or both should delegate to a
    shared private helper if this grows.
    """
    text = _TRAILING_PUNCT_RE.sub(r"\1", text)
    text = _LEADING_PUNCT_RE.sub(r"\1", text)
    return text


SENT_END = {".", "!", "?", "。", "！", "？"}
MAX_SEGMENT_SEC = 15.0
SILENCE_SPLIT_SEC = 0.8


def segments_from_words(words: list[Word]) -> list[Segment]:
    """Group words into sentence-ish segments for UI display.

    Splits on:
      1. sentence-ending punctuation on the word itself,
      2. a >=0.8s silence between consecutive words (paragraph break),
      3. a hard cap of ~15s to keep rows scannable.

    If input is empty, returns []. Segments inherit each constituent word's
    speaker tag unchanged — speaker-based regrouping is a separate concern.
    """
    if not words:
        return []
    segments: list[Segment] = []
    cur: list[Word] = []

    def flush() -> None:
        if not cur:
            return
        segments.append(
            Segment(
                start=cur[0].start,
                end=cur[-1].end,
                text=detokenize(cur),
                words=list(cur),
            )
        )
        cur.clear()

    prev_end: float | None = None
    for w in words:
        if prev_end is not None and w.start - prev_end >= SILENCE_SPLIT_SEC:
            flush()
        cur.append(w)
        ends_sentence = bool(w.word) and w.word[-1] in SENT_END
        too_long = cur[-1].end - cur[0].start >= MAX_SEGMENT_SEC
        if ends_sentence or too_long:
            flush()
        prev_end = w.end
    flush()
    return segments


def regroup_by_speaker(words: list[Word]) -> list[Segment]:
    """Contiguous-same-speaker segments. Preserves word order."""
    segments: list[Segment] = []
    cur: list[Word] = []
    cur_speaker: str | None = None
    for w in words:
        if not cur:
            cur.append(w)
            cur_speaker = w.speaker
            continue
        if w.speaker != cur_speaker:
            segments.append(
                Segment(
                    start=cur[0].start,
                    end=cur[-1].end,
                    text=detokenize(cur),
                    speaker=cur_speaker,
                    words=list(cur),
                )
            )
            cur = [w]
            cur_speaker = w.speaker
        else:
            cur.append(w)
    if cur:
        segments.append(
            Segment(
                start=cur[0].start,
                end=cur[-1].end,
                text=detokenize(cur),
                speaker=cur_speaker,
                words=list(cur),
            )
        )
    return segments
