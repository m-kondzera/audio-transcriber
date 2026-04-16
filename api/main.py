"""FastAPI server: the ASR pipeline wrapped in SSE endpoints.

Next.js talks to this service over plain HTTP. The client uploads the raw
source file directly; we normalize, (optionally) chunk, transcribe, diarize,
align, and stream progress+results back as Server-Sent Events.

Event shapes (JSON in the SSE data field):

    {"type": "progress", "stage": "normalize", "pct": 30}
    {"type": "result",   "language": "en", "duration_sec": 123.4,
                         "segments": [...], "text": "..."}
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

from . import audio, diarize, settings, youtube
from .riva_asr import (
    Segment,
    TranscriptionResult,
    Word,
    transcribe_wav,
    transcribe_wav_bytes,
)


app = FastAPI(title="audio-transcriber api", version="0.1.0")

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
        "diarization_enabled": settings.DIARIZATION_ENABLED,
    }


class YoutubeBody(BaseModel):
    url: str
    transcript_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    language: str = "multi"
    translate: bool = False
    diarize: bool = False


def _pipeline_stream(
    source_path: Path,
    transcript_id: str,
    language: str,
    translate: bool,
    do_diarize: bool,
    start_stage: str = "normalize",
) -> AsyncIterator[bytes]:
    """Run the full ASR pipeline and emit SSE events.

    Synchronous generator wrapped by FastAPI's StreamingResponse. We keep it
    sync because riva-client is blocking gRPC; FastAPI will run it in a
    threadpool.
    """

    def gen():
        try:
            yield _sse({"type": "progress", "stage": start_stage, "pct": 0})

            # 1) Normalize to mono 16-bit 16 kHz WAV in storage/audio.
            wav_path = settings.AUDIO_DIR / f"{transcript_id}.wav"
            audio.normalize_to_wav(source_path, wav_path)
            yield _sse({"type": "progress", "stage": "normalize", "pct": 100})

            duration = audio.probe_duration(wav_path)

            # 2) Transcribe — always chunked (each chunk = one segment with
            #    chunk-aligned timestamps, since whisper-large-v3 NIM does
            #    not return word timing).
            all_segments: list[Segment] = []
            all_words: list[Word] = []
            detected_lang: str | None = None

            if audio.should_chunk(duration):
                # Estimate chunk count for progress reporting (actual yielded
                # count can differ by one at the tail).
                total = max(1, int(duration // max(1, settings.CHUNK_MAX_SECONDS)) + 1)
                for i, (chunk_bytes, offset_sec) in enumerate(
                    audio.chunk_wav_to_bytes(wav_path)
                ):
                    pct = int(10 + min(i, total - 1) / total * 80)
                    yield _sse(
                        {
                            "type": "progress",
                            "stage": "transcribe",
                            "pct": pct,
                            "chunk": i + 1,
                            "chunks": total,
                        }
                    )
                    part = transcribe_wav_bytes(
                        chunk_bytes,
                        language=language,
                        translate=translate,
                        offset_sec=offset_sec,
                    )
                    detected_lang = detected_lang or part.language
                    all_segments.extend(part.segments)
                    for seg in part.segments:
                        all_words.extend(seg.words)
            else:
                yield _sse(
                    {"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1}
                )
                part = transcribe_wav(
                    wav_path,
                    language=language,
                    translate=translate,
                    offset_sec=0.0,
                )
                detected_lang = detected_lang or part.language
                all_segments.extend(part.segments)
                for seg in part.segments:
                    all_words.extend(seg.words)

            # 3) Diarize (optional) — only useful if we have word timestamps.
            segments = all_segments
            if do_diarize and diarize.is_available() and all_words:
                yield _sse({"type": "progress", "stage": "diarize", "pct": 0})
                turns = diarize.run(wav_path)
                if turns is not None:
                    diarize.assign_speakers(all_words, turns)
                    segments = diarize.regroup_by_speaker(all_words)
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
                    "diarization_available": diarize.is_available()
                    if do_diarize
                    else None,
                }
            )
            yield _sse({"type": "done"})
        except Exception as exc:  # noqa: BLE001
            traceback.print_exc()
            yield _sse({"type": "error", "message": str(exc)})

    return gen()


class RunBody(BaseModel):
    transcript_id: str
    source_path: str
    language: str = "multi"
    translate: bool = False
    diarize: bool = False


@app.post("/transcribe/run")
def transcribe_run(body: RunBody) -> StreamingResponse:
    """Run the ASR pipeline against an already-persisted source file.

    Next.js writes the upload to ``storage/source/`` and calls this endpoint
    with the absolute path; we read directly from disk (both processes share
    the same STORAGE_DIR in dev).
    """
    source_path = Path(body.source_path)
    if not source_path.exists():
        raise HTTPException(status_code=404, detail=f"source not found: {source_path}")
    return StreamingResponse(
        _pipeline_stream(
            source_path, body.transcript_id, body.language, body.translate, body.diarize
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
) -> StreamingResponse:
    """Convenience endpoint for direct multipart uploads (e.g. curl, tests)."""
    if not transcript_id:
        raise HTTPException(status_code=400, detail="transcript_id is required")
    suffix = Path(file.filename or "").suffix or ".bin"
    source_path = settings.SOURCE_DIR / f"{transcript_id}{suffix}"
    with open(source_path, "wb") as out:
        while chunk := await file.read(1 << 20):
            out.write(chunk)
    return StreamingResponse(
        _pipeline_stream(
            source_path, transcript_id, language, translate, do_diarize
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
                    "type": "progress",
                    "stage": "download",
                    "pct": int(last_pct["v"]) or 100,
                    "title": title,
                    "duration_hint": duration,
                }
            )

            yield from _pipeline_stream(
                source_path,
                body.transcript_id,
                body.language,
                body.translate,
                body.diarize,
                start_stage="normalize",
            )
        except Exception as exc:  # noqa: BLE001
            traceback.print_exc()
            yield _sse({"type": "error", "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")
