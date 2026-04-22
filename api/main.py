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
import tempfile
import traceback
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from . import audio, asr, settings, youtube
from . import insights as insights_mod
from . import pipeline as pipeline_mod
from . import translate as translate_mod
from . import translators as translators_mod
from .asr import Segment
from .llm import health_check as _llm_health
from .pipeline import _upload_with_retries


app = FastAPI(title="audio-transcriber api", version="0.3.0")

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


class YoutubeBody(BaseModel):
    url: str
    transcript_id: str
    language: str = "multi"
    translate: bool = False
    diarize: bool = False
    asr_model: str = Field(default_factory=lambda: settings.DEFAULT_ASR_MODEL)


class AudioRestoreBody(BaseModel):
    transcript_id: str
    youtube_url: str


class RunBody(BaseModel):
    transcript_id: str
    source_key: str
    language: str = "multi"
    translate: bool = False
    diarize: bool = False
    asr_model: str = Field(default_factory=lambda: settings.DEFAULT_ASR_MODEL)


class InsightBody(BaseModel):
    transcript_id: str
    segments: list[dict]
    text: str


class TranslateSegmentsBody(BaseModel):
    transcript_id: str
    target_lang: str = "en"
    source_lang: str = "multi"
    provider: str = "llm"
    segments: list[dict]


class TranslateInsightsBody(BaseModel):
    transcript_id: str
    target_lang: str = "en"
    source_lang: str = "multi"
    provider: str = "llm"
    tldr: str
    tldr_long: str | None = None
    key_points: list[dict]  # [{idx, title}]


async def _pipeline_stream(
    transcript_id: str,
    language: str,
    translate: bool,
    do_diarize: bool,
    asr_model: str,
    *,
    source_key: str | None = None,
    youtube_url: str | None = None,
) -> AsyncIterator[bytes]:
    """Thin SSE adapter over ``pipeline.run_job``.

    Builds the job dict, iterates the pipeline's raw event stream, and frames
    each event as SSE bytes. Appends a trailing ``done`` event; on unexpected
    exceptions emits an ``error`` event and stops.

    Exactly one of ``source_key`` or ``youtube_url`` must be provided.
    """
    job = {
        "id": transcript_id,
        "language": language,
        "translate": translate,
        "diarize": do_diarize,
        "requested_asr_model": asr_model,
        "source_type": "youtube" if youtube_url else "upload",
        "source_url": youtube_url,
        "source_path": source_key,
    }
    try:
        async for ev in pipeline_mod.run_job(job):
            yield _sse(ev)
        yield _sse({"type": "done"})
    except Exception as exc:  # noqa: BLE001
        traceback.print_exc()
        yield _sse({"type": "error", "message": str(exc)})


@app.post("/transcribe/run")
def transcribe_run(body: RunBody) -> StreamingResponse:
    if not body.source_key:
        raise HTTPException(status_code=400, detail="source_key is required")
    return StreamingResponse(
        _pipeline_stream(
            body.transcript_id, body.language, body.translate,
            body.diarize, body.asr_model, source_key=body.source_key,
        ),
        media_type="text/event-stream",
    )


@app.post("/transcribe/youtube")
def transcribe_youtube(body: YoutubeBody) -> StreamingResponse:
    return StreamingResponse(
        _pipeline_stream(
            body.transcript_id, body.language, body.translate,
            body.diarize, body.asr_model, youtube_url=body.url,
        ),
        media_type="text/event-stream",
    )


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
