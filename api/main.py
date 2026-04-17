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

from . import audio, asr, settings, youtube
from . import insights as insights_mod
from .asr import Segment, TranscriptionResult, Word, segments_from_words
from .asr.parakeet import UnsupportedLanguageError
from .llm import health_check as _llm_health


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
        "llm_reachable": _llm_health(),
        "llm_model": settings.LLM_MODEL,
        "insights_auto": settings.INSIGHTS_AUTO,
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


class InsightBody(BaseModel):
    transcript_id: str
    segments: list[dict]
    text: str


def _run_transcribe(
    backend: "asr.ASRBackend",
    wav_path: Path,
    duration: float,
    language: str,
    translate: bool,
    diarize: bool,
):
    """Run ASR on the full file as a generator that yields progress events in
    real time. On UnsupportedLanguageError or gRPC error from Parakeet, retry
    once with Whisper and yield fallback metadata at the moment the decision
    is made.

    Yields:
      {"type": "progress", "stage": "transcribe", "pct": ..., "chunk": ..., "chunks": ...}
      {"type": "asr_fallback", "from": ..., "to": ..., "reason": ..., "detail": ...}
      Final sentinel (not serialized to SSE):
        {"__result__": True, "segments": [...], "words": [...], "detected": ...,
         "used_backend": <backend>, "fallback": {...} or None}
    """
    def _execute(bk):
        segs: list[Segment] = []
        wds: list[Word] = []
        detected: str | None = None

        if bk.supports_word_timestamps and not audio.should_chunk(duration):
            # Short file, word-timestamp backend: single call.
            yield {"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1}
            part = bk.transcribe_path(
                wav_path, language=language, translate=translate,
                diarize=diarize and bk.supports_diarization, offset_sec=0.0,
            )
            detected = part.language
            segs.extend(part.segments)
            for s in part.segments:
                wds.extend(s.words)
            return segs, wds, detected

        if bk.supports_word_timestamps and audio.should_chunk(duration):
            # Long file, word-timestamp backend: chunk to stream progress.
            total = max(1, int(duration // max(1, settings.CHUNK_MAX_SECONDS)) + 1)
            for i, (chunk_bytes, offset_sec) in enumerate(audio.chunk_wav_to_bytes(wav_path)):
                pct = int(10 + min(i, total - 1) / total * 80)
                yield {
                    "type": "progress", "stage": "transcribe",
                    "pct": pct, "chunk": i + 1, "chunks": total,
                }
                part = bk.transcribe_bytes(
                    chunk_bytes, language=language, translate=translate,
                    diarize=False, offset_sec=offset_sec,
                )
                if not detected and part.language:
                    detected = part.language
                for s in part.segments:
                    wds.extend(s.words)
            # Rebuild sentence segments across the full concatenated word list
            # so boundaries are not clipped at chunk edges.
            segs = segments_from_words(wds)
            return segs, wds, detected

        if audio.should_chunk(duration):
            # Long file, no word-timestamp backend (Whisper): one chunk = one segment.
            total = max(1, int(duration // max(1, settings.CHUNK_MAX_SECONDS)) + 1)
            for i, (chunk_bytes, offset_sec) in enumerate(audio.chunk_wav_to_bytes(wav_path)):
                pct = int(10 + min(i, total - 1) / total * 80)
                yield {
                    "type": "progress", "stage": "transcribe",
                    "pct": pct, "chunk": i + 1, "chunks": total,
                }
                part = bk.transcribe_bytes(
                    chunk_bytes, language=language, translate=translate,
                    diarize=False, offset_sec=offset_sec,
                )
                detected = detected or part.language
                segs.extend(part.segments)
                for s in part.segments:
                    wds.extend(s.words)
            return segs, wds, detected

        # Short file, no word-timestamp backend: single call, no word-level segments.
        yield {"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1}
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

    fb_info: dict | None = None
    used_bk = backend
    try:
        segs, wds, detected_lang = yield from _execute(backend)
    except UnsupportedLanguageError as err:
        reason = "unsupported_language"
        msg = str(err)
        fb_info = {"reason": reason, "detail": msg}
    except grpc.RpcError as err:
        reason = "grpc_error"
        msg = str(err.details() if hasattr(err, "details") else err)
        fb_info = {"reason": reason, "detail": msg}
    except Exception as err:  # noqa: BLE001
        # Only fall back from Parakeet. For whisper we let the outer handler mark failure.
        if backend.model_id == "whisper-large-v3":
            raise
        reason = "transcribe_error"
        msg = str(err)
        fb_info = {"reason": reason, "detail": msg}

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
        segs, wds, detected_lang = yield from _execute(fb_backend)

    yield {
        "__result__": True,
        "segments": segs,
        "words": wds,
        "detected": detected_lang,
        "used_backend": used_bk,
        "fallback": fb_info,
    }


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

            # 2) Transcribe with automatic Parakeet→Whisper fallback.
            last_transcribe_result = None
            for ev in _run_transcribe(
                backend, wav_path, duration, language, translate, effective_diarize,
            ):
                if ev.get("__result__"):
                    last_transcribe_result = ev
                    continue
                yield _sse(ev)

            segments_out = last_transcribe_result["segments"]
            words_out = last_transcribe_result["words"]
            detected_lang = last_transcribe_result["detected"]
            used_backend = last_transcribe_result["used_backend"]
            fallback = last_transcribe_result["fallback"]
            if fallback:
                effective_diarize = do_diarize and used_backend.supports_diarization

            all_segments = list(segments_out)
            all_words = list(words_out)

            # 3) Diarization: Riva-native for word-timestamp backends; only
            #    regroup if we have speaker tags on words. Long-file Parakeet
            #    passes diarize=False per chunk (line 136) because per-chunk
            #    speaker tags are not comparable across chunks.
            segments = all_segments
            diarize_applied = bool(
                effective_diarize and all_words and any(w.speaker for w in all_words)
            )
            if diarize_applied:
                yield _sse({"type": "progress", "stage": "diarize", "pct": 0})
                segments = asr.regroup_by_speaker(all_words)
                yield _sse({"type": "progress", "stage": "diarize", "pct": 100})

            # 4) Emit result. `diarization_available` reflects whether the output
            # actually contains speaker tags, not merely whether the backend
            # *could* produce them — so chunked-Parakeet runs don't falsely
            # advertise diarization that was skipped per-chunk.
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
                    "diarization_available": diarize_applied if do_diarize else None,
                    "asr_model": used_backend.model_id,
                }
            )
            if settings.INSIGHTS_AUTO and result.segments and result.text:
                yield from _emit_insights(result)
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
