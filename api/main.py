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
import time
import traceback
from pathlib import Path
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from . import audio, asr, settings, storage, youtube
from . import insights as insights_mod
from . import translate as translate_mod
from . import translators as translators_mod
from .asr import Segment, TranscriptionResult, Word, segments_from_words
from .asr.parakeet import UnsupportedLanguageError
from .llm import health_check as _llm_health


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


def _upload_audio_with_retries(wav_path: Path, transcript_id: str) -> Exception | None:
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
    """
    def _execute(bk):
        segs: list[Segment] = []
        wds: list[Word] = []
        detected: str | None = None

        if bk.supports_word_timestamps and not audio.should_chunk(duration):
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
            segs = segments_from_words(wds)
            return segs, wds, detected

        if audio.should_chunk(duration):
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
        yield _sse({"type": "insight", "kind": "big_summary", "status": "start"})
        bs = insights_mod.big_summary(result.segments)
        if bs is None:
            # Fallback: tldr-only from the older summarize().
            fb = insights_mod.summarize(result.text)
            data = None
            if fb is not None:
                data = {
                    "tldr": fb.summary,
                    "key_points": [],
                    "actions": [],
                    "questions": [],
                }
            yield _sse({"type": "insight", "kind": "big_summary",
                        "status": "done", "data": data})
        else:
            yield _sse({"type": "insight", "kind": "big_summary",
                        "status": "done", "data": bs.model_dump()})
    except Exception as exc:  # noqa: BLE001
        yield _sse({"type": "insight", "kind": "big_summary",
                    "status": "error", "message": str(exc)})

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
    transcript_id: str,
    language: str,
    translate: bool,
    do_diarize: bool,
    asr_model: str,
    *,
    source_key: str | None = None,
    youtube_url: str | None = None,
    start_stage: str = "normalize",
) -> AsyncIterator[bytes]:
    """Download source (R2 or YouTube) → normalize → transcribe → upload WAV to R2.

    Exactly one of ``source_key`` or ``youtube_url`` must be provided.
    """
    def gen():
        tmp = tempfile.TemporaryDirectory(prefix=f"audiotx_{transcript_id}_")
        try:
            backend = asr.get(asr_model)
            tmp_dir = Path(tmp.name)

            # 1) Acquire source to a local tmp file.
            if youtube_url:
                yield _sse({"type": "progress", "stage": "download", "pct": 0})
                last_pct = {"v": 0.0}

                def on_progress(pct: float) -> None:
                    last_pct["v"] = pct

                source_path, title, duration_hint = youtube.download(
                    youtube_url, transcript_id, tmp_dir, on_progress=on_progress
                )
                yield _sse({
                    "type": "progress", "stage": "download",
                    "pct": int(last_pct["v"]) or 100, "title": title,
                    "duration_hint": duration_hint,
                })
            else:
                assert source_key is not None
                yield _sse({"type": "progress", "stage": start_stage, "pct": 0})
                ext = storage.source_ext_from_key(source_key)
                source_path = tmp_dir / f"source{ext}"
                storage.download_to(source_key, source_path)

            # 2) Normalize to WAV on local disk.
            wav_path = tmp_dir / f"{transcript_id}.wav"
            audio.normalize_to_wav(source_path, wav_path)
            yield _sse({"type": "progress", "stage": "normalize", "pct": 100})

            duration = audio.probe_duration(wav_path)
            effective_diarize = do_diarize and backend.supports_diarization

            # 3) Transcribe with automatic Parakeet→Whisper fallback.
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

            # 4) Diarization post-processing if speaker tags are present.
            segments = all_segments
            diarize_applied = bool(
                effective_diarize and all_words and any(w.speaker for w in all_words)
            )
            if diarize_applied:
                yield _sse({"type": "progress", "stage": "diarize", "pct": 0})
                segments = asr.regroup_by_speaker(all_words)
                yield _sse({"type": "progress", "stage": "diarize", "pct": 100})

            # 5) Upload normalized WAV to R2 so the web app can stream it
            #    back for playback. Retry transient errors; if it still fails,
            #    emit a warning so the frontend can surface the lost-playback
            #    state without the user having to click play first.
            upload_err = _upload_audio_with_retries(wav_path, transcript_id)
            if upload_err is not None:
                traceback.print_exception(upload_err)
                print(f"[pipeline] WAV upload failed for {transcript_id}: {upload_err}")
                yield _sse({
                    "type": "warning",
                    "kind": "audio_upload_failed",
                    "message": str(upload_err),
                })

            # 6) Emit result + insights.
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
        finally:
            tmp.cleanup()

    return gen()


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
        err = _upload_audio_with_retries(wav_path, body.transcript_id)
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
