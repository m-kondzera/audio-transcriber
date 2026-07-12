"""Run ASR on a normalized WAV with automatic Parakeet->Whisper fallback.

Wraps the blocking backend calls in ``asyncio.to_thread`` so the pipeline can
interleave event emission with work. Yields progress-event dicts in real time
and ends with a single ``__result__`` sentinel dict carrying the collected
segments, words, detected language, used backend, and any fallback metadata.
"""
from __future__ import annotations

import asyncio
import math
from pathlib import Path
from typing import AsyncIterator

from . import audio, asr, settings
from .asr import Segment, Word, segments_from_words
from .asr.parakeet import UnsupportedLanguageError


async def run_transcribe(
    backend: "asr.ASRBackend",
    wav_path: Path,
    duration: float,
    language: str,
    translate: bool,
    diarize: bool,
) -> AsyncIterator[dict]:
    """Run ASR on the full file as an async generator yielding progress events.

    On ``UnsupportedLanguageError`` or gRPC error from Parakeet, retry once
    with Whisper and yield an ``asr_fallback`` event at the moment the
    decision is made. Terminates with a ``__result__`` sentinel dict carrying
    the final segments/words/detected-language/used-backend/fallback info.
    """
    async def _execute(bk) -> AsyncIterator[dict]:
        segs: list[Segment] = []
        wds: list[Word] = []
        detected: str | None = None

        if bk.supports_word_timestamps and not audio.should_chunk(duration):
            yield {"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1}
            part = await asyncio.to_thread(
                bk.transcribe_path,
                wav_path,
                language=language,
                translate=translate,
                diarize=diarize and bk.supports_diarization,
                offset_sec=0.0,
            )
            detected = part.language
            segs.extend(part.segments)
            for s in part.segments:
                wds.extend(s.words)
            yield {"__collected__": True, "segs": segs, "wds": wds, "detected": detected}
            return

        if bk.supports_word_timestamps and audio.should_chunk(duration):
            total = max(1, math.ceil(duration / max(1, settings.CHUNK_MAX_SECONDS)))
            for i, (chunk_bytes, offset_sec) in enumerate(
                audio.chunk_wav_to_bytes(wav_path)
            ):
                pct = int(10 + min(i, total - 1) / total * 80)
                yield {
                    "type": "progress", "stage": "transcribe",
                    "pct": pct, "chunk": i + 1, "chunks": total,
                }
                part = await asyncio.to_thread(
                    bk.transcribe_bytes,
                    chunk_bytes,
                    language=language,
                    translate=translate,
                    diarize=False,
                    offset_sec=offset_sec,
                )
                if not detected and part.language:
                    detected = part.language
                for s in part.segments:
                    wds.extend(s.words)
            segs = segments_from_words(wds)
            yield {"__collected__": True, "segs": segs, "wds": wds, "detected": detected}
            return

        if audio.should_chunk(duration):
            total = max(1, math.ceil(duration / max(1, settings.CHUNK_MAX_SECONDS)))
            for i, (chunk_bytes, offset_sec) in enumerate(
                audio.chunk_wav_to_bytes(wav_path)
            ):
                pct = int(10 + min(i, total - 1) / total * 80)
                yield {
                    "type": "progress", "stage": "transcribe",
                    "pct": pct, "chunk": i + 1, "chunks": total,
                }
                part = await asyncio.to_thread(
                    bk.transcribe_bytes,
                    chunk_bytes,
                    language=language,
                    translate=translate,
                    diarize=False,
                    offset_sec=offset_sec,
                )
                detected = detected or part.language
                segs.extend(part.segments)
                for s in part.segments:
                    wds.extend(s.words)
            yield {"__collected__": True, "segs": segs, "wds": wds, "detected": detected}
            return

        yield {"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1}
        part = await asyncio.to_thread(
            bk.transcribe_path,
            wav_path,
            language=language,
            translate=translate,
            diarize=False,
            offset_sec=0.0,
        )
        detected = part.language
        segs.extend(part.segments)
        for s in part.segments:
            wds.extend(s.words)
        yield {"__collected__": True, "segs": segs, "wds": wds, "detected": detected}

    import grpc  # imported lazily: only needed to catch gRPC errors

    fb_info: dict | None = None
    used_bk = backend
    segs: list[Segment] = []
    wds: list[Word] = []
    detected_lang: str | None = None
    try:
        async for ev in _execute(backend):
            if ev.get("__collected__"):
                segs = ev["segs"]
                wds = ev["wds"]
                detected_lang = ev["detected"]
            else:
                yield ev
    except UnsupportedLanguageError as err:
        fb_info = {"reason": "unsupported_language", "detail": str(err)}
    except grpc.RpcError as err:
        fb_info = {
            "reason": "grpc_error",
            "detail": str(err.details() if hasattr(err, "details") else err),
        }
    except Exception as err:  # noqa: BLE001
        if backend.model_id == "whisper-large-v3":
            raise
        fb_info = {"reason": "transcribe_error", "detail": str(err)}

    if fb_info is not None:
        fb_backend = asr.get("whisper-large-v3")
        fb_info = {
            "from": backend.model_id,
            "to": fb_backend.model_id,
            "reason": fb_info["reason"],
            "detail": fb_info["detail"][:200],
        }
        yield {"type": "asr_fallback", **fb_info}
        used_bk = fb_backend
        async for ev in _execute(fb_backend):
            if ev.get("__collected__"):
                segs = ev["segs"]
                wds = ev["wds"]
                detected_lang = ev["detected"]
            else:
                yield ev

    yield {
        "__result__": True,
        "segments": segs,
        "words": wds,
        "detected": detected_lang,
        "used_backend": used_bk,
        "fallback": fb_info,
    }
