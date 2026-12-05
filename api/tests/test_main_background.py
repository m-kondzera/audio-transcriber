"""End-to-end smoke: enqueue → watch → done, with mocked pipeline.

Exercises the DB claim, worker handler, pub/sub, and watch endpoint.
Requires DATABASE_URL.
"""
from __future__ import annotations

import json

import pytest
from httpx import AsyncClient, ASGITransport

from .conftest import requires_db
from .db_helpers import delete_transcript, fetch_transcript, insert_transcript, upsert_user


@requires_db
@pytest.mark.asyncio
async def test_enqueue_to_done(monkeypatch, db_url, tx_id):
    # Monkey-patch pipeline.run_job to a fast stub that emits canonical events.
    from api import pipeline as pipeline_mod

    async def fake_run_job(job):
        yield {"type": "progress", "stage": "normalize", "pct": 20}
        yield {"type": "progress", "stage": "transcribe", "pct": 60}
        yield {
            "type": "result",
            "language": "en",
            "duration_sec": 10.0,
            "segments": [{"start": 0, "end": 10, "text": "hello world"}],
            "text": "hello world",
            "diarization_available": False,
            "asr_model": "whisper-large-v3",
            "audio_ok": True,
        }

    monkeypatch.setattr(pipeline_mod, "run_job", fake_run_job)

    # Import app AFTER patch.
    from api.main import app

    upsert_user(db_url, id="local-dev", preferences={})
    insert_transcript(db_url, id=tx_id, status="pending")

    try:
        # httpx ASGITransport does not drive lifespan; run it manually so the
        # DB pool, worker pool, and sweeper actually start.
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                # Enqueue.
                r = await client.post("/transcribe/enqueue", json={"id": tx_id})
                assert r.status_code == 202

                # Watch until done (timeout guard).
                events: list[dict] = []
                async with client.stream("GET", f"/transcribe/watch/{tx_id}") as stream:
                    async for line in stream.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        obj = json.loads(line[5:].strip())
                        events.append(obj)
                        if obj.get("type") == "done":
                            break
                        if len(events) > 50:
                            break

        types = [e.get("type") for e in events]
        assert "done" in types
        assert "result" in types

        # DB should show done.
        row = fetch_transcript(db_url, tx_id)
        assert row["status"] == "done"
        assert row["progress"] == 100
        assert row["audioPath"] == f"audio/{tx_id}.opus"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
@pytest.mark.asyncio
async def test_failed_wav_upload_leaves_audio_path_empty(monkeypatch, db_url, tx_id):
    """C-6: a result whose WAV never persisted must not stamp audioPath."""
    from api import pipeline as pipeline_mod

    async def fake_run_job(job):
        yield {
            "type": "result",
            "language": "en",
            "duration_sec": 1.0,
            "segments": [{"start": 0, "end": 1, "text": "hi"}],
            "text": "hi",
            "diarization_available": None,
            "asr_model": "whisper-large-v3",
            "audio_ok": False,
        }

    monkeypatch.setattr(pipeline_mod, "run_job", fake_run_job)

    from api.main import app

    upsert_user(db_url, id="local-dev", preferences={})
    insert_transcript(db_url, id=tx_id, status="pending")

    try:
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                r = await client.post("/transcribe/enqueue", json={"id": tx_id})
                assert r.status_code == 202

                async with client.stream("GET", f"/transcribe/watch/{tx_id}") as stream:
                    n = 0
                    async for line in stream.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        obj = json.loads(line[5:].strip())
                        n += 1
                        if obj.get("type") == "done" or n > 50:
                            break

        row = fetch_transcript(db_url, tx_id)
        assert row["status"] == "done"
        assert row["audioPath"] == ""
    finally:
        delete_transcript(db_url, tx_id)
