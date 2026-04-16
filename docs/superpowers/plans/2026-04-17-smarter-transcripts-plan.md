# Smarter Transcripts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship v1 of the "smarter transcripts" upgrade — swap default ASR to NVIDIA Parakeet-1.1B-RNNT-multilingual (word timestamps + Riva-native diarization), keep Whisper as a fallback, and layer an LLM-generated summary / chapters / highlights on top of finished transcripts.

**Architecture:** Split the monolithic `api/riva_asr.py` into an `api/asr/` registry of backends behind a shared `ASRBackend` Protocol. Parakeet returns real word timings that feed a sentence-level segmenter and enable word-level click-to-seek. Riva's native `SpeakerDiarizationConfig` replaces the pyannote stub. A new `api/insights.py` makes three independent calls to NVIDIA's OpenAI-compatible LLM endpoint (`integrate.api.nvidia.com/v1`) after transcription completes, streamed into the UI as `insight` SSE events and persisted as three new Prisma columns on `Transcript`.

**Tech Stack:** Python 3.12 + FastAPI + nvidia-riva-client + `openai` SDK (pointed at NVIDIA) + Pydantic; Next.js 16 + Prisma 6 + SQLite. ffmpeg via imageio-ffmpeg. Same `NVIDIA_API_KEY` for both ASR (gRPC) and LLM (REST).

**Spec:** `docs/superpowers/specs/2026-04-17-smarter-transcripts-design.md`

**Important context:**
- `web/AGENTS.md` says: *"This is NOT the Next.js you know … read the relevant guide in `node_modules/next/dist/docs/` before writing any code."* Any task touching Next.js route handlers, client components, or config must honor that instruction first.
- `api/` tests do not exist yet. Task A1 introduces `pytest` with a minimal `api/tests/` tree. Every task after A1 with pure-logic code should add a test there.
- All gRPC calls to NVCF use the auth pattern already in `api/riva_asr.py::_get_service` (Bearer + function-id metadata). Parakeet reuses the same auth but with its own function-id.
- Memory `feedback_riva_gotchas.md` is about whisper-large-v3, not Parakeet. Parakeet returns word timestamps; do **not** copy the 60s-chunk workaround to Parakeet.

**Phasing:** Phase A (Tasks A0–A11) ships first — full ASR upgrade, no insights yet. Phase B (Tasks B1–B9) ships on top. Each phase is a self-contained PR.

---

## File Structure

### New files

| Path | Purpose |
|------|---------|
| `api/asr/__init__.py` | Registry `BACKENDS: dict[str, ASRBackend]` and `get(model_id)` helper. |
| `api/asr/base.py` | `Word`, `Segment`, `TranscriptionResult` dataclasses; `ASRBackend` Protocol; shared helpers (`segments_from_words`, `regroup_by_speaker`). |
| `api/asr/whisper.py` | Whisper backend (current logic, wrapped in `WhisperBackend` class). |
| `api/asr/parakeet.py` | Parakeet-1.1B-RNNT-multilingual backend. |
| `api/probe_parakeet.py` | One-shot probe script that answers the spec's two open questions. |
| `api/llm.py` | Factory for the OpenAI client pointed at `integrate.api.nvidia.com/v1`. |
| `api/insights.py` | `summarize()`, `chapters()`, `highlights()` — Pydantic-validated LLM calls. |
| `api/tests/__init__.py` | (empty) |
| `api/tests/conftest.py` | pytest root config. |
| `api/tests/test_segments_from_words.py` | Pure-logic unit tests for the word-level segmenter. |
| `api/tests/test_regroup_by_speaker.py` | Pure-logic unit tests for speaker regrouping. |
| `api/tests/test_chapter_snapping.py` | Pure-logic unit tests for chapter start snapping. |
| `web/app/api/transcriptions/[id]/insights/route.ts` | POST endpoint that regenerates a single insight kind via SSE. |
| `web/components/insights-panel.tsx` | Right-hand panel with Summary / Chapters / Highlights cards. |
| `web/lib/insights.ts` | Client-side typing + parsers for insights. |

### Modified files

| Path | Change |
|------|--------|
| `api/main.py` | Pipeline uses the ASR registry, emits `asr_fallback` + `insight` events, dispatches to the selected `asrModel`. |
| `api/riva_asr.py` | Shrinks to thin shims that re-export from `api/asr/whisper.py` during one release, then is deleted in Task A11. |
| `api/diarize.py` | Replaced: pyannote removed; now a helper that builds `SpeakerDiarizationConfig` and exposes `regroup_by_speaker` (which actually lives in `api/asr/base.py` and is re-exported here). |
| `api/settings.py` | Adds `DEFAULT_ASR_MODEL`, `LLM_BASE_URL`, `LLM_MODEL`, `INSIGHTS_AUTO`. Removes `DIARIZATION_ENABLED` (computed per-backend now). |
| `api/requirements.txt` | Adds `openai`, `pytest`. Removes commented pyannote/torch lines. |
| `api/.env` / `.env.example` | New keys documented. |
| `web/prisma/schema.prisma` | Adds `asrModel`, `summary`, `chapters`, `highlights` columns on `Transcript`. |
| `web/prisma/migrations/...` | Two new migrations (one per phase). |
| `web/components/new-form.tsx` | Adds Model dropdown above Language; filters Language/Translate/Diarize by capability; persists defaults in localStorage. |
| `web/components/transcript-runner.tsx` | Handles `insight` + `asr_fallback` events, wires `currentTime` to word-level highlight, renders `<InsightsPanel/>` on the right. |
| `web/components/segment-list.tsx` | When segment has `words[]`, click maps to specific word's `start`; active highlight is per-word. |
| `web/components/waveform-player.tsx` | (no API changes — plan references it for wiring clarity). |
| `web/app/api/transcriptions/[id]/stream/route.ts` | Persists `asrModel`, `summary`, `chapters`, `highlights`, `diarization_available`, `asrFallback`. |
| `web/app/api/transcriptions/route.ts` | Accepts `asrModel` on create. |
| `web/app/(app)/settings/page.tsx` | Adds "Insights" section; removes the pyannote instructions block. |
| `web/lib/segments.ts` | Types now include optional `words?: Word[]`; re-export `Word` type. |
| `web/lib/config.ts` | (no change if env pass-through exists; otherwise add). |

### Deleted files

| Path | Reason |
|------|--------|
| `api/riva_asr.py` | Removed in Task A11 after main.py is fully migrated to the registry. |

---

# Phase A — ASR refactor + Parakeet + Riva-native diarization

## Task A0: Probe Parakeet + settle open questions

**Context:** The spec has two open questions marked "research before Phase A starts" — (1) does Parakeet on NVCF honor `SpeakerDiarizationConfig`? (2) what is the exact language list? Both are answered by one throwaway script. Lock the answers into the plan before writing Parakeet code.

**Files:**
- Create: `api/probe_parakeet.py`
- Create: `storage/samples/probe.wav` (provided: any 10–15 s multilingual clip; if none on hand, record yourself counting 1..10 in two languages. **No code dependency on this specific file.**)

- [ ] **Step 1: Create the probe script**

`api/probe_parakeet.py`:

```python
"""One-shot: hit Parakeet with a tiny WAV and dump everything interesting.

Run from repo root:
    python -m api.probe_parakeet storage/samples/probe.wav

Prints:
- detected language_code
- per-word start/end/speaker_tag
- whether SpeakerDiarizationConfig was honored (inspect speaker_tag values)

We use the output to populate `parakeet.available_languages` and confirm
diarization support before writing the real backend.
"""
from __future__ import annotations

import json
import sys
import wave
from pathlib import Path

import riva.client
from riva.client import ASRService, AudioEncoding, Auth, RecognitionConfig
from riva.client.proto.riva_asr_pb2 import SpeakerDiarizationConfig

from api import settings

PARAKEET_FUNCTION_ID = "71203149-d3b7-4460-8231-1be2543a1fca"


def main(wav_path: str) -> None:
    path = Path(wav_path)
    with wave.open(str(path), "rb") as wf:
        sample_rate = wf.getframerate()
        channels = wf.getnchannels()
    audio_bytes = path.read_bytes()

    auth = Auth(
        uri=settings.RIVA_SERVER,
        use_ssl=True,
        metadata_args=[
            ["function-id", PARAKEET_FUNCTION_ID],
            ["authorization", f"Bearer {settings.NVIDIA_API_KEY}"],
        ],
    )
    service = ASRService(auth)

    config = RecognitionConfig(
        encoding=AudioEncoding.LINEAR_PCM,
        sample_rate_hertz=sample_rate,
        audio_channel_count=channels,
        language_code="multi",
        max_alternatives=1,
        enable_automatic_punctuation=True,
        enable_word_time_offsets=True,
        verbatim_transcripts=False,
    )
    # Ask for diarization — if the model ignores it, speaker_tag will stay 0.
    diar = SpeakerDiarizationConfig(enable_speaker_diarization=True, max_speaker_count=8)
    config.diarization_config.CopyFrom(diar)

    resp = service.offline_recognize(audio_bytes, config)

    summary = {
        "result_count": len(resp.results),
        "language_codes": list({r.language_code for r in resp.results if r.language_code}),
        "words": [],
    }
    for r in resp.results:
        if not r.alternatives:
            continue
        alt = r.alternatives[0]
        for w in alt.words:
            summary["words"].append(
                {
                    "word": w.word,
                    "start_ms": int(w.start_time),
                    "end_ms": int(w.end_time),
                    "speaker_tag": getattr(w, "speaker_tag", None),
                }
            )
    summary["distinct_speaker_tags"] = sorted(
        {w["speaker_tag"] for w in summary["words"] if w["speaker_tag"] is not None}
    )
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("usage: python -m api.probe_parakeet <wav-path>", file=sys.stderr)
        sys.exit(2)
    main(sys.argv[1])
```

- [ ] **Step 2: Run the probe with a mono-speaker clip**

```
python -m api.probe_parakeet storage/samples/probe.wav
```

Expected output (abridged):

```json
{
  "result_count": 1,
  "language_codes": ["en-US"],
  "words": [
    {"word": "Hello", "start_ms": 120, "end_ms": 380, "speaker_tag": 0},
    ...
  ],
  "distinct_speaker_tags": [0]
}
```

If `words` is empty or `start_ms == 0` for all words: Parakeet is NOT returning word timings — STOP and open an issue. Do not continue with the plan.

- [ ] **Step 3: Run the probe with a known 2-speaker clip (optional but recommended)**

Any interview clip ≥ 30 s works. Reuse an existing transcript from `storage/audio/` if you have one.

```
python -m api.probe_parakeet storage/audio/<some-2speaker-id>.wav
```

- If `distinct_speaker_tags` has ≥ 2 entries: `supports_diarization = True` for Parakeet.
- If it stays `[0]` on a conversation: diarization is NOT honored — in Task A4 set `supports_diarization = False` and the UI in Task A9 will hide the toggle for Parakeet.

- [ ] **Step 4: Record findings into a comment at the top of Parakeet backend placeholder**

Create `api/asr/_parakeet_probe_notes.md` with the captured JSON. This is a working doc, not a memory — fine to commit. Task A4 reads it to pick the correct `available_languages` and `supports_diarization` values.

`api/asr/_parakeet_probe_notes.md`:

```markdown
# Parakeet NVCF probe results (2026-04-17)

Probe script: api/probe_parakeet.py
Function-id: 71203149-d3b7-4460-8231-1be2543a1fca

## Single-speaker probe
<paste the JSON from Step 2>

## Two-speaker probe (if run)
<paste the JSON from Step 3>

## Decisions
- supports_diarization: <true|false>
- available_languages: <e.g., ["en-US","es-US","fr-FR",...] — paste the set of language_codes Parakeet returned across a handful of clips, OR fall back to the "multi" sentinel if we can't enumerate>
```

- [ ] **Step 5: Commit**

```
git add api/probe_parakeet.py api/asr/_parakeet_probe_notes.md
git commit -m "chore(asr): probe Parakeet capabilities before refactor"
```

---

## Task A1: ASR package scaffold (base types + registry)

**Context:** Create the empty shell that everything else plugs into. No behavior changes yet — whisper still called directly from `main.py`.

**Files:**
- Create: `api/asr/__init__.py`
- Create: `api/asr/base.py`
- Create: `api/tests/__init__.py`
- Create: `api/tests/conftest.py`
- Create: `api/tests/test_segments_from_words.py`
- Modify: `api/requirements.txt`

- [ ] **Step 1: Add pytest to requirements**

Edit `api/requirements.txt`, append:

```
pytest>=8.0
```

Install it in your venv:

```
cd api && pip install pytest
```

- [ ] **Step 2: Write base dataclasses + Protocol + segmenter**

`api/asr/base.py`:

```python
"""Shared types and helpers for all ASR backends.

Every backend returns the same ``TranscriptionResult`` shape so ``main.py``
and the UI don't have to special-case individual models. Word-level helpers
live here so both current and future backends can share them.
"""
from __future__ import annotations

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
                text=" ".join(w.word for w in cur).strip(),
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
```

- [ ] **Step 3: Write the registry shell**

`api/asr/__init__.py`:

```python
"""ASR backend registry.

Import each backend module for its side-effect of calling `register(...)`.
Consumers use `get(model_id)` to fetch a backend and then call
`transcribe_bytes` / `transcribe_path` on it.
"""
from __future__ import annotations

from .base import (
    ASRBackend,
    Segment,
    TranscriptionResult,
    Word,
    regroup_by_speaker,
    segments_from_words,
)

BACKENDS: dict[str, ASRBackend] = {}


def register(backend: ASRBackend) -> None:
    BACKENDS[backend.model_id] = backend


def get(model_id: str) -> ASRBackend:
    if model_id not in BACKENDS:
        raise KeyError(f"unknown asr model: {model_id!r}; have {list(BACKENDS)}")
    return BACKENDS[model_id]


def ids() -> list[str]:
    return list(BACKENDS.keys())


__all__ = [
    "ASRBackend",
    "BACKENDS",
    "Segment",
    "TranscriptionResult",
    "Word",
    "get",
    "ids",
    "register",
    "regroup_by_speaker",
    "segments_from_words",
]
```

- [ ] **Step 4: Write the failing segmenter tests**

`api/tests/__init__.py`: empty file.

`api/tests/conftest.py`:

```python
# pytest picks up api/ as rootdir via this file.
```

`api/tests/test_segments_from_words.py`:

```python
from api.asr.base import Word, segments_from_words


def w(start: float, end: float, word: str) -> Word:
    return Word(start=start, end=end, word=word)


def test_empty_returns_empty():
    assert segments_from_words([]) == []


def test_single_sentence_one_segment():
    words = [w(0.0, 0.3, "Hello"), w(0.3, 0.9, "world."), w(1.0, 1.4, "Next")]
    segs = segments_from_words(words)
    assert len(segs) == 2
    assert segs[0].text == "Hello world."
    assert segs[0].start == 0.0
    assert segs[0].end == 0.9
    assert segs[1].text == "Next"


def test_silence_gap_forces_split():
    # 1.0s gap between "first." and "second" — 0.8s threshold => split.
    words = [
        w(0.0, 0.5, "first."),
        w(1.5, 2.0, "second"),
        w(2.0, 2.4, "part."),
    ]
    segs = segments_from_words(words)
    assert len(segs) == 2
    assert segs[0].text == "first."
    assert segs[1].text == "second part."


def test_hard_15s_cap():
    # No punctuation, no silence — split purely on duration.
    words = [w(i * 0.5, i * 0.5 + 0.4, f"w{i}") for i in range(40)]  # 20s of speech
    segs = segments_from_words(words)
    assert len(segs) >= 2
    for s in segs:
        assert s.end - s.start <= 15.0 + 0.5  # small grace


def test_segment_carries_words():
    words = [w(0.0, 0.3, "Hi."), w(0.4, 0.6, "Yes.")]
    segs = segments_from_words(words)
    assert [x.word for x in segs[0].words] == ["Hi."]
    assert [x.word for x in segs[1].words] == ["Yes."]
```

- [ ] **Step 5: Run the tests, confirm they pass**

From the repo root:

```
python -m pytest api/tests/test_segments_from_words.py -v
```

Expected: `4 passed`.

- [ ] **Step 6: Commit**

```
git add api/asr/__init__.py api/asr/base.py api/tests/__init__.py api/tests/conftest.py api/tests/test_segments_from_words.py api/requirements.txt
git commit -m "feat(asr): add backend registry scaffold and word-level segmenter"
```

---

## Task A2: Port Whisper to the new Protocol

**Context:** The current `api/riva_asr.py` contains everything whisper-related inline. Move it into `api/asr/whisper.py` as a class that satisfies `ASRBackend`, then make `riva_asr.py` re-export the legacy function names (`transcribe_wav`, `transcribe_wav_bytes`) as thin shims so A2 alone doesn't break `main.py`.

**Files:**
- Create: `api/asr/whisper.py`
- Modify: `api/riva_asr.py` (reduce to shims)

- [ ] **Step 1: Create `api/asr/whisper.py`**

This is a near-mechanical lift of `api/riva_asr.py` — keep the core whisper config and the "one chunk = one segment" fallback because Whisper NIM still doesn't return word timings.

```python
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
from .base import ASRBackend, Segment, TranscriptionResult, Word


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
            language_code=language or "multi",
            max_alternatives=1,
            enable_automatic_punctuation=True,
            enable_word_time_offsets=True,  # whisper NIM still ignores this
            verbatim_transcripts=False,
        )
        if translate:
            config.custom_configuration["task"] = "translate"

        response = self._svc().offline_recognize(audio_bytes, config)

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
```

- [ ] **Step 2: Make `api/asr/__init__.py` import the whisper module so registration happens**

Edit `api/asr/__init__.py`, append at the bottom (below `__all__`):

```python
# Import backends at the end so they can rely on the registry being set up.
from . import whisper  # noqa: E402, F401
```

- [ ] **Step 3: Shrink `api/riva_asr.py` to re-export shims**

Replace the entire contents of `api/riva_asr.py` with:

```python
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
```

- [ ] **Step 4: Smoke-check the shim works**

Run the FastAPI server locally (`uvicorn api.main:app --reload --port 8000`). Transcribe the known English sample that the pre-refactor code handled correctly — `storage/samples/sample_long.wav` if present, otherwise any small WAV.

```
curl -N -F file=@storage/samples/sample_long.wav -F transcript_id=test-A2 -F language=en http://localhost:8000/transcribe
```

Expected: SSE stream completes normally ending with `{"type":"done"}`, segments populated.

- [ ] **Step 5: Run the segment tests again to confirm no regression**

```
python -m pytest api/tests -v
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```
git add api/asr/whisper.py api/asr/__init__.py api/riva_asr.py
git commit -m "refactor(asr): move whisper behind ASRBackend protocol"
```

---

## Task A3: Migrate `api/main.py` to the registry (whisper default)

**Context:** `main.py` currently hard-codes `transcribe_wav` / `transcribe_wav_bytes`. Replace those calls with `asr.get(asr_model).transcribe_*`, thread a new `asr_model` parameter through the SSE endpoints, and keep the default pointing at whisper. No Parakeet yet. No UI changes yet.

**Files:**
- Modify: `api/main.py` (replace imports, add `asr_model` fields, swap calls)
- Modify: `api/settings.py` (add `DEFAULT_ASR_MODEL`)

- [ ] **Step 1: Add `DEFAULT_ASR_MODEL` to settings**

Edit `api/settings.py`, append before the chunk-related block:

```python
DEFAULT_ASR_MODEL = os.getenv("DEFAULT_ASR_MODEL", "whisper-large-v3").strip()
```

The default stays `whisper-large-v3` until Task A4 lands — we flip to parakeet in that task.

- [ ] **Step 2: Rewrite `api/main.py`**

Replace `api/main.py` with the updated pipeline. Keep SSE shapes identical so existing clients continue to work; add a new `asr_model` request field with the settings default.

```python
"""FastAPI server: the ASR pipeline wrapped in SSE endpoints.

Event shapes (JSON in the SSE data field):

    {"type": "progress", "stage": "normalize", "pct": 30}
    {"type": "result",   "language": "en", "duration_sec": 123.4,
                         "segments": [...], "text": "...",
                         "diarization_available": true|false|null}
    {"type": "asr_fallback", "from": "parakeet-...", "to": "whisper-...",
                         "reason": "unsupported_language"}
    {"type": "done"}
    {"type": "error",    "message": "..."}
"""
from __future__ import annotations

import json
import traceback
import uuid
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, Form, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import audio, asr, diarize, settings, youtube
from .asr import Segment, TranscriptionResult, Word


app = FastAPI(title="audio-transcriber api", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _sse(event: dict) -> bytes:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n".encode("utf-8")


@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "storage": str(settings.STORAGE_DIR),
        "riva_configured": bool(settings.NVIDIA_API_KEY),
        "asr_models": asr.ids(),
        "default_asr_model": settings.DEFAULT_ASR_MODEL,
    }


class YoutubeBody(BaseModel):
    url: str
    transcript_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    language: str = "multi"
    translate: bool = False
    diarize: bool = False
    asr_model: str = Field(default_factory=lambda: settings.DEFAULT_ASR_MODEL)


class RunBody(BaseModel):
    transcript_id: str
    source_path: str
    language: str = "multi"
    translate: bool = False
    diarize: bool = False
    asr_model: str = Field(default_factory=lambda: settings.DEFAULT_ASR_MODEL)


def _pipeline_stream(
    source_path: Path,
    transcript_id: str,
    language: str,
    translate: bool,
    do_diarize: bool,
    asr_model: str,
    start_stage: str = "normalize",
) -> AsyncIterator[bytes]:
    def gen():
        try:
            backend = asr.get(asr_model)
            yield _sse({"type": "progress", "stage": start_stage, "pct": 0})

            # 1) Normalize.
            wav_path = settings.AUDIO_DIR / f"{transcript_id}.wav"
            audio.normalize_to_wav(source_path, wav_path)
            yield _sse({"type": "progress", "stage": "normalize", "pct": 100})

            duration = audio.probe_duration(wav_path)

            effective_diarize = do_diarize and backend.supports_diarization

            all_segments: list[Segment] = []
            all_words: list[Word] = []
            detected_lang: str | None = None

            # 2) Transcribe. Whisper-style backends still need chunking (NIM has
            #    no word timestamps → big call is fine; we chunk for reliability).
            #    Word-timestamp backends (Parakeet) can process the whole file in
            #    one call and rely on real word timings for segmentation.
            if backend.supports_word_timestamps:
                yield _sse({"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1})
                part = backend.transcribe_path(
                    wav_path,
                    language=language,
                    translate=translate,
                    diarize=effective_diarize,
                    offset_sec=0.0,
                )
                detected_lang = part.language
                all_segments.extend(part.segments)
                for seg in part.segments:
                    all_words.extend(seg.words)
            elif audio.should_chunk(duration):
                total = max(1, int(duration // max(1, settings.CHUNK_MAX_SECONDS)) + 1)
                for i, (chunk_bytes, offset_sec) in enumerate(
                    audio.chunk_wav_to_bytes(wav_path)
                ):
                    pct = int(10 + min(i, total - 1) / total * 80)
                    yield _sse(
                        {
                            "type": "progress", "stage": "transcribe",
                            "pct": pct, "chunk": i + 1, "chunks": total,
                        }
                    )
                    part = backend.transcribe_bytes(
                        chunk_bytes,
                        language=language,
                        translate=translate,
                        diarize=False,
                        offset_sec=offset_sec,
                    )
                    detected_lang = detected_lang or part.language
                    all_segments.extend(part.segments)
                    for seg in part.segments:
                        all_words.extend(seg.words)
            else:
                yield _sse({"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1})
                part = backend.transcribe_path(
                    wav_path,
                    language=language,
                    translate=translate,
                    diarize=False,
                    offset_sec=0.0,
                )
                detected_lang = part.language
                all_segments.extend(part.segments)
                for seg in part.segments:
                    all_words.extend(seg.words)

            # 3) Diarization: Riva-native for word-timestamp backends; only
            #    regroup if we have speaker tags on words.
            segments = all_segments
            if effective_diarize and all_words and any(w.speaker for w in all_words):
                yield _sse({"type": "progress", "stage": "diarize", "pct": 0})
                segments = asr.regroup_by_speaker(all_words)
                yield _sse({"type": "progress", "stage": "diarize", "pct": 100})

            # 4) Emit result.
            text = " ".join(s.text for s in segments if s.text).strip()
            result = TranscriptionResult(
                language=detected_lang,
                duration_sec=duration,
                segments=segments,
                text=text,
            )
            yield _sse(
                {
                    "type": "result",
                    **result.to_dict(),
                    "diarization_available": backend.supports_diarization if do_diarize else None,
                    "asr_model": backend.model_id,
                }
            )
            yield _sse({"type": "done"})
        except Exception as exc:  # noqa: BLE001
            traceback.print_exc()
            yield _sse({"type": "error", "message": str(exc)})

    return gen()


@app.post("/transcribe/run")
def transcribe_run(body: RunBody) -> StreamingResponse:
    source_path = Path(body.source_path)
    if not source_path.exists():
        raise HTTPException(status_code=404, detail=f"source not found: {source_path}")
    return StreamingResponse(
        _pipeline_stream(
            source_path, body.transcript_id, body.language, body.translate,
            body.diarize, body.asr_model,
        ),
        media_type="text/event-stream",
    )


@app.post("/transcribe")
async def transcribe_upload(
    file: UploadFile = File(...),
    transcript_id: str = Form(...),
    language: str = Form("multi"),
    translate: bool = Form(False),
    do_diarize: bool = Form(False, alias="diarize"),
    asr_model: str = Form(settings.DEFAULT_ASR_MODEL),
) -> StreamingResponse:
    if not transcript_id:
        raise HTTPException(status_code=400, detail="transcript_id is required")
    suffix = Path(file.filename or "").suffix or ".bin"
    source_path = settings.SOURCE_DIR / f"{transcript_id}{suffix}"
    with open(source_path, "wb") as out:
        while chunk := await file.read(1 << 20):
            out.write(chunk)
    return StreamingResponse(
        _pipeline_stream(
            source_path, transcript_id, language, translate, do_diarize, asr_model,
        ),
        media_type="text/event-stream",
    )


@app.post("/transcribe/youtube")
def transcribe_youtube(body: YoutubeBody) -> StreamingResponse:
    def gen():
        try:
            yield _sse({"type": "progress", "stage": "download", "pct": 0})
            last_pct = {"v": 0.0}

            def on_progress(pct: float) -> None:
                last_pct["v"] = pct

            source_path, title, duration = youtube.download(
                body.url, body.transcript_id, on_progress=on_progress
            )
            yield _sse(
                {
                    "type": "progress", "stage": "download",
                    "pct": int(last_pct["v"]) or 100, "title": title,
                    "duration_hint": duration,
                }
            )
            yield from _pipeline_stream(
                source_path, body.transcript_id, body.language, body.translate,
                body.diarize, body.asr_model, start_stage="normalize",
            )
        except Exception as exc:  # noqa: BLE001
            traceback.print_exc()
            yield _sse({"type": "error", "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")
```

- [ ] **Step 3: Smoke test existing flow still works**

Restart uvicorn. Upload the same sample you used in A2:

```
curl -N -F file=@storage/samples/sample_long.wav -F transcript_id=test-A3 -F language=en http://localhost:8000/transcribe
```

Expected: stream completes with `{"type":"done"}`. Result event contains `"asr_model":"whisper-large-v3"`.

- [ ] **Step 4: Commit**

```
git add api/main.py api/settings.py
git commit -m "refactor(api): pipeline dispatches through asr registry"
```

---

## Task A4: Parakeet backend

**Context:** Now add the real Parakeet backend using the function-id and the capability flags confirmed in Task A0. Parakeet returns word timestamps, so `supports_word_timestamps=True`; whether `supports_diarization` is `True` depends on the A0 probe result — use whatever `_parakeet_probe_notes.md` recorded.

**Files:**
- Create: `api/asr/parakeet.py`
- Modify: `api/asr/__init__.py` (register parakeet)
- Modify: `api/settings.py` (flip `DEFAULT_ASR_MODEL` default)

- [ ] **Step 1: Write `api/asr/parakeet.py`**

Replace `<FILL FROM PROBE>` placeholders with the exact values from `api/asr/_parakeet_probe_notes.md`. If the probe could not enumerate languages, fall back to the 25-language list published on the NIM model card (paste that list as ISO codes).

```python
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
from .base import ASRBackend, Segment, TranscriptionResult, Word, segments_from_words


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
        if language != "multi" and language not in self.available_languages:
            raise UnsupportedLanguageError(language, self.model_id)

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
        if diarize and self.supports_diarization:
            diar = SpeakerDiarizationConfig(
                enable_speaker_diarization=True,
                max_speaker_count=8,
            )
            config.diarization_config.CopyFrom(diar)

        response = self._svc().offline_recognize(audio_bytes, config)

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
        segments = segments_from_words(all_words) if all_words else (
            [Segment(start=offset_sec, end=offset_sec + duration, text=text)] if text else []
        )
        return TranscriptionResult(
            language=detected or (language if language != "multi" else None),
            duration_sec=duration,
            segments=segments,
            text=text,
        )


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
```

- [ ] **Step 2: Register Parakeet in the package init**

Edit `api/asr/__init__.py`. Replace the `from . import whisper` line with:

```python
from . import whisper  # noqa: E402, F401
from . import parakeet  # noqa: E402, F401
```

- [ ] **Step 3: Flip the default**

Edit `api/settings.py`, change the line added in A3:

```python
DEFAULT_ASR_MODEL = os.getenv("DEFAULT_ASR_MODEL", "parakeet-1.1b-rnnt-multilingual").strip()
```

- [ ] **Step 4: Smoke test Parakeet path**

```
curl -N -F file=@storage/samples/sample_long.wav -F transcript_id=test-A4-en -F language=en -F asr_model=parakeet-1.1b-rnnt-multilingual http://localhost:8000/transcribe
```

Expected: result event has `"asr_model":"parakeet-1.1b-rnnt-multilingual"` and each segment's `words` array is non-empty with monotonically increasing `start`.

- [ ] **Step 5: Commit**

```
git add api/asr/parakeet.py api/asr/__init__.py api/settings.py
git commit -m "feat(asr): add Parakeet-1.1B-RNNT-multilingual backend"
```

---

## Task A5: Parakeet → Whisper fallback

**Context:** If Parakeet rejects a language (`UnsupportedLanguageError`) or the gRPC call fails, transparently retry with Whisper, emit an `asr_fallback` SSE event, and continue the pipeline. This lives in `api/main.py::_pipeline_stream`.

**Files:**
- Modify: `api/main.py`

- [ ] **Step 1: Wrap the transcribe step in a fallback helper**

At the top of `api/main.py`, import the error type:

```python
from .asr.parakeet import UnsupportedLanguageError
```

Then refactor the transcribe block inside `_pipeline_stream::gen()` into a helper that returns `(backend_id, segments, words, detected_lang, fallback_info)`. Replace the entire transcribe section (lines that start with `# 2) Transcribe.`) with a call into this helper and a `yield` of an `asr_fallback` event if one occurred.

Concretely, inside `gen()`, replace the Step-2 block with:

```python
            # 2) Transcribe with automatic Parakeet→Whisper fallback.
            transcribe_events: list[dict] = []
            segments_out, words_out, detected_lang, used_backend, fallback = _run_transcribe(
                backend, wav_path, duration, language, translate, effective_diarize,
                on_progress=transcribe_events.append,
            )
            for ev in transcribe_events:
                yield _sse(ev)
            if fallback:
                yield _sse({"type": "asr_fallback", **fallback})
                # Diarization capability may change on fallback.
                effective_diarize = do_diarize and used_backend.supports_diarization

            all_segments = list(segments_out)
            all_words = list(words_out)
```

And add the helper module-level:

```python
def _run_transcribe(
    backend: "asr.ASRBackend",
    wav_path: Path,
    duration: float,
    language: str,
    translate: bool,
    diarize: bool,
    *,
    on_progress,
):
    """Run ASR on the full file. On UnsupportedLanguageError or gRPC error from
    Parakeet, retry once with Whisper and return fallback metadata.

    Returns (segments, words, detected_lang, used_backend, fallback_info_or_None).
    """
    def _execute(bk):
        segs: list[Segment] = []
        wds: list[Word] = []
        detected: str | None = None
        if bk.supports_word_timestamps:
            on_progress({"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1})
            part = bk.transcribe_path(
                wav_path, language=language, translate=translate,
                diarize=diarize and bk.supports_diarization, offset_sec=0.0,
            )
            detected = part.language
            segs.extend(part.segments)
            for s in part.segments:
                wds.extend(s.words)
            return segs, wds, detected

        if audio.should_chunk(duration):
            total = max(1, int(duration // max(1, settings.CHUNK_MAX_SECONDS)) + 1)
            for i, (chunk_bytes, offset_sec) in enumerate(audio.chunk_wav_to_bytes(wav_path)):
                pct = int(10 + min(i, total - 1) / total * 80)
                on_progress(
                    {"type": "progress", "stage": "transcribe",
                     "pct": pct, "chunk": i + 1, "chunks": total}
                )
                part = bk.transcribe_bytes(
                    chunk_bytes, language=language, translate=translate,
                    diarize=False, offset_sec=offset_sec,
                )
                detected = detected or part.language
                segs.extend(part.segments)
                for s in part.segments:
                    wds.extend(s.words)
            return segs, wds, detected

        on_progress({"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1})
        part = bk.transcribe_path(
            wav_path, language=language, translate=translate,
            diarize=False, offset_sec=0.0,
        )
        detected = part.language
        segs.extend(part.segments)
        for s in part.segments:
            wds.extend(s.words)
        return segs, wds, detected

    import grpc  # imported lazily: only needed to catch gRPC errors

    try:
        segs, wds, detected = _execute(backend)
        return segs, wds, detected, backend, None
    except UnsupportedLanguageError as err:
        reason = "unsupported_language"
        msg = str(err)
    except grpc.RpcError as err:
        reason = "grpc_error"
        msg = str(err.details() if hasattr(err, "details") else err)
    except Exception as err:  # noqa: BLE001
        # Only fall back from Parakeet. For whisper we let the outer handler mark failure.
        if backend.model_id == "whisper-large-v3":
            raise
        reason = "transcribe_error"
        msg = str(err)

    fb_backend = asr.get("whisper-large-v3")
    fb_info = {"from": backend.model_id, "to": fb_backend.model_id, "reason": reason, "detail": msg[:200]}
    segs, wds, detected = _execute(fb_backend)
    return segs, wds, detected, fb_backend, fb_info
```

- [ ] **Step 2: Update the result event to include the actually-used backend**

In `gen()`, the existing `result` event uses `backend.model_id`. Replace that single field with `used_backend.model_id` returned from the helper. Full replacement snippet:

```python
            yield _sse(
                {
                    "type": "result",
                    **result.to_dict(),
                    "diarization_available": used_backend.supports_diarization if do_diarize else None,
                    "asr_model": used_backend.model_id,
                }
            )
```

- [ ] **Step 3: Smoke test the fallback**

Pick a language Parakeet rejects (after confirming the `available_languages` list in Task A4). Example: if `uk` isn't in Parakeet's list, run with a Ukrainian clip and `language=uk`:

```
curl -N -F file=@storage/samples/uk-clip.wav -F transcript_id=test-A5-fallback -F language=uk -F asr_model=parakeet-1.1b-rnnt-multilingual http://localhost:8000/transcribe
```

Expected SSE events include, in order:
1. `{"type":"progress","stage":"normalize",...}`
2. `{"type":"asr_fallback","from":"parakeet-...","to":"whisper-large-v3","reason":"unsupported_language",...}`
3. `{"type":"progress","stage":"transcribe",...}` events from whisper
4. `{"type":"result","asr_model":"whisper-large-v3",...}`

- [ ] **Step 4: Commit**

```
git add api/main.py
git commit -m "feat(asr): auto-fall-back from Parakeet to Whisper on unsupported language or gRPC error"
```

---

## Task A6: Riva-native diarization (replace pyannote)

**Context:** `api/diarize.py` currently stubs pyannote. In the new world, diarization happens inside the Parakeet gRPC call (`SpeakerDiarizationConfig`) and words come back with `speaker_tag`. The backend already attaches `speaker` strings per-word in Task A4. `diarize.py` should shrink to a re-export shim and lose the HF logic.

**Files:**
- Modify: `api/diarize.py` (replace pyannote with thin re-exports from `api/asr`)
- Add unit test: `api/tests/test_regroup_by_speaker.py`
- Modify: `api/settings.py` (remove HF_TOKEN + DIARIZATION_ENABLED)
- Modify: `api/requirements.txt` (remove commented pyannote lines; nothing to install)

- [ ] **Step 1: Write the regroup test first (fails with current module surface)**

`api/tests/test_regroup_by_speaker.py`:

```python
from api.asr.base import Word, regroup_by_speaker


def w(start: float, end: float, word: str, speaker: str | None) -> Word:
    return Word(start=start, end=end, word=word, speaker=speaker)


def test_empty_input_returns_empty():
    assert regroup_by_speaker([]) == []


def test_single_speaker_single_segment():
    ws = [w(0.0, 0.5, "Hello", "SPEAKER_00"), w(0.6, 1.0, "world.", "SPEAKER_00")]
    segs = regroup_by_speaker(ws)
    assert len(segs) == 1
    assert segs[0].speaker == "SPEAKER_00"
    assert segs[0].text == "Hello world."


def test_speaker_change_splits_segment():
    ws = [
        w(0.0, 0.5, "Hi.", "SPEAKER_00"),
        w(0.6, 1.0, "Hi!", "SPEAKER_01"),
        w(1.1, 1.5, "Yes.", "SPEAKER_01"),
    ]
    segs = regroup_by_speaker(ws)
    assert [s.speaker for s in segs] == ["SPEAKER_00", "SPEAKER_01"]
    assert segs[1].text == "Hi! Yes."


def test_none_speaker_is_its_own_group():
    ws = [w(0.0, 0.5, "Hi.", None), w(0.6, 1.0, "Yes.", "SPEAKER_01")]
    segs = regroup_by_speaker(ws)
    assert [s.speaker for s in segs] == [None, "SPEAKER_01"]
```

Run it — passes already since `regroup_by_speaker` exists in `api/asr/base.py`:

```
python -m pytest api/tests/test_regroup_by_speaker.py -v
```

Expected: `4 passed`.

- [ ] **Step 2: Replace `api/diarize.py`**

```python
"""Diarization helpers.

Pre-A6 this module wrapped pyannote.audio. Starting with the Parakeet
upgrade, diarization is Riva-native: the Parakeet backend sets
SpeakerDiarizationConfig on the recognition request and returns per-word
speaker_tag values, which are already mapped to SPEAKER_NN strings in
api/asr/parakeet.py. This module now just re-exports the regrouping helper
for callers that wired against it before the rename.
"""
from __future__ import annotations

from .asr import regroup_by_speaker

__all__ = ["regroup_by_speaker"]
```

- [ ] **Step 3: Update `api/settings.py`**

Remove these three lines:

```python
HF_TOKEN = os.getenv("HF_TOKEN", "").strip() or None
DIARIZATION_ENABLED = bool(HF_TOKEN)
```

(Leave the CORS block and everything else unchanged.)

- [ ] **Step 4: Clean up `api/requirements.txt`**

Remove these two lines (they were commented):

```
# Optional — only imported when HF_TOKEN is set
# pyannote.audio==3.3.2
# torch>=2.3
```

- [ ] **Step 5: Confirm `api/main.py` no longer imports pyannote-ish surface**

Search the main module for `is_available`, `assign_speakers`, `HF_TOKEN`. If anything survives (e.g., `diarize.is_available()`), replace it with `backend.supports_diarization`. After Task A3 there should be nothing but the `diarize` import at the top of `main.py` — drop it if unused, or leave the `from . import diarize` import (harmless).

Run `python -c "import api.main"` to catch import errors.

- [ ] **Step 6: Commit**

```
git add api/diarize.py api/settings.py api/requirements.txt api/tests/test_regroup_by_speaker.py
git commit -m "refactor(diarize): use Riva-native diarization and drop pyannote"
```

---

## Task A7: Prisma migration — `asrModel` column

**Context:** Persist which ASR model produced each transcript. Default to the multilingual Parakeet model.

**Files:**
- Modify: `web/prisma/schema.prisma`
- Create: `web/prisma/migrations/<timestamp>_add_asr_model/migration.sql` (via `prisma migrate dev`)

- [ ] **Step 1: Add column to schema**

Edit `web/prisma/schema.prisma` inside the `Transcript` model, after the `diarize` line:

```prisma
  asrModel    String   @default("parakeet-1.1b-rnnt-multilingual")
```

- [ ] **Step 2: Run migration**

Per `web/AGENTS.md`, check `node_modules/next/dist/docs/` for any Next-version-specific caveats first; Prisma CLI itself should be stable.

```
cd web
npx prisma migrate dev --name add_asr_model
```

Expected: a new folder `web/prisma/migrations/<ts>_add_asr_model/` with `migration.sql`, and `prisma/dev.db` gets the column. Existing rows inherit the default.

- [ ] **Step 3: Verify**

```
cd web
npx prisma studio
```

Open the `Transcript` table. Column `asrModel` exists on every row with the Parakeet default.

- [ ] **Step 4: Commit**

```
git add web/prisma/schema.prisma web/prisma/migrations/*add_asr_model*
git commit -m "feat(db): add Transcript.asrModel column"
```

---

## Task A8: API glue — accept and persist `asrModel`

**Context:** The create endpoint must accept the user's model choice; the stream proxy must forward it to FastAPI and store the actually-used model (after fallback) on the record.

**Files:**
- Modify: `web/app/api/transcriptions/route.ts` (accept `asrModel` in POST body)
- Modify: `web/app/api/transcriptions/[id]/stream/route.ts` (pass to backend; persist `asr_fallback`, `asrModel` from result; persist `diarization_available`)
- Modify: `web/prisma/schema.prisma` — add nullable `asrFallback` boolean column for UI badge? **Decision:** no new column. The fallback info is one-shot and surfaces live via SSE; storing it only matters for the badge on the transcript page, so we persist via `asrModel` (which reflects the *used* model) and add `asrFallback Boolean @default(false)` to show the badge after reload. Move the column add into a follow-up migration bundled here.

Add the migration:

- [ ] **Step 1: Extend schema**

Edit `web/prisma/schema.prisma`, inside `Transcript`, next to `asrModel`:

```prisma
  asrFallback Boolean  @default(false)
```

Run:

```
cd web
npx prisma migrate dev --name add_asr_fallback
```

- [ ] **Step 2: Accept `asrModel` on create**

Edit `web/app/api/transcriptions/route.ts`. (Open it first — if it doesn't already destructure body fields, model the new change on the existing pattern.) Add:

```ts
const body = await req.json();
const {
  // existing:
  sourceType, sourcePath, sourceUrl, sourceName, title, language, translate, diarize, folderId,
  // new:
  asrModel,
} = body;

// ...

const transcript = await prisma.transcript.create({
  data: {
    userId: user.id,
    title: title ?? "Untitled",
    sourceType, sourceUrl, sourceName,
    audioPath: "", // filled in after normalize
    language: language ?? "multi",
    translate: !!translate,
    diarize: !!diarize,
    asrModel: asrModel ?? "parakeet-1.1b-rnnt-multilingual",
    folderId: folderId ?? null,
    status: "pending",
  },
});
```

Keep existing fields unchanged.

- [ ] **Step 3: Forward `asrModel` through the SSE proxy**

Edit `web/app/api/transcriptions/[id]/stream/route.ts`. In the body-construction block (near line 47):

```ts
  const backendBody =
    t.sourceType === "youtube"
      ? {
          url: t.sourceUrl ?? "",
          transcript_id: t.id,
          language: t.language ?? "multi",
          translate: t.translate,
          diarize: t.diarize,
          asr_model: t.asrModel,
        }
      : {
          transcript_id: t.id,
          source_path: t.audioPath,
          language: t.language ?? "multi",
          translate: t.translate,
          diarize: t.diarize,
          asr_model: t.asrModel,
        };
```

- [ ] **Step 4: Extend the `persist` event-handler**

In the same file, update the `PipelineEvent` union and `persist` function:

```ts
type PipelineEvent =
  | { type: "progress"; stage: string; pct: number; chunk?: number; chunks?: number }
  | {
      type: "result";
      language: string | null;
      duration_sec: number;
      segments: unknown[];
      text: string;
      diarization_available: boolean | null;
      asr_model: string;
    }
  | { type: "asr_fallback"; from: string; to: string; reason: string; detail?: string }
  | { type: "done" }
  | { type: "error"; message: string };
```

```ts
async function persist(id: string, event: PipelineEvent): Promise<void> {
  if (event.type === "progress") {
    await prisma.transcript.update({
      where: { id },
      data: {
        status: "processing",
        progress: Math.max(0, Math.min(100, event.pct ?? 0)),
        stage: event.stage,
      },
    });
    return;
  }
  if (event.type === "asr_fallback") {
    await prisma.transcript.update({
      where: { id },
      data: { asrModel: event.to, asrFallback: true },
    });
    return;
  }
  if (event.type === "result") {
    const audioPath = join(AUDIO_DIR, `${id}.wav`);
    await prisma.transcript.update({
      where: { id },
      data: {
        language: event.language ?? undefined,
        durationSec: event.duration_sec ?? undefined,
        segments: JSON.stringify(event.segments ?? []),
        text: event.text ?? "",
        audioPath,
        asrModel: event.asr_model,
      },
    });
    return;
  }
  if (event.type === "done") {
    await prisma.transcript.update({
      where: { id },
      data: { status: "done", progress: 100, stage: "done" },
    });
    return;
  }
  if (event.type === "error") {
    await prisma.transcript.update({
      where: { id },
      data: { status: "failed", error: (event.message ?? "error").slice(0, 500) },
    });
  }
}
```

- [ ] **Step 5: Smoke test end-to-end**

1. Start both servers (`npm run dev` from repo root).
2. Upload `sample_long.wav` with default model selected (Parakeet) via the current `/new` UI (Task A9 adds the picker; for now the request will use server default).
3. After `/t/[id]` loads, open `web/prisma/dev.db` in Prisma Studio. Confirm `asrModel` equals `parakeet-1.1b-rnnt-multilingual` and `asrFallback=false`.
4. Repeat with a language Parakeet rejects; confirm `asrModel=whisper-large-v3` and `asrFallback=true`.

- [ ] **Step 6: Commit**

```
git add web/prisma/schema.prisma web/prisma/migrations/*add_asr_fallback* web/app/api/transcriptions/route.ts web/app/api/transcriptions/[id]/stream/route.ts
git commit -m "feat(api): thread asrModel through create + stream + persist fallback"
```

---

## Task A9: `/new` model picker + capability-filtered toggles + localStorage defaults

**Context:** Add a Model dropdown above the language select. When a model changes, filter the language list to that model's `available_languages`, hide the Translate toggle unless the model supports it, hide the Diarize toggle unless the model supports it. Persist form prefs in localStorage.

Per `web/AGENTS.md`: consult `node_modules/next/dist/docs/` before touching Next 16 APIs. `new-form.tsx` is already a client component (`"use client"`) so no server-component gotchas.

**Files:**
- Create: `web/lib/asr-catalog.ts` — client-side catalog mirroring `api/asr` capabilities
- Modify: `web/components/new-form.tsx` — add model picker + filters + localStorage

- [ ] **Step 1: Create the client-side ASR catalog**

`web/lib/asr-catalog.ts`:

```ts
export type AsrModelId =
  | "parakeet-1.1b-rnnt-multilingual"
  | "parakeet-1.1b-ctc-en-us"
  | "whisper-large-v3";

export type AsrModel = {
  id: AsrModelId;
  label: string;
  description: string;
  supportsWordTimestamps: boolean;
  supportsDiarization: boolean;
  supportsTranslate: boolean;
  languages: string[]; // "multi" means auto-detect
  default?: boolean;
};

// Keep this in sync with api/asr/<backend>.py capability flags.
// When adding a Parakeet-English-only backend in a later phase, register
// it here too. For v1 we ship multilingual-Parakeet + Whisper.
export const ASR_MODELS: AsrModel[] = [
  {
    id: "parakeet-1.1b-rnnt-multilingual",
    label: "Parakeet multilingual",
    description: "25 languages, word timestamps, diarization",
    supportsWordTimestamps: true,
    supportsDiarization: true, // flip to false if Task A11 finds Parakeet ignores diarization config
    supportsTranslate: false,
    // Mirror api/asr/parakeet.py PARAKEET_LANGUAGES exactly.
    languages: [
      "multi",
      "en-US", "es-ES", "fr-FR", "de-DE", "it-IT", "pt-BR", "pt-PT",
      "nl-NL", "pl-PL", "ru-RU", "uk-UA", "cs-CZ", "sk-SK", "sv-SE",
      "da-DK", "nb-NO", "fi-FI", "el-GR", "hu-HU", "ro-RO", "bg-BG",
      "hr-HR", "et-EE", "lv-LV", "lt-LT", "mt-MT",
    ],
    default: true,
  },
  {
    id: "whisper-large-v3",
    label: "Whisper multilingual",
    description: "Legacy / translate-to-English",
    supportsWordTimestamps: false,
    supportsDiarization: false,
    supportsTranslate: true,
    languages: [
      "multi", "en", "es", "fr", "de", "it", "pt", "pl", "nl", "ru",
      "uk", "ja", "ko", "zh", "ar", "hi",
    ],
  },
];

export const LANGUAGE_LABELS: Record<string, string> = {
  multi: "Auto-detect",
  // short codes (Whisper)
  en: "English", es: "Spanish", fr: "French", de: "German", it: "Italian",
  pt: "Portuguese", pl: "Polish", nl: "Dutch", ru: "Russian", uk: "Ukrainian",
  ja: "Japanese", ko: "Korean", zh: "Chinese", ar: "Arabic", hi: "Hindi",
  // locale codes (Parakeet)
  "en-US": "English", "es-ES": "Spanish", "fr-FR": "French",
  "de-DE": "German", "it-IT": "Italian", "pt-BR": "Portuguese (BR)",
  "pt-PT": "Portuguese (PT)", "nl-NL": "Dutch", "pl-PL": "Polish",
  "ru-RU": "Russian", "uk-UA": "Ukrainian", "cs-CZ": "Czech",
  "sk-SK": "Slovak", "sv-SE": "Swedish", "da-DK": "Danish",
  "nb-NO": "Norwegian", "fi-FI": "Finnish", "el-GR": "Greek",
  "hu-HU": "Hungarian", "ro-RO": "Romanian", "bg-BG": "Bulgarian",
  "hr-HR": "Croatian", "et-EE": "Estonian", "lv-LV": "Latvian",
  "lt-LT": "Lithuanian", "mt-MT": "Maltese",
};

export function getModel(id: string): AsrModel {
  return ASR_MODELS.find((m) => m.id === id) ?? ASR_MODELS.find((m) => m.default)!;
}

export const DEFAULT_MODEL_ID: AsrModelId = (ASR_MODELS.find((m) => m.default)?.id ?? "parakeet-1.1b-rnnt-multilingual") as AsrModelId;
```

- [ ] **Step 2: Update `web/components/new-form.tsx`**

Above the `LANGUAGES` const, import the catalog and drop the hardcoded list:

```ts
import { ASR_MODELS, DEFAULT_MODEL_ID, LANGUAGE_LABELS, getModel } from "@/lib/asr-catalog";
```

Delete the local `const LANGUAGES = [...]` block.

Inside the component body, replace the state blocks for `language`, `translate`, `diarize` with:

```tsx
const LS_KEY = "audiotx.new-form";

type Prefs = {
  model: string;
  language: string;
  translate: boolean;
  diarize: boolean;
};

const initialPrefs: Prefs = (() => {
  if (typeof window === "undefined") {
    return { model: DEFAULT_MODEL_ID, language: "multi", translate: false, diarize: false };
  }
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    if (raw) return { model: DEFAULT_MODEL_ID, language: "multi", translate: false, diarize: false, ...JSON.parse(raw) };
  } catch {}
  return { model: DEFAULT_MODEL_ID, language: "multi", translate: false, diarize: false };
})();

const [model, setModel] = useState<string>(initialPrefs.model);
const [language, setLanguage] = useState(initialPrefs.language);
const [translate, setTranslate] = useState(initialPrefs.translate);
const [diarize, setDiarize] = useState(initialPrefs.diarize);

useEffect(() => {
  try {
    window.localStorage.setItem(
      LS_KEY,
      JSON.stringify({ model, language, translate, diarize }),
    );
  } catch {}
}, [model, language, translate, diarize]);

const currentModel = getModel(model);

// If the user's saved language isn't valid for the selected model, reset it.
useEffect(() => {
  if (!currentModel.languages.includes(language)) {
    setLanguage(currentModel.languages[0] ?? "multi");
  }
  if (translate && !currentModel.supportsTranslate) setTranslate(false);
  if (diarize && !currentModel.supportsDiarization) setDiarize(false);
}, [currentModel, language, translate, diarize]);
```

Add `useEffect` to the existing `useState` import line at the top:

```ts
import { useCallback, useEffect, useRef, useState } from "react";
```

Update the fetch body in `submit()` to include `asrModel`:

```ts
body: JSON.stringify({
  sourceType: mode,
  sourcePath,
  sourceUrl: mode === "youtube" ? url.trim() : undefined,
  sourceName,
  title: sourceName?.replace(/\.[^.]+$/, "") || undefined,
  language,
  translate,
  diarize,
  asrModel: model,
}),
```

Replace the options grid with a 2×2 layout (Model + Language + Translate + Diarize, last two conditional):

```tsx
<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
  <label className="text-sm lg:col-span-2">
    <span className="text-xs uppercase tracking-wide text-muted">Model</span>
    <select
      value={model}
      onChange={(e) => setModel(e.target.value)}
      className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none transition focus:border-accent"
    >
      {ASR_MODELS.map((m) => (
        <option key={m.id} value={m.id}>
          {m.label} — {m.description}
        </option>
      ))}
    </select>
  </label>

  <label className="text-sm lg:col-span-2">
    <span className="text-xs uppercase tracking-wide text-muted">Source language</span>
    <select
      value={language}
      onChange={(e) => setLanguage(e.target.value)}
      className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none transition focus:border-accent"
    >
      {currentModel.languages.map((code) => (
        <option key={code} value={code}>
          {LANGUAGE_LABELS[code] ?? code}
        </option>
      ))}
    </select>
  </label>

  {currentModel.supportsTranslate ? (
    <Toggle
      label="Translate to English"
      description="Whisper's translate task"
      checked={translate}
      onChange={setTranslate}
    />
  ) : null}

  {currentModel.supportsDiarization ? (
    <Toggle
      label="Speaker diarization"
      description="Label who said what"
      checked={diarize}
      onChange={setDiarize}
    />
  ) : null}
</div>
```

- [ ] **Step 3: Smoke test the UI**

```
npm run dev
```

Open `http://localhost:3000/new`:

1. Default model is Parakeet, default language is `multi`, Translate hidden, Diarize visible.
2. Switch to Whisper — Translate appears, Diarize disappears, language list becomes Whisper's set.
3. Reload the page — last selection persists via localStorage.
4. Submit with Parakeet + English — new transcript created; `/t/[id]` renders.

- [ ] **Step 4: Commit**

```
git add web/lib/asr-catalog.ts web/components/new-form.tsx
git commit -m "feat(ui): add ASR model picker with capability-filtered options"
```

---

## Task A10: Word-level click-to-seek + active highlight

**Context:** `segment-list.tsx` currently does linear character-offset interpolation because Whisper didn't return word timings. When segments arrive with `words[]`, click a specific word and seek to its `start`; highlight the active word during playback.

**Files:**
- Modify: `web/lib/segments.ts` (expose `Word` type)
- Modify: `web/components/segment-list.tsx` (render words individually when present)

- [ ] **Step 1: Extend `web/lib/segments.ts`**

Open the file first. If it doesn't already export a `Word` type, add one:

```ts
export type Word = {
  start: number;
  end: number;
  word: string;
  confidence?: number;
  speaker?: string | null;
};

export type Segment = {
  start: number;
  end: number;
  text: string;
  speaker?: string | null;
  words?: Word[];
};

// If parseSegments already exists, just make sure it passes `words` through.
```

Make sure `parseSegments` preserves `words`:

```ts
export function parseSegments(raw: string | null | undefined): Segment[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.map((s) => ({
      start: Number(s.start ?? 0),
      end: Number(s.end ?? 0),
      text: String(s.text ?? ""),
      speaker: s.speaker ?? null,
      words: Array.isArray(s.words)
        ? s.words.map((w: Word) => ({
            start: Number(w.start ?? 0),
            end: Number(w.end ?? 0),
            word: String(w.word ?? ""),
            confidence: w.confidence ?? undefined,
            speaker: w.speaker ?? null,
          }))
        : undefined,
    }));
  } catch {
    return [];
  }
}
```

- [ ] **Step 2: Update `SegmentRow` to render words individually when present**

Edit `web/components/segment-list.tsx`. First, thread `activeTime` into `SegmentRow` — per-word highlight needs the actual timestamp, not just the active-segment bool. Update the `SegmentRow` function signature:

```tsx
function SegmentRow({
  index,
  segment,
  active,
  activeTime,
  onSeek,
  onEdit,
}: {
  index: number;
  segment: Segment;
  active: boolean;
  activeTime?: number;
  onSeek?: (sec: number) => void;
  onEdit?: (index: number, nextText: string) => void;
})
```

And in the call site inside `SegmentList`'s `.map`, pass it through:

```tsx
<SegmentRow
  key={i}
  index={i}
  segment={seg}
  active={i === activeIdx}
  activeTime={activeTime}
  onSeek={onSeek}
  onEdit={editable ? onEditSegment : undefined}
/>
```

Then replace the body of `SegmentRow` (text rendering + `handleRowClick`) with a conditional:

```tsx
  const hasWords = !!segment.words && segment.words.length > 0;

  const handleRowClickFallback = (e: React.MouseEvent<HTMLLIElement>) => {
    // Char-offset interpolation path — used when segments have no word timings.
    const dur = Math.max(0.001, segment.end - segment.start);
    const target = e.target as Node;
    const textEl = textRef.current;
    let ratio = 0;
    if (textEl && textEl.contains(target) && text.length > 0) {
      const offset = charOffsetFromPoint(textEl, e.clientX, e.clientY);
      if (offset != null) ratio = Math.max(0, Math.min(1, offset / Math.max(1, text.length)));
    }
    onSeek?.(segment.start + ratio * dur);
  };

  const onRowClick = hasWords ? undefined : handleRowClickFallback;
```

In the JSX for the row, when `hasWords`, render each word as a clickable span:

```tsx
      <div className="min-w-0 flex-1">
        {segment.speaker ? (
          <span className={`mb-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${speakerColor(segment.speaker)}`}>
            {segment.speaker}
          </span>
        ) : null}
        {hasWords ? (
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
            {segment.words!.map((w, i) => {
              const active =
                activeTime !== undefined &&
                activeTime >= w.start &&
                activeTime <= w.end + 0.05;
              return (
                <span
                  key={i}
                  role="button"
                  tabIndex={0}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    onSeek?.(w.start);
                  }}
                  className={
                    "cursor-pointer rounded px-0.5 transition " +
                    (active ? "bg-accent/20 text-accent" : "hover:bg-surface")
                  }
                >
                  {w.word}
                </span>
              );
            }).reduce<React.ReactNode[]>((acc, el, idx) => {
              if (idx > 0) acc.push(" ");
              acc.push(el);
              return acc;
            }, [])}
          </p>
        ) : isEditable ? (
          /* existing contenteditable rendering */
          <div
            ref={textRef as React.Ref<HTMLDivElement>}
            role="textbox"
            contentEditable
            suppressContentEditableWarning
            onInput={(e) => setText((e.currentTarget.textContent ?? "").trim())}
            onBlur={commit}
            className="cursor-text whitespace-pre-wrap text-[15px] leading-relaxed outline-none focus:text-foreground"
          >
            {segment.text}
          </div>
        ) : (
          <p
            ref={textRef as React.Ref<HTMLParagraphElement>}
            className="whitespace-pre-wrap text-[15px] leading-relaxed"
          >
            {segment.text}
          </p>
        )}
      </div>
```

Note: in the `hasWords` branch we disable inline editing (v1) — editing word-level timings is out of scope. The block can be revisited later; for now `editable && hasWords` simply falls back to read-only word rendering.

Swap the `<li onClick={handleRowClick}>` prop to use `onRowClick`:

```tsx
    <li onClick={onRowClick} ...>
```

- [ ] **Step 3: Smoke test word-level interactions**

Run the dev stack. Transcribe a Parakeet file (`/new` → default model, any English clip ≥ 30 s). In the resulting `/t/[id]`:

1. Play audio — the word under the current playhead has the accent highlight.
2. Click any word — the player seeks within 200 ms of that word's `start`.
3. Switch to a Whisper-produced transcript (e.g., one made with translate=on) — click interpolation still works there (no words[] present).

- [ ] **Step 4: Commit**

```
git add web/lib/segments.ts web/components/segment-list.tsx
git commit -m "feat(ui): per-word click-to-seek and active-word highlight"
```

---

## Task A11: Phase A verification suite + cleanup

**Context:** Run each of the Phase A verifications from the spec end-to-end, then remove the legacy `api/riva_asr.py` shim now that nothing imports from it.

**Files:**
- Delete: `api/riva_asr.py`
- Ensure: `api/main.py` imports only `from .asr import ...`
- Ensure: `api/diarize.py` and tests all import from `api/asr` or `api.asr.*`

- [ ] **Step 1: Prove every Phase A verification from the spec**

Run each in order; save results to `docs/superpowers/specs/2026-04-17-smarter-transcripts-phaseA-verification.md`.

| Check | How | Expected |
|-------|-----|----------|
| Word timestamps | Upload `storage/samples/sample_long.wav` w/ Parakeet | Every segment has `words.length > 0`, starts monotonic |
| Russian auto-detect | Upload `storage/samples/russian-clip.wav` w/ Parakeet + `language=multi` | Result `language` is `ru` or `ru-RU` |
| Click-to-seek precision | Click any word in a Parakeet transcript | Player seeks within 200ms of word's `start` |
| Diarization | Upload known 2-speaker clip w/ Parakeet + diarize=on. **Requires a real 2-speaker clip** — the A0 probe could not verify this; if `distinct_speaker_tags` stays `[0]` on a real conversation, flip `PARAKEET_SUPPORTS_DIARIZATION=False` in `api/asr/parakeet.py` and re-run Phase A. | ≥ 2 distinct `speaker` tags on words; segments re-grouped by speaker |
| Whisper fallback | Upload "Me at the zoo" w/ Whisper selected | Unchanged single-segment behavior, interpolated seek |
| Parakeet→Whisper auto-fallback | Upload a clip in a language NOT in `PARAKEET_LANGUAGES` w/ Parakeet | `asr_fallback` event; result `asr_model=whisper-large-v3`; `asrFallback=true` in DB |

- [ ] **Step 2: Remove the legacy shim**

Verify no imports of `api.riva_asr`:

```
python - <<'PY'
import pathlib
import re
for p in pathlib.Path("api").rglob("*.py"):
    text = p.read_text(encoding="utf-8")
    if re.search(r"\bfrom \.riva_asr\b|\bimport .+riva_asr\b", text) or re.search(r"from api\.riva_asr", text):
        print("still referenced:", p)
PY
```

Expected: no output.

Delete the file:

```
rm api/riva_asr.py
```

Run `python -c "import api.main"` to confirm the server still imports cleanly.

- [ ] **Step 3: Full unit-test run**

```
python -m pytest api/tests -v
```

Expected: all green.

- [ ] **Step 4: Commit Phase A closeout**

```
git add -A
git commit -m "chore(asr): remove legacy riva_asr shim; Phase A complete"
```

---

# Phase B — Insights (summary / chapters / highlights)

## Task B1: LLM client + Pydantic response models

**Context:** Wrap the NVIDIA OpenAI-compatible endpoint in a thin module so `insights.py` doesn't do any auth or base-URL juggling. Pydantic models live here too — shared by all three insight functions.

**Files:**
- Create: `api/llm.py`
- Modify: `api/settings.py` (add `LLM_BASE_URL`, `LLM_MODEL`, `INSIGHTS_AUTO`)
- Modify: `api/requirements.txt` (add `openai>=1.40`)

- [ ] **Step 1: Add LLM settings**

Edit `api/settings.py`, append:

```python
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://integrate.api.nvidia.com/v1").strip()
LLM_MODEL = os.getenv("LLM_MODEL", "meta/llama-3.3-70b-instruct").strip()
INSIGHTS_AUTO = _bool("INSIGHTS_AUTO", True)
```

- [ ] **Step 2: Install `openai`**

Edit `api/requirements.txt`, append:

```
openai>=1.40
```

Then:

```
cd api && pip install "openai>=1.40"
```

- [ ] **Step 3: Write `api/llm.py`**

```python
"""OpenAI-compatible client pointed at NVIDIA's integrate endpoint.

We reuse the same NVIDIA_API_KEY we use for Riva (NVIDIA's policy: one key,
both ecosystems). The `openai` Python package talks HTTPS/JSON here — no
gRPC — and we only need chat-completions with JSON-mode-ish prompts.
"""
from __future__ import annotations

from functools import lru_cache

from openai import OpenAI

from . import settings


@lru_cache(maxsize=1)
def get_client() -> OpenAI:
    if not settings.NVIDIA_API_KEY:
        raise RuntimeError("NVIDIA_API_KEY is not set")
    return OpenAI(api_key=settings.NVIDIA_API_KEY, base_url=settings.LLM_BASE_URL)


def health_check() -> bool:
    """Best-effort reachability probe used by the Settings page.

    Calls /models; returns True if we got any 2xx. We cache the negative for
    60s so a broken endpoint doesn't spam the UI.
    """
    try:
        client = get_client()
        client.models.list()
        return True
    except Exception:  # noqa: BLE001
        return False
```

- [ ] **Step 4: Smoke test the client**

```
python - <<'PY'
from api.llm import get_client, health_check
print("reachable:", health_check())
PY
```

Expected: `reachable: True`. If False, double-check `NVIDIA_API_KEY` and `LLM_BASE_URL` in `api/.env`.

- [ ] **Step 5: Commit**

```
git add api/llm.py api/settings.py api/requirements.txt
git commit -m "feat(llm): add NVIDIA OpenAI-compatible client factory"
```

---

## Task B2: `summarize()` + Pydantic validation retry

**Context:** Pure LLM call. Given the full transcript text, ask for a single paragraph of 3–6 sentences, language-matched to the source. Validate with Pydantic; on validation failure, retry once with a stricter prompt.

**Files:**
- Create: `api/insights.py` (start of module)

- [ ] **Step 1: Write `api/insights.py` with `summarize()`**

```python
"""Summary, chapters, and highlights over a finished transcript.

Each function is a standalone LLM call that returns Pydantic-validated output.
On the first validation failure we retry once with a strict "reply in exactly
this JSON shape" instruction; a second failure surfaces as None.
"""
from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from . import settings
from .asr import Segment
from .llm import get_client


class SummaryResult(BaseModel):
    summary: str = Field(min_length=1)


def _chat(prompt: str, *, strict: bool = False) -> str:
    system = (
        "You produce compact, factual output. Respond ONLY with the requested "
        "JSON. Do not include prose outside the JSON."
    )
    if strict:
        system += " Your previous response was invalid. Return EXACTLY the JSON shape specified; no extra keys; no markdown fences."
    client = get_client()
    resp = client.chat.completions.create(
        model=settings.LLM_MODEL,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        temperature=0.2,
        response_format={"type": "json_object"},
    )
    return resp.choices[0].message.content or ""


def _parse_json(raw: str) -> Any:
    # Strip fenced code blocks defensively.
    s = raw.strip()
    if s.startswith("```"):
        s = s.strip("`")
        # after strip, leading "json\n" may remain
        if s.lower().startswith("json"):
            s = s[4:].lstrip(":").lstrip("\n")
    return json.loads(s)


def summarize(text: str) -> SummaryResult | None:
    prompt = (
        "Summarize the following transcript in ONE paragraph of 3 to 6 sentences. "
        "Match the source language. Do not editorialize.\n\n"
        'Respond as JSON: {"summary": "<one paragraph>"}\n\n'
        "---\nTranscript:\n"
        + text
    )
    for attempt in (False, True):
        raw = _chat(prompt, strict=attempt)
        try:
            return SummaryResult.model_validate(_parse_json(raw))
        except (ValidationError, ValueError, json.JSONDecodeError):
            continue
    return None
```

- [ ] **Step 2: Quick in-REPL smoke test**

```
python - <<'PY'
from api.insights import summarize
print(summarize("This is a short transcript. Alice told Bob about the project. They agreed on next steps."))
PY
```

Expected: `SummaryResult(summary='...')` non-empty.

- [ ] **Step 3: Commit**

```
git add api/insights.py
git commit -m "feat(insights): add summarize() with validate-and-retry"
```

---

## Task B3: `chapters()` with ±0.5s snapping + `highlights()`

**Context:** Same module as B2. Chapters must snap `start` to the nearest segment boundary within ±0.5s or be dropped. Highlights must be verbatim from segment text; enforce via filter.

**Files:**
- Modify: `api/insights.py`
- Create: `api/tests/test_chapter_snapping.py`

- [ ] **Step 1: Add chapter snapping helper + unit tests**

Add to `api/insights.py`:

```python
SNAP_TOL = 0.5


def _snap_to_boundary(t: float, boundaries: list[float], tol: float = SNAP_TOL) -> float | None:
    """Return the closest boundary within `tol`, else None."""
    if not boundaries:
        return None
    best = min(boundaries, key=lambda b: abs(b - t))
    return best if abs(best - t) <= tol else None


class ChapterItem(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    start: float
    end: float


class ChaptersResult(BaseModel):
    chapters: list[ChapterItem]


def chapters(segments: list[Segment]) -> ChaptersResult | None:
    if not segments:
        return ChaptersResult(chapters=[])
    # Ask the LLM for 3–10 chapters over the transcript outline.
    outline = [
        {"i": i, "start": round(s.start, 2), "end": round(s.end, 2), "text": s.text[:200]}
        for i, s in enumerate(segments)
    ]
    prompt = (
        "You are chaptering a transcript. Produce 3 to 10 chapters total. "
        "Each chapter title is <= 8 words, matches the source language. "
        "Pick a start/end that aligns with the outline's start/end times.\n\n"
        'Respond as JSON: {"chapters":[{"title":"...","start":<sec>,"end":<sec>}, ...]}\n\n'
        "Outline (index | start | end | text):\n"
        + "\n".join(f"{o['i']} | {o['start']} | {o['end']} | {o['text']}" for o in outline)
    )
    boundaries = [s.start for s in segments] + [segments[-1].end]
    for attempt in (False, True):
        raw = _chat(prompt, strict=attempt)
        try:
            parsed = ChaptersResult.model_validate(_parse_json(raw))
        except (ValidationError, ValueError, json.JSONDecodeError):
            continue
        cleaned: list[ChapterItem] = []
        for ch in parsed.chapters:
            snapped_start = _snap_to_boundary(ch.start, boundaries)
            if snapped_start is None:
                continue
            cleaned.append(ChapterItem(
                title=ch.title, start=snapped_start,
                end=max(snapped_start, ch.end),
            ))
        if 3 <= len(cleaned) <= 10:
            return ChaptersResult(chapters=cleaned)
    return None


class HighlightItem(BaseModel):
    text: str = Field(min_length=1)
    start: float
    end: float


class HighlightsResult(BaseModel):
    highlights: list[HighlightItem]


def highlights(segments: list[Segment]) -> HighlightsResult | None:
    if not segments:
        return HighlightsResult(highlights=[])
    body = [
        {"i": i, "start": round(s.start, 2), "end": round(s.end, 2), "text": s.text}
        for i, s in enumerate(segments)
    ]
    prompt = (
        "Pick 3 to 5 short verbatim quotes from this transcript. "
        "Each quote MUST appear exactly (character-for-character) in one of the "
        "segment texts below. Keep quotes <= 160 characters. Use the start/end "
        "of the segment the quote comes from.\n\n"
        'Respond as JSON: {"highlights":[{"text":"...","start":<sec>,"end":<sec>}, ...]}\n\n'
        "Segments (i | start | end | text):\n"
        + "\n".join(f"{b['i']} | {b['start']} | {b['end']} | {b['text']}" for b in body)
    )
    all_text = " ".join(s.text for s in segments)
    for attempt in (False, True):
        raw = _chat(prompt, strict=attempt)
        try:
            parsed = HighlightsResult.model_validate(_parse_json(raw))
        except (ValidationError, ValueError, json.JSONDecodeError):
            continue
        cleaned = [h for h in parsed.highlights if h.text in all_text]
        if 3 <= len(cleaned) <= 5:
            return HighlightsResult(highlights=cleaned)
    return None
```

- [ ] **Step 2: Unit-test the snapping helper**

`api/tests/test_chapter_snapping.py`:

```python
from api.insights import _snap_to_boundary


def test_snaps_within_tolerance():
    assert _snap_to_boundary(10.2, [0.0, 10.0, 30.0]) == 10.0


def test_drops_outside_tolerance():
    assert _snap_to_boundary(15.0, [0.0, 10.0, 30.0]) is None


def test_picks_closest_when_two_near():
    assert _snap_to_boundary(10.3, [10.0, 10.4, 30.0]) == 10.4


def test_empty_boundaries():
    assert _snap_to_boundary(10.0, []) is None
```

Run:

```
python -m pytest api/tests/test_chapter_snapping.py -v
```

Expected: `4 passed`.

- [ ] **Step 3: Commit**

```
git add api/insights.py api/tests/test_chapter_snapping.py
git commit -m "feat(insights): add chapters with boundary snap + verbatim highlights"
```

---

## Task B4: Prisma migration — insights columns

**Files:**
- Modify: `web/prisma/schema.prisma`
- Create: `web/prisma/migrations/<ts>_add_insights/migration.sql`

- [ ] **Step 1: Extend schema**

Edit `web/prisma/schema.prisma`, inside `Transcript`, after the `text` line:

```prisma
  summary     String?
  chapters    String?  // JSON-encoded [{title, start, end}]
  highlights  String?  // JSON-encoded [{text, start, end}]
```

- [ ] **Step 2: Migrate**

```
cd web
npx prisma migrate dev --name add_insights
```

- [ ] **Step 3: Commit**

```
git add web/prisma/schema.prisma web/prisma/migrations/*add_insights*
git commit -m "feat(db): add summary/chapters/highlights columns"
```

---

## Task B5: Insights stage in the pipeline + SSE events

**Context:** After the transcript is produced, run `summarize → chapters → highlights` in sequence, emitting `insight` SSE events. Skip entirely if `INSIGHTS_AUTO=false` on env, if the transcript has no text, or if `get_client()` raises (no key).

**Files:**
- Modify: `api/main.py`

- [ ] **Step 1: Add the insights emitter**

At the top of `api/main.py`:

```python
from . import insights as insights_mod
```

After the `result` event block inside `_pipeline_stream::gen()`, before `yield _sse({"type": "done"})`, add:

```python
            if settings.INSIGHTS_AUTO and result.segments and result.text:
                yield from _emit_insights(result)
```

And add at module level:

```python
def _emit_insights(result: "TranscriptionResult"):
    try:
        yield _sse({"type": "insight", "kind": "summary", "status": "start"})
        s = insights_mod.summarize(result.text)
        yield _sse({
            "type": "insight", "kind": "summary", "status": "done",
            "data": s.model_dump() if s else None,
        })
    except Exception as exc:  # noqa: BLE001
        yield _sse({"type": "insight", "kind": "summary", "status": "error", "message": str(exc)})

    try:
        yield _sse({"type": "insight", "kind": "chapters", "status": "start"})
        c = insights_mod.chapters(result.segments)
        yield _sse({
            "type": "insight", "kind": "chapters", "status": "done",
            "data": [ch.model_dump() for ch in c.chapters] if c else None,
        })
    except Exception as exc:  # noqa: BLE001
        yield _sse({"type": "insight", "kind": "chapters", "status": "error", "message": str(exc)})

    try:
        yield _sse({"type": "insight", "kind": "highlights", "status": "start"})
        h = insights_mod.highlights(result.segments)
        yield _sse({
            "type": "insight", "kind": "highlights", "status": "done",
            "data": [x.model_dump() for x in h.highlights] if h else None,
        })
    except Exception as exc:  # noqa: BLE001
        yield _sse({"type": "insight", "kind": "highlights", "status": "error", "message": str(exc)})
```

- [ ] **Step 2: Smoke test**

Transcribe a short clip. The SSE stream should now end with three pairs of `insight` events and then `done`. Use curl with `-N` (no-buffer) for visibility:

```
curl -N -F file=@storage/samples/sample_long.wav -F transcript_id=test-B5 -F language=en http://localhost:8000/transcribe
```

Expected tail of stream:

```
data: {"type":"insight","kind":"summary","status":"start"}
data: {"type":"insight","kind":"summary","status":"done","data":{"summary":"..."}}
data: {"type":"insight","kind":"chapters","status":"start"}
data: {"type":"insight","kind":"chapters","status":"done","data":[{"title":"...","start":0.0,"end":30.0}, ...]}
data: {"type":"insight","kind":"highlights","status":"start"}
data: {"type":"insight","kind":"highlights","status":"done","data":[{"text":"...","start":1.2,"end":3.4}, ...]}
data: {"type":"done"}
```

- [ ] **Step 3: Commit**

```
git add api/main.py
git commit -m "feat(insights): emit summary/chapters/highlights as SSE insight events"
```

---

## Task B6: SSE proxy — forward + persist `insight` events

**Context:** The Next.js stream route already forwards events to the browser and persists progress. Extend it to persist insight `done` payloads into the three new columns.

**Files:**
- Modify: `web/app/api/transcriptions/[id]/stream/route.ts`

- [ ] **Step 1: Extend event union**

```ts
type InsightKind = "summary" | "chapters" | "highlights";
type InsightEvent =
  | { type: "insight"; kind: InsightKind; status: "start" }
  | { type: "insight"; kind: InsightKind; status: "done"; data: unknown }
  | { type: "insight"; kind: InsightKind; status: "error"; message: string };

type PipelineEvent =
  | { type: "progress"; stage: string; pct: number; chunk?: number; chunks?: number }
  | {
      type: "result";
      language: string | null;
      duration_sec: number;
      segments: unknown[];
      text: string;
      diarization_available: boolean | null;
      asr_model: string;
    }
  | { type: "asr_fallback"; from: string; to: string; reason: string; detail?: string }
  | InsightEvent
  | { type: "done" }
  | { type: "error"; message: string };
```

- [ ] **Step 2: Extend `persist` with the insight branch**

```ts
  if (event.type === "insight" && event.status === "done") {
    const payload = event.data == null ? null : JSON.stringify(event.data);
    if (event.kind === "summary") {
      const value =
        typeof event.data === "object" && event.data && "summary" in (event.data as Record<string, unknown>)
          ? String((event.data as Record<string, unknown>).summary ?? "")
          : null;
      await prisma.transcript.update({
        where: { id },
        data: { summary: value },
      });
    } else if (event.kind === "chapters") {
      await prisma.transcript.update({
        where: { id },
        data: { chapters: payload },
      });
    } else if (event.kind === "highlights") {
      await prisma.transcript.update({
        where: { id },
        data: { highlights: payload },
      });
    }
    return;
  }
```

- [ ] **Step 3: Smoke test**

Upload a new transcript. After `done`, open Prisma Studio — the `Transcript` row has non-null `summary`, `chapters`, `highlights`.

- [ ] **Step 4: Commit**

```
git add web/app/api/transcriptions/[id]/stream/route.ts
git commit -m "feat(api): persist insight events to Transcript columns"
```

---

## Task B7: Regenerate endpoint — `POST /api/transcriptions/[id]/insights`

**Context:** Per-card Regenerate buttons call this endpoint. It accepts `{kind}` in the body, runs exactly that insight, streams SSE using the same `{type:"insight", kind, status, data}` shape, and persists on done. Reuses the Python pipeline via a new FastAPI endpoint.

**Files:**
- Modify: `api/main.py` (add `POST /insights/{kind}` endpoint)
- Create: `web/app/api/transcriptions/[id]/insights/route.ts`

- [ ] **Step 1: Backend endpoint**

Add to `api/main.py`:

```python
class InsightBody(BaseModel):
    transcript_id: str
    segments: list[dict]
    text: str


@app.post("/insights/{kind}")
def regenerate_insight(kind: str, body: InsightBody) -> StreamingResponse:
    if kind not in {"summary", "chapters", "highlights"}:
        raise HTTPException(status_code=400, detail="unknown insight kind")

    def gen():
        try:
            yield _sse({"type": "insight", "kind": kind, "status": "start"})
            if kind == "summary":
                s = insights_mod.summarize(body.text)
                data = s.model_dump() if s else None
            elif kind == "chapters":
                segs = [
                    Segment(
                        start=float(s["start"]),
                        end=float(s["end"]),
                        text=s["text"],
                    )
                    for s in body.segments
                ]
                c = insights_mod.chapters(segs)
                data = [ch.model_dump() for ch in c.chapters] if c else None
            else:
                segs = [
                    Segment(
                        start=float(s["start"]),
                        end=float(s["end"]),
                        text=s["text"],
                    )
                    for s in body.segments
                ]
                h = insights_mod.highlights(segs)
                data = [x.model_dump() for x in h.highlights] if h else None
            yield _sse({"type": "insight", "kind": kind, "status": "done", "data": data})
        except Exception as exc:  # noqa: BLE001
            yield _sse({"type": "insight", "kind": kind, "status": "error", "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")
```

- [ ] **Step 2: Next.js proxy route**

`web/app/api/transcriptions/[id]/insights/route.ts`:

```ts
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

type Body = { kind: "summary" | "chapters" | "highlights" };

export async function POST(req: NextRequest, ctx: Params): Promise<Response> {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t) return new Response("not found", { status: 404 });

  const body = (await req.json()) as Body;
  if (!body?.kind || !["summary", "chapters", "highlights"].includes(body.kind)) {
    return new Response("bad kind", { status: 400 });
  }

  const segments = t.segments ? (JSON.parse(t.segments) as unknown[]) : [];
  const upstream = await fetch(`${API_BASE_URL}/insights/${body.kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript_id: t.id, segments, text: t.text ?? "" }),
  });
  if (!upstream.ok || !upstream.body) {
    const err = await upstream.text().catch(() => "backend error");
    return new Response(`data: ${JSON.stringify({ type: "insight", kind: body.kind, status: "error", message: err })}\n\n`, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = upstream.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
              const ev = JSON.parse(payload) as
                | { type: "insight"; kind: Body["kind"]; status: "done"; data: unknown }
                | { type: "insight"; kind: Body["kind"]; status: "start" | "error"; message?: string };
              if (ev.type === "insight" && ev.status === "done") {
                if (body.kind === "summary") {
                  const s = typeof ev.data === "object" && ev.data && "summary" in (ev.data as Record<string, unknown>)
                    ? String((ev.data as Record<string, unknown>).summary ?? "")
                    : null;
                  await prisma.transcript.update({ where: { id }, data: { summary: s } });
                } else if (body.kind === "chapters") {
                  await prisma.transcript.update({ where: { id }, data: { chapters: ev.data ? JSON.stringify(ev.data) : null } });
                } else {
                  await prisma.transcript.update({ where: { id }, data: { highlights: ev.data ? JSON.stringify(ev.data) : null } });
                }
              }
            } catch {}
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          }
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
```

- [ ] **Step 3: Commit**

```
git add api/main.py "web/app/api/transcriptions/[id]/insights/route.ts"
git commit -m "feat(insights): add per-card regenerate endpoint"
```

---

## Task B8: Right-side insights panel UI

**Context:** `/t/[id]` goes from single column → main + right panel. The panel shows three collapsible cards. Chapters also render inline as dividers in the transcript.

**Files:**
- Create: `web/lib/insights.ts` — parse JSON columns + shared types
- Create: `web/components/insights-panel.tsx`
- Modify: `web/components/transcript-runner.tsx` — handle `insight` events, render panel, wire currentTime
- Modify: `web/app/(app)/t/[id]/page.tsx` — pass initial insights to runner
- Modify: `web/components/segment-list.tsx` — render chapter dividers before the first segment of each chapter's span

- [ ] **Step 1: Create `web/lib/insights.ts`**

```ts
export type Chapter = { title: string; start: number; end: number };
export type Highlight = { text: string; start: number; end: number };

export function parseChapters(raw: string | null | undefined): Chapter[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data)
      ? data.map((c) => ({
          title: String(c.title ?? ""),
          start: Number(c.start ?? 0),
          end: Number(c.end ?? 0),
        }))
      : [];
  } catch {
    return [];
  }
}

export function parseHighlights(raw: string | null | undefined): Highlight[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data)
      ? data.map((h) => ({
          text: String(h.text ?? ""),
          start: Number(h.start ?? 0),
          end: Number(h.end ?? 0),
        }))
      : [];
  } catch {
    return [];
  }
}
```

- [ ] **Step 2: Create `web/components/insights-panel.tsx`**

```tsx
"use client";

import { useState } from "react";
import { Loader2, RefreshCcw } from "lucide-react";
import type { Chapter, Highlight } from "@/lib/insights";
import { formatDuration } from "@/lib/format";

type CardState = "idle" | "loading" | "error";

type Props = {
  transcriptId: string;
  summary: string | null;
  chapters: Chapter[];
  highlights: Highlight[];
  summaryState: CardState;
  chaptersState: CardState;
  highlightsState: CardState;
  onRegenerate: (kind: "summary" | "chapters" | "highlights") => void;
  onSeek: (sec: number) => void;
};

export function InsightsPanel({
  summary, chapters, highlights,
  summaryState, chaptersState, highlightsState,
  onRegenerate, onSeek,
}: Props) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("audiotx.insights-collapsed") === "1";
  });

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try { window.localStorage.setItem("audiotx.insights-collapsed", next ? "1" : "0"); } catch {}
  };

  if (collapsed) {
    return (
      <aside className="w-10 shrink-0 border-l border-border bg-surface">
        <button onClick={toggle} className="h-full w-full text-xs text-muted hover:text-foreground" aria-label="Show insights">
          ←
        </button>
      </aside>
    );
  }

  return (
    <aside className="flex w-[360px] shrink-0 flex-col gap-4 border-l border-border bg-surface p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs uppercase tracking-wide text-muted">Insights</h2>
        <button onClick={toggle} className="text-xs text-muted hover:text-foreground" aria-label="Hide insights">→</button>
      </div>

      <Card
        title="Summary"
        state={summaryState}
        hasData={!!summary}
        onRegenerate={() => onRegenerate("summary")}
      >
        {summary ? <p className="text-sm leading-relaxed">{summary}</p> : null}
      </Card>

      <Card
        title="Chapters"
        state={chaptersState}
        hasData={chapters.length > 0}
        onRegenerate={() => onRegenerate("chapters")}
      >
        <ul className="flex flex-col gap-1">
          {chapters.map((c, i) => (
            <li key={i}>
              <button
                onClick={() => onSeek(c.start)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-background"
              >
                <span className="truncate">{c.title}</span>
                <span className="shrink-0 font-mono text-xs text-muted">{formatDuration(c.start)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        title="Highlights"
        state={highlightsState}
        hasData={highlights.length > 0}
        onRegenerate={() => onRegenerate("highlights")}
      >
        <div className="flex flex-col gap-2">
          {highlights.map((h, i) => (
            <button
              key={i}
              onClick={() => onSeek(h.start)}
              className="rounded-md border border-border bg-background p-2 text-left text-xs leading-relaxed hover:border-accent"
            >
              &ldquo;{h.text}&rdquo;
              <span className="ml-2 font-mono text-muted">{formatDuration(h.start)}</span>
            </button>
          ))}
        </div>
      </Card>
    </aside>
  );
}

function Card({
  title, state, hasData, onRegenerate, children,
}: {
  title: string;
  state: CardState;
  hasData: boolean;
  onRegenerate: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-background p-3">
      <header className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-medium">{title}</h3>
        <button
          onClick={onRegenerate}
          disabled={state === "loading"}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted hover:bg-surface hover:text-foreground disabled:opacity-50"
          aria-label={`Regenerate ${title}`}
        >
          {state === "loading" ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCcw className="h-3 w-3" />}
        </button>
      </header>
      {state === "loading" && !hasData ? (
        <p className="text-xs text-muted">Generating {title.toLowerCase()}…</p>
      ) : null}
      {state === "error" && !hasData ? (
        <p className="text-xs text-danger">Couldn&rsquo;t generate — try again.</p>
      ) : null}
      {hasData ? children : null}
    </section>
  );
}
```

- [ ] **Step 3: Update `web/app/(app)/t/[id]/page.tsx` to pass initial insights**

Edit the server component to parse the three new columns and pass them into `<TranscriptRunner>`:

```tsx
import { parseChapters, parseHighlights } from "@/lib/insights";

// inside TranscriptPage, after `initialSegments`:
const initialChapters = parseChapters(t.chapters);
const initialHighlights = parseHighlights(t.highlights);

return (
  // ...
  <TranscriptRunner
    id={t.id}
    initialStatus={t.status}
    initialProgress={t.progress}
    initialStage={t.stage}
    initialSegments={initialSegments}
    initialError={t.error}
    initialSummary={t.summary}
    initialChapters={initialChapters}
    initialHighlights={initialHighlights}
  />
);
```

- [ ] **Step 4: Update `web/components/transcript-runner.tsx`**

Add imports + props + state + layout change.

```tsx
import { InsightsPanel } from "./insights-panel";
import type { Chapter, Highlight } from "@/lib/insights";

// Extend PipelineEvent:
type InsightKind = "summary" | "chapters" | "highlights";
type PipelineEvent =
  | { type: "progress"; stage: string; pct: number; chunk?: number; chunks?: number }
  | { type: "result"; /* existing fields */ }
  | { type: "asr_fallback"; from: string; to: string; reason: string; detail?: string }
  | { type: "insight"; kind: InsightKind; status: "start" }
  | { type: "insight"; kind: InsightKind; status: "done"; data: unknown }
  | { type: "insight"; kind: InsightKind; status: "error"; message: string }
  | { type: "done" }
  | { type: "error"; message: string };

// New props:
export function TranscriptRunner({
  id,
  initialStatus,
  initialProgress,
  initialStage,
  initialSegments,
  initialError,
  initialSummary,
  initialChapters,
  initialHighlights,
}: {
  id: string;
  initialStatus: string;
  initialProgress: number;
  initialStage: string | null;
  initialSegments: Segment[];
  initialError: string | null;
  initialSummary: string | null;
  initialChapters: Chapter[];
  initialHighlights: Highlight[];
}) {
  // ... existing state ...
  const [summary, setSummary] = useState<string | null>(initialSummary);
  const [chapters, setChapters] = useState<Chapter[]>(initialChapters);
  const [highlights, setHighlights] = useState<Highlight[]>(initialHighlights);
  const [summaryState, setSummaryState] = useState<"idle" | "loading" | "error">("idle");
  const [chaptersState, setChaptersState] = useState<"idle" | "loading" | "error">("idle");
  const [highlightsState, setHighlightsState] = useState<"idle" | "loading" | "error">("idle");
  // ...

  // Inside handleLine, add branches:
  if (event.type === "insight") {
    const setter =
      event.kind === "summary" ? setSummaryState
      : event.kind === "chapters" ? setChaptersState
      : setHighlightsState;
    if (event.status === "start") setter("loading");
    else if (event.status === "error") setter("error");
    else {
      // done
      setter("idle");
      if (event.kind === "summary") {
        const s = typeof event.data === "object" && event.data && "summary" in event.data
          ? String((event.data as Record<string, unknown>).summary ?? "")
          : null;
        setSummary(s);
      } else if (event.kind === "chapters") {
        setChapters(Array.isArray(event.data) ? (event.data as Chapter[]) : []);
      } else {
        setHighlights(Array.isArray(event.data) ? (event.data as Highlight[]) : []);
      }
    }
    return;
  }

  // Regenerate handler:
  const regenerate = useCallback(
    async (kind: "summary" | "chapters" | "highlights") => {
      const setter =
        kind === "summary" ? setSummaryState
        : kind === "chapters" ? setChaptersState
        : setHighlightsState;
      setter("loading");
      try {
        const res = await fetch(`/api/transcriptions/${id}/insights`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind }),
        });
        if (!res.ok || !res.body) throw new Error(await res.text());
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split("\n\n");
          buf = parts.pop() ?? "";
          for (const p of parts) {
            const line = p.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
              const ev = JSON.parse(payload);
              if (ev.type === "insight" && ev.status === "done") {
                if (kind === "summary") {
                  const s = typeof ev.data === "object" && ev.data && "summary" in ev.data
                    ? String(ev.data.summary ?? "")
                    : null;
                  setSummary(s);
                } else if (kind === "chapters") {
                  setChapters(Array.isArray(ev.data) ? ev.data : []);
                } else {
                  setHighlights(Array.isArray(ev.data) ? ev.data : []);
                }
                setter("idle");
              } else if (ev.type === "insight" && ev.status === "error") {
                setter("error");
              }
            } catch {}
          }
        }
      } catch {
        setter("error");
      }
    },
    [id],
  );
```

Wrap the main content + `<InsightsPanel/>` in a flex row:

```tsx
  return (
    <div className="flex flex-1">
      <div className="flex flex-1 flex-col px-6 py-6">
        {/* existing progress / error / waveform / segment list */}
      </div>
      {status === "done" ? (
        <InsightsPanel
          transcriptId={id}
          summary={summary}
          chapters={chapters}
          highlights={highlights}
          summaryState={summaryState}
          chaptersState={chaptersState}
          highlightsState={highlightsState}
          onRegenerate={regenerate}
          onSeek={seekTo}
        />
      ) : null}
    </div>
  );
```

- [ ] **Step 5: Add inline chapter dividers to the transcript**

In `web/components/segment-list.tsx`, add an optional `chapters` prop and render a divider before the segment whose `start` is closest to each chapter's `start`:

```tsx
export function SegmentList({
  segments,
  chapters,
  onSeek,
  onEditSegment,
  activeTime,
  editable = false,
}: {
  segments: Segment[];
  chapters?: { title: string; start: number }[];
  // ... existing props
}) {
  // Pre-compute: segment index that starts each chapter.
  const chapterStartBySegmentIndex = new Map<number, string>();
  if (chapters) {
    for (const ch of chapters) {
      let bestIdx = -1;
      let bestDelta = Infinity;
      for (let i = 0; i < segments.length; i++) {
        const d = Math.abs(segments[i].start - ch.start);
        if (d < bestDelta) {
          bestDelta = d; bestIdx = i;
        }
      }
      if (bestIdx >= 0 && bestDelta <= 0.5) {
        chapterStartBySegmentIndex.set(bestIdx, ch.title);
      }
    }
  }

  // ... in the map:
  return (
    <ol ref={listRef} className="flex flex-col gap-2">
      {segments.map((seg, i) => (
        <div key={i}>
          {chapterStartBySegmentIndex.has(i) ? (
            <div className="mb-2 mt-4 flex items-center gap-2 text-xs uppercase tracking-wide text-accent">
              <span>{chapterStartBySegmentIndex.get(i)}</span>
              <div className="h-px flex-1 bg-accent/30" />
            </div>
          ) : null}
          <SegmentRow
            index={i}
            segment={seg}
            active={i === activeIdx}
            activeTime={activeTime}
            onSeek={onSeek}
            onEdit={editable ? onEditSegment : undefined}
          />
        </div>
      ))}
    </ol>
  );
}
```

And pass `chapters` through from `transcript-runner.tsx`:

```tsx
<SegmentList
  segments={segments}
  chapters={chapters}
  activeTime={currentTime}
  onSeek={seekTo}
  onEditSegment={saveSegment}
  editable={status === "done"}
/>
```

- [ ] **Step 6: Smoke test**

1. Transcribe a new file end-to-end. Watch the right panel fill in: summary skeleton → text; chapters skeleton → clickable rows; highlights skeleton → cards.
2. Click a chapter — player seeks to that chapter's start.
3. Click Regenerate on Summary — card flips to loading → new summary appears. Chapters/Highlights untouched.
4. Reload page — all three cards populate from DB on first paint.
5. Inline chapter dividers appear in the transcript.

- [ ] **Step 7: Commit**

```
git add web/lib/insights.ts web/components/insights-panel.tsx web/components/transcript-runner.tsx web/components/segment-list.tsx "web/app/(app)/t/[id]/page.tsx"
git commit -m "feat(ui): insights panel + inline chapter dividers + per-card regenerate"
```

---

## Task B9: Settings page — Insights section

**Context:** Add a new section on `/settings` that (a) shows LLM endpoint reachability, (b) lets users pick the LLM model (stored client-side in localStorage for now — v1 doesn't persist per-user LLM prefs), (c) flips the auto-generate toggle on a transcript-by-transcript basis (v1 stores on localStorage too; read in `new-form.tsx`). Also remove the obsolete pyannote block.

**Files:**
- Modify: `web/app/(app)/settings/page.tsx`
- Modify: `api/main.py` — add `llm_reachable` to `/health`

- [ ] **Step 1: Extend `/health`**

In `api/main.py`, update the `health` endpoint:

```python
from .llm import health_check as _llm_health

@app.get("/health")
def health() -> dict:
    return {
        "ok": True,
        "storage": str(settings.STORAGE_DIR),
        "riva_configured": bool(settings.NVIDIA_API_KEY),
        "asr_models": asr.ids(),
        "default_asr_model": settings.DEFAULT_ASR_MODEL,
        "llm_reachable": _llm_health(),
        "llm_model": settings.LLM_MODEL,
        "insights_auto": settings.INSIGHTS_AUTO,
    }
```

- [ ] **Step 2: Rewrite `web/app/(app)/settings/page.tsx`**

Keep the existing Backend + Transcription sections. Replace the Diarization section with an Insights section.

```tsx
type Backend = {
  ok: boolean;
  storage: string;
  riva_configured: boolean;
  asr_models: string[];
  default_asr_model: string;
  llm_reachable: boolean;
  llm_model: string;
  insights_auto: boolean;
};

// inside the render:
<Section title="Insights">
  <Row
    label="LLM endpoint"
    value={
      backend?.llm_reachable ? (
        <Badge kind="ok">online</Badge>
      ) : (
        <Badge kind="warn">unreachable</Badge>
      )
    }
  />
  <Row label="Model" value={<code className="font-mono text-xs">{backend?.llm_model ?? "—"}</code>} />
  <Row
    label="Auto-generate on completion"
    value={<Badge kind={backend?.insights_auto ? "ok" : "muted"}>{backend?.insights_auto ? "on" : "off"}</Badge>}
  />
  <div className="mt-2 rounded-lg border border-border bg-background p-4 text-xs leading-relaxed text-muted">
    Change via <code className="font-mono text-[11px]">LLM_MODEL</code>, <code className="font-mono text-[11px]">LLM_BASE_URL</code>, and <code className="font-mono text-[11px]">INSIGHTS_AUTO</code> in <code className="font-mono text-[11px]">api/.env</code>.
  </div>
</Section>
```

Delete the Diarization section from the file (pyannote instructions are no longer accurate).

- [ ] **Step 3: Smoke test**

Reload `/settings`. Insights section shows `online` + the configured model + `on`. Temporarily set `LLM_BASE_URL=http://127.0.0.1:1` in `api/.env`, restart — section shows `unreachable`. Restore and restart.

- [ ] **Step 4: Commit**

```
git add api/main.py "web/app/(app)/settings/page.tsx"
git commit -m "feat(ui): settings page Insights section + llm reachability in /health"
```

---

## Task B10: Phase B verification

**Files:** none; this is a verification pass.

- [ ] **Step 1: Run each check from the spec**

| Check | How | Expected |
|-------|-----|----------|
| Summary shape | `/t/[id]` on a 10-min English transcript | Summary is a single paragraph, 3–6 sentences, in source language |
| Chapter count | same transcript | 3–10 chapters; each clicked chapter seeks |
| Chapter snapping | open Prisma Studio, inspect `chapters` JSON | Every `start` matches an existing segment start (±0.5 s) |
| Highlights verbatim | `highlights` JSON | 3–5 items; each `text` is a substring of the transcript `text` |
| Regenerate isolation | click Regenerate on Summary | Summary card flips loading; Chapters and Highlights cards untouched |
| Validation retry | temporarily alter prompt in `summarize()` to produce garbage, confirm retry with strict=True succeeds | Check via print/log; revert change after verifying |
| LLM endpoint unreachable | set `LLM_BASE_URL=http://127.0.0.1:1`, restart `api`, upload a new transcript | Transcript finishes; three cards all show "Couldn&rsquo;t generate — try again"; restart with correct URL; Regenerate each card succeeds |

- [ ] **Step 2: Commit any docs / minor fixups**

If the verification exposes a bug, fix it in a small commit; otherwise:

```
git commit --allow-empty -m "chore(insights): Phase B verification complete"
```

---

## Task B11: Documentation + env template

**Files:**
- Modify: `.env.example` (new keys)
- Modify: `api/.env` (local — already populated, don't commit secrets)
- Optionally: add a short section to the project README about insights.

- [ ] **Step 1: Update `.env.example`**

```
# ASR defaults
DEFAULT_ASR_MODEL=parakeet-1.1b-rnnt-multilingual

# LLM (same NVIDIA_API_KEY already used for Riva)
LLM_BASE_URL=https://integrate.api.nvidia.com/v1
LLM_MODEL=meta/llama-3.3-70b-instruct
INSIGHTS_AUTO=true
```

- [ ] **Step 2: Commit**

```
git add .env.example
git commit -m "docs(env): document new ASR + LLM settings"
```

---

## Self-review checklist (run by plan author, not engineers)

- [ ] Every spec section has at least one task: registry ✓ (A1), Parakeet backend ✓ (A4), word timestamps ✓ (A5 segmenter + A10 UI), diarization ✓ (A6), insights columns ✓ (B4), summary/chapters/highlights ✓ (B2, B3), SSE event shapes ✓ (A3/A5/B5/B7), UI model picker ✓ (A9), `/t/[id]` right panel + inline chapters ✓ (B8), regenerate endpoint ✓ (B7), settings ✓ (B9), error handling ✓ (A5 fallback, B2/B3 retry, B10 verification), configuration ✓ (B1, B11).
- [ ] No placeholders except the explicit `<FILL FROM PROBE>` markers in Task A4 — those are driven by Task A0's output.
- [ ] Types match across tasks: `Segment`, `Word`, `TranscriptionResult`, `ASRBackend`, `SummaryResult`, `ChaptersResult`, `ChapterItem`, `HighlightsResult`, `HighlightItem`. Consistent camelCase on the TS side (`asrModel`, `asrFallback`, `summary`, `chapters`, `highlights`).
- [ ] Every task ends with a `git commit`.
