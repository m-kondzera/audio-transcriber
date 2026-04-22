"""Drive one transcription job end-to-end as an async event stream.

``run_job(job)`` downloads (or pulls from R2) the source, normalizes to WAV,
transcribes with Parakeet->Whisper fallback, applies diarization post-
processing, uploads the normalized WAV, emits the result, and generates
insights. It yields raw event dicts; SSE framing belongs to the caller.
Blocking work (yt-dlp, ffmpeg, R2, LLM) runs inside ``asyncio.to_thread``.
"""
from __future__ import annotations

import asyncio
import tempfile
import time
import traceback
from pathlib import Path
from typing import AsyncIterator

from . import audio, asr, settings, storage, youtube
from . import insights as insights_mod
from .asr import TranscriptionResult
from .pipeline_transcribe import run_transcribe


async def run_job(job: dict) -> AsyncIterator[dict]:
    """Drive download -> normalize -> transcribe -> diarize -> upload -> insights
    for one transcript. Yields raw event dicts (no SSE framing).

    ``job`` shape:
        id: str
        language: str
        translate: bool
        diarize: bool
        requested_asr_model: str
        source_type: "youtube" | "upload"
        source_url: str | None        (youtube url when source_type == "youtube")
        source_path: str | None       (R2 key when source_type == "upload")
    """
    transcript_id = job["id"]
    language = job["language"]
    translate = job["translate"]
    do_diarize = job["diarize"]
    asr_model = job["requested_asr_model"]
    source_type = job["source_type"]
    source_url = job["source_url"]
    source_path = job["source_path"]

    tmp = tempfile.TemporaryDirectory(prefix=f"audiotx_{transcript_id}_")
    try:
        backend = asr.get(asr_model)
        tmp_dir = Path(tmp.name)

        # 1) Acquire source.
        if source_type == "youtube":
            yield {"type": "progress", "stage": "download", "pct": 0}
            last_pct = {"v": 0.0}

            def on_progress(pct: float) -> None:
                last_pct["v"] = pct

            local_source, title, duration_hint = await asyncio.to_thread(
                youtube.download,
                source_url,
                transcript_id,
                tmp_dir,
                on_progress=on_progress,
            )
            yield {
                "type": "progress",
                "stage": "download",
                "pct": int(last_pct["v"]) or 100,
                "title": title,
                "duration_hint": duration_hint,
            }
        else:
            yield {"type": "progress", "stage": "normalize", "pct": 0}
            ext = storage.source_ext_from_key(source_path)
            local_source = tmp_dir / f"source{ext}"
            await asyncio.to_thread(storage.download_to, source_path, local_source)

        # 2) Normalize to WAV on local disk.
        wav_path = tmp_dir / f"{transcript_id}.wav"
        await asyncio.to_thread(audio.normalize_to_wav, local_source, wav_path)
        yield {"type": "progress", "stage": "normalize", "pct": 100}

        duration = await asyncio.to_thread(audio.probe_duration, wav_path)
        effective_diarize = do_diarize and backend.supports_diarization

        # 3) Transcribe with automatic Parakeet->Whisper fallback.
        segs: list = []
        wds: list = []
        detected_lang: str | None = None
        used_backend = backend
        fallback: dict | None = None
        async for ev in run_transcribe(
            backend, wav_path, duration, language, translate, effective_diarize,
        ):
            if ev.get("__result__"):
                segs = ev["segments"]
                wds = ev["words"]
                detected_lang = ev["detected"]
                used_backend = ev["used_backend"]
                fallback = ev["fallback"]
                continue
            yield ev

        if fallback:
            effective_diarize = do_diarize and used_backend.supports_diarization

        # 4) Diarization post-processing if speaker tags are present.
        segments = list(segs)
        diarize_applied = bool(
            effective_diarize and wds and any(w.speaker for w in wds)
        )
        if diarize_applied:
            yield {"type": "progress", "stage": "diarize", "pct": 0}
            segments = asr.regroup_by_speaker(wds)
            yield {"type": "progress", "stage": "diarize", "pct": 100}

        # 5) Upload normalized WAV to R2 so the web app can stream it back for
        #    playback. Retry transient errors; if it still fails, emit a
        #    warning so the frontend can surface the lost-playback state
        #    without the user having to click play first.
        upload_err = await asyncio.to_thread(_upload_with_retries, wav_path, transcript_id)
        if upload_err is not None:
            traceback.print_exception(upload_err)
            print(f"[pipeline] WAV upload failed for {transcript_id}: {upload_err}")
            yield {
                "type": "warning",
                "kind": "audio_upload_failed",
                "message": str(upload_err),
            }

        # 6) Emit result + insights.
        text = " ".join(s.text for s in segments if s.text).strip()
        result = TranscriptionResult(
            language=detected_lang,
            duration_sec=duration,
            segments=segments,
            text=text,
        )
        yield {
            "type": "result",
            **result.to_dict(),
            "diarization_available": diarize_applied if do_diarize else None,
            "asr_model": used_backend.model_id,
        }
        if settings.INSIGHTS_AUTO and result.segments and result.text:
            async for ev in _emit_insights(result):
                yield ev
    finally:
        tmp.cleanup()


def _upload_with_retries(wav_path: Path, transcript_id: str) -> Exception | None:
    """Upload the normalized WAV to R2 with bounded retries.

    R2 uploads occasionally fail transiently (network blips, credential
    refresh races). A handful of retries with backoff converts routine
    flakiness into a success; only persistent failures fall through.

    Returns ``None`` on success, or the last exception on failure.
    """
    last: Exception | None = None
    for attempt in range(3):
        try:
            storage.upload_file(
                wav_path, storage.audio_key(transcript_id), content_type="audio/wav"
            )
            return None
        except Exception as exc:  # noqa: BLE001
            last = exc
            if attempt < 2:
                time.sleep(0.5 * (2**attempt))
    return last


async def _emit_insights(result: TranscriptionResult) -> AsyncIterator[dict]:
    """Run the three insight LLM calls sequentially, yielding start/done/error
    events per kind. Each call is wrapped in ``asyncio.to_thread`` so the
    event loop stays free while the LLM is roundtripping.
    """
    try:
        yield {"type": "insight", "kind": "big_summary", "status": "start"}
        bs = await asyncio.to_thread(insights_mod.big_summary, result.segments)
        if bs is None:
            # Fallback: tldr-only from the older summarize().
            fb = await asyncio.to_thread(insights_mod.summarize, result.text)
            data = None
            if fb is not None:
                data = {
                    "tldr": fb.summary,
                    "key_points": [],
                    "actions": [],
                    "questions": [],
                }
            yield {"type": "insight", "kind": "big_summary", "status": "done", "data": data}
        else:
            yield {"type": "insight", "kind": "big_summary", "status": "done",
                   "data": bs.model_dump()}
    except Exception as exc:  # noqa: BLE001
        yield {"type": "insight", "kind": "big_summary",
               "status": "error", "message": str(exc)}

    try:
        yield {"type": "insight", "kind": "chapters", "status": "start"}
        c = await asyncio.to_thread(insights_mod.chapters, result.segments)
        yield {
            "type": "insight", "kind": "chapters", "status": "done",
            "data": [ch.model_dump() for ch in c.chapters] if c else None,
        }
    except Exception as exc:  # noqa: BLE001
        yield {"type": "insight", "kind": "chapters",
               "status": "error", "message": str(exc)}

    try:
        yield {"type": "insight", "kind": "highlights", "status": "start"}
        h = await asyncio.to_thread(insights_mod.highlights, result.segments)
        yield {
            "type": "insight", "kind": "highlights", "status": "done",
            "data": [x.model_dump() for x in h.highlights] if h else None,
        }
    except Exception as exc:  # noqa: BLE001
        yield {"type": "insight", "kind": "highlights",
               "status": "error", "message": str(exc)}
