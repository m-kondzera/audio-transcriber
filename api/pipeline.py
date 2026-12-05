"""Drive one transcription job end-to-end as an async event stream.

``run_job(job)`` acquires the source (yt-dlp or local storage), normalizes to
WAV, transcribes with Parakeet->Whisper fallback, applies diarization post-
processing, persists an Ogg/Opus playback encode, emits the result, and
generates insights. It yields raw event dicts; SSE framing belongs to the
caller. Blocking work (yt-dlp, ffmpeg, LLM) runs inside ``asyncio.to_thread``.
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
from .lang import normalize_lang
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

        # 5) Encode the normalized WAV to Ogg/Opus and persist it so the web
        #    app can stream it back for playback. Retry transient errors; if
        #    it still fails, emit a warning so the frontend can surface the
        #    lost-playback state, and flag the result so audioPath is NOT
        #    stamped (C-6).
        upload_err = await asyncio.to_thread(
            _persist_playback_audio, wav_path, transcript_id, tmp_dir
        )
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
            "audio_ok": upload_err is None,
        }
        # 6b) Insights — capture big_summary data for translation.
        last_big_summary = None
        if settings.INSIGHTS_AUTO and result.segments and result.text:
            async for ev in _emit_insights(result):
                if (
                    ev.get("type") == "insight"
                    and ev.get("kind") == "big_summary"
                    and ev.get("status") == "done"
                ):
                    last_big_summary = ev.get("data")
                yield ev

        # 7) Background translation (if enabled and source != target).
        # Compare bare ISO codes: Parakeet detects region codes ("en-US")
        # while preference targets are bare ("en") — without normalization
        # an English transcript would be "translated" to English.
        target = normalize_lang(job.get("default_translation_target")) or None
        if target and result.segments and result.text:
            source_lang = normalize_lang(detected_lang or job["language"]) or "multi"
            if target != source_lang:
                async for ev in _emit_translation(
                    transcript_id=transcript_id,
                    segments=result.segments,
                    big_summary_data=last_big_summary,
                    source_lang=source_lang,
                    target_lang=target,
                ):
                    yield ev
    finally:
        tmp.cleanup()


def _persist_playback_audio(
    wav_path: Path, transcript_id: str, tmp_dir: Path
) -> Exception | None:
    """Encode the normalized WAV to Ogg/Opus and persist it with bounded
    retries.

    Writes can fail transiently (e.g. a scanner holding a lock on Windows);
    a handful of retries with backoff converts routine flakiness into a
    success; only persistent failures fall through.

    Returns ``None`` on success, or the last exception on failure (the caller
    then skips stamping ``audioPath`` — C-6).
    """
    try:
        opus_path = audio.encode_opus(
            wav_path, Path(tmp_dir) / f"{transcript_id}.opus"
        )
    except Exception as exc:  # noqa: BLE001
        return exc
    last: Exception | None = None
    for attempt in range(3):
        try:
            storage.upload_file(
                opus_path, storage.audio_key(transcript_id), content_type="audio/ogg"
            )
            return None
        except Exception as exc:  # noqa: BLE001
            last = exc
            if attempt < 2:
                time.sleep(0.5 * (2**attempt))
    return last


async def _emit_insights(result: TranscriptionResult) -> AsyncIterator[dict]:
    """Run the insight LLM calls sequentially, yielding start/done/error events.

    Order: chapters → big_summary → long_summary → highlights. Chapters come
    first so long_summary can label its `### subsections` per chapter.

    The long-form summary is decoupled from the JSON big_summary call so we
    can ask for a 1500–2500-word multi-section markdown report without
    fighting JSON-mode length pressure. After it resolves we re-yield
    ``big_summary done`` with the merged ``tldr_long`` so the persisted
    ``summaryJson`` row ends up complete in a single column. This avoids
    introducing a new insight kind on the DB/frontend boundary.

    Each call is wrapped in ``asyncio.to_thread`` so the event loop stays
    free while the LLM is roundtripping.
    """
    chapters_result = None
    # Named stage for the progress label; otherwise the UI keeps showing the
    # finished ASR stage through the chapters/summary calls.
    yield {"type": "progress", "stage": "insights", "pct": 0}
    try:
        yield {"type": "insight", "kind": "chapters", "status": "start"}
        c = await asyncio.to_thread(insights_mod.chapters, result.segments)
        chapters_result = c
        yield {
            "type": "insight", "kind": "chapters", "status": "done",
            "data": [ch.model_dump() for ch in c.chapters] if c else None,
        }
    except Exception as exc:  # noqa: BLE001
        yield {"type": "insight", "kind": "chapters",
               "status": "error", "message": str(exc)}

    bs = None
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
            # partial: the frontend can show the summary immediately, but the
            # DB write waits for the final (tldr_long-merged) event below —
            # otherwise summaryJson is written twice with a minutes-long
            # window where readers see it without tldr_long.
            yield {"type": "insight", "kind": "big_summary", "status": "done",
                   "partial": True, "data": bs.model_dump()}
    except Exception as exc:  # noqa: BLE001
        yield {"type": "insight", "kind": "big_summary",
               "status": "error", "message": str(exc)}

    # Long-form markdown summary, only when big_summary succeeded — the
    # fallback path is already a degraded state and we don't want to spend
    # an extra LLM call on top.
    if bs is not None:
        try:
            yield {"type": "progress", "stage": "long_summary", "pct": 0}
            ch_items = chapters_result.chapters if chapters_result else None
            long_text = await asyncio.to_thread(
                insights_mod.long_summary,
                result.segments,
                ch_items,
                result.language,
            )
            yield {"type": "progress", "stage": "long_summary", "pct": 100}
            if long_text:
                bs.tldr_long = long_text
                # Re-yield big_summary done with the merged tldr_long. The
                # DB ``write_insight`` call replaces ``summaryJson`` whole,
                # so the second event finalizes the row; the frontend SSE
                # handler likewise treats the latest ``done`` as truth.
                yield {"type": "insight", "kind": "big_summary", "status": "done",
                       "data": bs.model_dump()}
            else:
                # Surface the empty-result case explicitly. Without this the
                # only signal is the absent Brief/Full picker on the frontend.
                print(f"[pipeline] long_summary returned None for "
                      f"transcript with {len(result.segments)} segments "
                      f"(duration {result.duration_sec or 'n/a'}s)")
                yield {"type": "warning", "kind": "long_summary_empty",
                       "message": "long-form summary unavailable"}
                # Final (persisted) event: the earlier one was partial-only.
                yield {"type": "insight", "kind": "big_summary", "status": "done",
                       "data": bs.model_dump()}
        except Exception as exc:  # noqa: BLE001
            traceback.print_exception(exc)
            print(f"[pipeline] long_summary raised: {exc}")
            yield {"type": "warning", "kind": "long_summary_failed",
                   "message": str(exc)}
            # Persist the summary we do have — the partial event was not written.
            yield {"type": "insight", "kind": "big_summary", "status": "done",
                   "data": bs.model_dump()}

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


_EXHAUSTED = object()


async def _iter_in_thread(gen) -> AsyncIterator[dict]:
    """Drive a blocking generator from worker threads.

    The translate generators make one LLM call per step. Iterating them
    directly on the event loop froze the whole server for the length of the
    translation — no SSE keepalives, no heartbeat, no other job, no /health.
    """
    while True:
        item = await asyncio.to_thread(next, gen, _EXHAUSTED)
        if item is _EXHAUSTED:
            return
        yield item


async def _emit_translation(
    *,
    transcript_id: str,
    segments,
    big_summary_data,
    source_lang: str,
    target_lang: str,
) -> AsyncIterator[dict]:
    """Translate segments first, then insights, persisting each pass via
    ``db.upsert_translation``. Segments MUST be written first because
    ``Translation.segmentsJson`` is NOT NULL on the initial insert; the
    second (insights-only) upsert passes ``segments=None`` and relies on the
    ``COALESCE`` clause in ``upsert_translation`` to preserve the stored
    segments. On failure we emit a ``warning`` event and return early; the
    outer pipeline still advances to ``done``.
    """
    from . import db, translate as translate_mod
    # Segments.
    yield {"type": "progress", "stage": "translate_segments", "pct": 0}
    try:
        seg_dicts = [
            {"id": i, "text": s.text, "start": s.start, "end": s.end}
            for i, s in enumerate(segments)
        ]
        translated_segments = None
        async for ev in _iter_in_thread(translate_mod.translate_segments(
            seg_dicts, provider="llm",
            source_lang=source_lang, target_lang=target_lang,
        )):
            if ev.get("type") == "progress":
                total = max(1, ev.get("total", 1))
                pct = int(ev.get("done", 0) / total * 100)
                yield {"type": "progress", "stage": "translate_segments", "pct": pct}
            elif ev.get("type") == "result":
                translated_segments = ev.get("segments")
        if translated_segments is not None:
            await asyncio.to_thread(
                db.upsert_translation,
                transcript_id=transcript_id,
                target_lang=target_lang, provider="llm",
                source_lang=source_lang,
                segments=translated_segments,
                tldr_short=None, tldr_long=None, key_point_titles=None,
            )
    except Exception as exc:  # noqa: BLE001
        yield {"type": "warning", "kind": "translation_segments_failed", "message": str(exc)}
        return

    # Insights (only if big_summary is available).
    if not big_summary_data or not isinstance(big_summary_data, dict):
        return
    tldr = big_summary_data.get("tldr")
    if not isinstance(tldr, str) or not tldr.strip():
        return
    key_points = [
        {"idx": i, "title": kp.get("title", "")}
        for i, kp in enumerate(big_summary_data.get("key_points", []))
        if isinstance(kp, dict)
    ]
    yield {"type": "progress", "stage": "translate_insights", "pct": 0}
    try:
        translated_tldr = None
        translated_long = None
        translated_titles: dict[int, str] = {}
        async for ev in _iter_in_thread(translate_mod.translate_insights(
            provider="llm",
            source_lang=source_lang, target_lang=target_lang,
            tldr=tldr,
            tldr_long=big_summary_data.get("tldr_long"),
            key_points=key_points,
        )):
            if ev.get("type") == "result":
                translated_tldr = ev.get("tldr")
                translated_long = ev.get("tldr_long")
                for item in ev.get("key_point_titles", []):
                    translated_titles[int(item["idx"])] = item["title"]
        await asyncio.to_thread(
            db.upsert_translation,
            transcript_id=transcript_id,
            target_lang=target_lang, provider="llm",
            source_lang=source_lang,
            segments=None,
            tldr_short=translated_tldr,
            tldr_long=translated_long,
            key_point_titles=translated_titles or None,
        )
        yield {"type": "progress", "stage": "translate_insights", "pct": 100}
    except Exception as exc:  # noqa: BLE001
        yield {"type": "warning", "kind": "translation_insights_failed", "message": str(exc)}
