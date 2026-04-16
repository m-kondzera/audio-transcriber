"""Speaker diarization via pyannote.audio.

Loaded lazily and only when ``HF_TOKEN`` is set; if the model or token is
unavailable, ``run`` returns ``None`` so the transcription pipeline can
continue and the UI can surface a soft warning.

Alignment strategy: each Whisper word is assigned the speaker whose pyannote
turn contains the word's midpoint. Words are then regrouped into contiguous
same-speaker segments.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from . import settings
from .riva_asr import Segment, Word

_pipeline: Any = None
_load_failed = False


def _load() -> Any | None:
    """Return a cached pyannote pipeline, or None if unavailable."""
    global _pipeline, _load_failed
    if _pipeline is not None or _load_failed:
        return _pipeline
    if not settings.HF_TOKEN:
        _load_failed = True
        return None
    try:
        from pyannote.audio import Pipeline  # type: ignore

        _pipeline = Pipeline.from_pretrained(
            "pyannote/speaker-diarization-3.1",
            use_auth_token=settings.HF_TOKEN,
        )
        return _pipeline
    except Exception:
        _load_failed = True
        return None


def is_available() -> bool:
    """Cheap check: would ``run`` actually do something?"""
    return bool(settings.HF_TOKEN)


def run(wav_path: str | Path) -> list[tuple[float, float, str]] | None:
    """Return speaker turns ``[(start_sec, end_sec, speaker_id), ...]`` or None."""
    pipe = _load()
    if pipe is None:
        return None
    diarization = pipe(str(wav_path))
    turns: list[tuple[float, float, str]] = []
    for turn, _, speaker in diarization.itertracks(yield_label=True):
        turns.append((float(turn.start), float(turn.end), str(speaker)))
    return turns


def assign_speakers(
    words: list[Word], turns: list[tuple[float, float, str]]
) -> None:
    """Mutate ``words`` in place, setting ``speaker`` from the turn that
    contains each word's midpoint. Words outside any turn keep ``None``.
    """
    if not turns:
        return
    turns_sorted = sorted(turns, key=lambda t: t[0])
    i = 0
    for w in words:
        mid = (w.start + w.end) / 2.0
        while i < len(turns_sorted) and turns_sorted[i][1] < mid:
            i += 1
        if i < len(turns_sorted) and turns_sorted[i][0] <= mid <= turns_sorted[i][1]:
            w.speaker = turns_sorted[i][2]


def regroup_by_speaker(words: list[Word]) -> list[Segment]:
    """Group contiguous words into segments bounded by speaker changes."""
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
                    text=" ".join(x.word for x in cur).strip(),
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
                text=" ".join(x.word for x in cur).strip(),
                speaker=cur_speaker,
                words=list(cur),
            )
        )
    return segments
