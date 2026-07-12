"""FastAPI server: background transcription worker + SSE subscriber.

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

import asyncio
import json
import logging
import os
import secrets
import tempfile
import time
import traceback
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

from . import audio, asr, settings, storage, youtube
from . import db as db_mod
from . import events as events_mod
from . import insights as insights_mod
from . import pipeline as pipeline_mod
from . import sweeper as sweeper_mod
from . import translate as translate_mod
from . import translators as translators_mod
from . import work_queue as queue_mod
from .asr import Segment
from .llm import health_check as _llm_health
from .pipeline import _upload_with_retries

log = logging.getLogger(__name__)

# Sweeper resets processing rows idle >300s; heartbeat every 60s keeps a
# live job's updatedAt fresh through silent stages (multi-minute LLM calls).
HEARTBEAT_INTERVAL_SEC = float(os.getenv("WORKER_HEARTBEAT_SEC", "60"))

# Idle SSE streams emit a comment line at this cadence so proxies and clients
# don't time the connection out during silent pipeline stages.
KEEPALIVE_INTERVAL_SEC = float(os.getenv("SSE_KEEPALIVE_SEC", "15"))


def _sse(event: dict) -> bytes:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n".encode("utf-8")


async def _heartbeat(id: str) -> None:
    """Refresh updatedAt while a job runs so a silent pipeline stage longer
    than the sweeper's stale window isn't reset to pending mid-run (C-1)."""
    while True:
        await asyncio.sleep(HEARTBEAT_INTERVAL_SEC)
        try:
            await asyncio.to_thread(db_mod.touch, id)
        except Exception:  # noqa: BLE001 — a transient DB blip must not kill the heartbeat
            log.warning("heartbeat write failed id=%s", id, exc_info=True)


async def _job_handler(id: str) -> None:
    """Worker handler: claim the row, drive ``pipeline.run_job``, publish
    events to the event bus, and persist DB state transitions.

    Called by ``WorkerPool`` workers. Exceptions are caught here (not
    re-raised) so we can mark the row ``failed`` and publish an ``error``
    event before returning cleanly — the pool logs, we own the status.
    """
    claimed = await asyncio.to_thread(db_mod.claim_pending, id)
    if not claimed:
        return
    heartbeat = asyncio.create_task(_heartbeat(id))
    try:
        job = await asyncio.to_thread(db_mod.fetch_job, id)
        if job is None:
            log.warning("job vanished after claim: id=%s", id)
            return

        # Throttle stage/progress persistence: write when stage changes, or
        # progress advances by >=5pct, or >=2s since last persist. The event
        # bus still gets every tick — this only gates DB writes.
        last_pct = {"v": -1}
        last_t = {"v": 0.0}
        last_stage = {"v": ""}

        async for ev in pipeline_mod.run_job(job):
            await events_mod.bus.publish(id, ev)
            et = ev.get("type")
            if et == "progress":
                stage = ev.get("stage", "")
                pct = int(ev.get("pct", 0))
                now = time.monotonic()
                if (
                    stage != last_stage["v"]
                    or pct - last_pct["v"] >= 5
                    or now - last_t["v"] >= 2.0
                ):
                    await asyncio.to_thread(
                        db_mod.mark_stage, id, stage=stage, progress=pct,
                    )
                    last_pct["v"] = pct
                    last_t["v"] = now
                    last_stage["v"] = stage
            elif et == "asr_fallback":
                await asyncio.to_thread(
                    db_mod.mark_asr_fallback, id, to_model=ev.get("to"),
                )
            elif et == "result":
                await asyncio.to_thread(
                    db_mod.write_result,
                    id,
                    language=ev.get("language"),
                    duration_sec=ev.get("duration_sec"),
                    segments=ev.get("segments") or [],
                    text=ev.get("text") or "",
                    # C-6: only stamp audioPath when the WAV actually persisted.
                    audio_path=storage.audio_key(id) if ev.get("audio_ok") else "",
                    asr_model=ev.get("asr_model") or job["requested_asr_model"],
                )
            elif et == "insight" and ev.get("status") == "done":
                await asyncio.to_thread(
                    db_mod.write_insight,
                    id,
                    kind=ev["kind"],
                    data=ev.get("data"),
                )

        await asyncio.to_thread(db_mod.mark_done, id)
        await events_mod.bus.publish(id, {"type": "done"})
    except Exception as exc:  # noqa: BLE001
        log.exception("job failed id=%s", id)
        msg = str(exc)
        await asyncio.to_thread(db_mod.mark_failed, id, msg)
        await events_mod.bus.publish(id, {"type": "error", "message": msg})
    finally:
        heartbeat.cancel()
        events_mod.bus.close_channel(id)


_worker_pool: queue_mod.WorkerPool | None = None
_sweeper: sweeper_mod.Sweeper | None = None


class _DBShim:
    """Adapter so the sweeper only sees the two methods it needs."""

    def reset_stuck(self, older_than_sec: int = 300) -> list[str]:
        return db_mod.reset_stuck(older_than_sec)

    def list_pending(self) -> list[str]:
        return db_mod.list_pending()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Start DB pool + worker pool + sweeper on boot; stop them in reverse."""
    global _worker_pool, _sweeper
    concurrency = int(os.getenv("WORKER_CONCURRENCY", "2"))
    db_mod.init_pool()
    _worker_pool = queue_mod.WorkerPool(
        concurrency=concurrency, handler=_job_handler
    )
    await _worker_pool.start()
    _sweeper = sweeper_mod.Sweeper(
        db=_DBShim(),
        enqueue=lambda id: _worker_pool.enqueue(id) if _worker_pool else None,
        interval_sec=30.0,
        stale_after_sec=300,
    )
    await _sweeper.start()
    try:
        yield
    finally:
        if _sweeper is not None:
            await _sweeper.stop()
        if _worker_pool is not None:
            await _worker_pool.stop()
        db_mod.close_pool()


app = FastAPI(title="audio-transcriber api", version="0.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def _require_api_token(request: Request, call_next):
    """Shared-secret auth (S-2): the service has no auth of its own and the
    web proxy is the only intended caller. /health stays open for probes."""
    token = settings.API_TOKEN
    if token and request.url.path != "/health":
        provided = request.headers.get("x-api-token", "")
        if not secrets.compare_digest(provided, token):
            return JSONResponse({"detail": "unauthorized"}, status_code=401)
    return await call_next(request)


@app.get("/health")
def health() -> dict:
    providers = translators_mod.list_providers()
    return {
        "ok": True,
        "storage": str(settings.STORAGE_DIR),
        "riva_configured": bool(settings.NVIDIA_API_KEY),
        "asr_models": asr.ids(),
        "default_asr_model": settings.DEFAULT_ASR_MODEL,
        "llm_reachable": _llm_health(),
        "llm_model": settings.LLM_MODEL,
        "insights_auto": settings.INSIGHTS_AUTO,
        "translate_providers": [p["id"] for p in providers],
        "translation_ready": len(providers) > 0,
    }


class EnqueueBody(BaseModel):
    id: str


@app.post("/transcribe/enqueue", status_code=202)
async def transcribe_enqueue(body: EnqueueBody) -> JSONResponse:
    if _worker_pool is None:
        raise HTTPException(status_code=503, detail="worker not ready")
    _worker_pool.enqueue(body.id)
    return JSONResponse({"ok": True}, status_code=202)


@app.get("/transcribe/watch/{id}")
async def transcribe_watch(id: str) -> StreamingResponse:
    """SSE subscriber: emit a DB snapshot first, then stream live events via
    the in-process event bus until the channel is closed (``done`` or
    ``error``). Short-circuits already-terminal rows without subscribing.
    """

    async def gen() -> AsyncIterator[bytes]:
        # Subscribe BEFORE reading status: a job that finishes between a
        # status read and a later subscribe has already closed its channel,
        # so the late queue would never receive the None sentinel and
        # ``q.get()`` would block forever (C-2). Subscribing first makes the
        # two orderings safe: either the sentinel reaches our queue, or the
        # status read below already sees the terminal state.
        q = await events_mod.bus.subscribe(id)
        try:
            row = await asyncio.to_thread(db_mod.fetch_job, id)
            if row is None:
                yield _sse({"type": "error", "message": "not found"})
                return
            if row["status"] == "done":
                yield _sse({"type": "done"})
                return
            if row["status"] == "failed":
                err = await asyncio.to_thread(db_mod.fetch_error, id)
                yield _sse({"type": "error", "message": err or "failed"})
                return

            snapshot = await asyncio.to_thread(db_mod.fetch_snapshot, id)
            if snapshot:
                yield _sse(snapshot)

            while True:
                try:
                    ev = await asyncio.wait_for(
                        q.get(), timeout=KEEPALIVE_INTERVAL_SEC
                    )
                except asyncio.TimeoutError:
                    # SSE comment line — ignored by EventSource, keeps the
                    # connection alive through proxies.
                    yield b": keepalive\n\n"
                    continue
                if ev is None:
                    break
                yield _sse(ev)
        finally:
            events_mod.bus.unsubscribe(id, q)

    return StreamingResponse(gen(), media_type="text/event-stream")


class AudioRestoreBody(BaseModel):
    transcript_id: str
    youtube_url: str


@app.post("/audio/restore")
def audio_restore(body: AudioRestoreBody) -> JSONResponse:
    """Re-download a YouTube source, normalize it, and upload the WAV to R2.

    Used to recover transcripts whose pipeline completed with segments but
    whose WAV upload silently failed (the now-obsolete non-fatal upload
    path). Skips transcription/insights — those are already persisted.
    """
    tmp = tempfile.TemporaryDirectory(prefix=f"audiotx_restore_{body.transcript_id}_")
    try:
        tmp_dir = Path(tmp.name)
        source_path, _title, _duration = youtube.download(
            body.youtube_url, body.transcript_id, tmp_dir
        )
        wav_path = tmp_dir / f"{body.transcript_id}.wav"
        audio.normalize_to_wav(source_path, wav_path)
        err = _upload_with_retries(wav_path, body.transcript_id)
        if err is not None:
            raise err
        return JSONResponse({"ok": True})
    except Exception as exc:  # noqa: BLE001
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    finally:
        tmp.cleanup()


class InsightBody(BaseModel):
    transcript_id: str
    segments: list[dict]
    text: str
    # Stored transcript language + chapters, so a regenerated long_summary
    # keeps the source language and chapter structure instead of degrading
    # to the "assume English, infer sections" path.
    language: str | None = None
    chapters: list[dict] | None = None


@app.post("/insights/{kind}")
def regenerate_insight(kind: str, body: InsightBody) -> StreamingResponse:
    if kind not in {"big_summary", "chapters", "highlights"}:
        raise HTTPException(status_code=400, detail="unknown insight kind")

    def gen():
        try:
            yield _sse({"type": "insight", "kind": kind, "status": "start"})
            segs = [
                Segment(
                    start=float(s["start"]),
                    end=float(s["end"]),
                    text=s["text"],
                )
                for s in body.segments
            ]
            if kind == "big_summary":
                bs = insights_mod.big_summary(segs)
                if bs is not None:
                    # Mirror pipeline._emit_insights: regenerating the summary
                    # must also produce a fresh tldr_long, otherwise the Brief/
                    # Full picker would silently disappear after a regenerate.
                    ch_items = [
                        insights_mod.ChapterItem.model_validate(ch)
                        for ch in body.chapters or []
                    ] or None
                    long_text = insights_mod.long_summary(
                        segs, ch_items, body.language
                    )
                    if long_text:
                        bs.tldr_long = long_text
                data = bs.model_dump() if bs else None
            elif kind == "chapters":
                c = insights_mod.chapters(segs)
                data = [ch.model_dump() for ch in c.chapters] if c else None
            else:
                h = insights_mod.highlights(segs)
                data = [x.model_dump() for x in h.highlights] if h else None
            yield _sse({"type": "insight", "kind": kind, "status": "done", "data": data})
        except Exception as exc:  # noqa: BLE001
            yield _sse({"type": "insight", "kind": kind, "status": "error", "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")


class TranslateSegmentsBody(BaseModel):
    transcript_id: str
    target_lang: str = "en"
    source_lang: str = "multi"
    provider: str = "llm"
    segments: list[dict]


@app.post("/translate/segments")
def translate_segments_route(body: TranslateSegmentsBody) -> StreamingResponse:
    def gen():
        try:
            for ev in translate_mod.translate_segments(
                body.segments,
                provider=body.provider,
                source_lang=body.source_lang,
                target_lang=body.target_lang,
            ):
                yield _sse(ev)
            yield _sse({"type": "done"})
        except Exception as exc:  # noqa: BLE001
            yield _sse({"type": "error", "fatal": True, "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")


class TranslateInsightsBody(BaseModel):
    transcript_id: str
    target_lang: str = "en"
    source_lang: str = "multi"
    provider: str = "llm"
    tldr: str
    tldr_long: str | None = None
    key_points: list[dict]  # [{idx, title}]


@app.post("/translate/insights")
def translate_insights_route(body: TranslateInsightsBody) -> StreamingResponse:
    def gen():
        try:
            for ev in translate_mod.translate_insights(
                provider=body.provider,
                source_lang=body.source_lang,
                target_lang=body.target_lang,
                tldr=body.tldr,
                tldr_long=body.tldr_long,
                key_points=body.key_points,
            ):
                yield _sse(ev)
            yield _sse({"type": "done"})
        except Exception as exc:  # noqa: BLE001
            yield _sse({"type": "error", "fatal": True, "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")


@app.get("/translate/models")
def translate_models_route() -> dict:
    return {"providers": translators_mod.list_providers()}
