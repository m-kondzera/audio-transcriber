"""C-1: a silent stage longer than the sweeper window must not cause
double-processing. Heartbeat keeps the row fresh; terminal transitions are
guarded on status='processing'.
"""
from __future__ import annotations

import asyncio

import pytest

from api import db
from .conftest import requires_db
from .db_helpers import delete_transcript, fetch_transcript, insert_transcript, upsert_user


@pytest.fixture(autouse=True)
def _close_pool():
    yield
    db.close_pool()


@requires_db
def test_mark_done_requires_processing(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    # Sweeper already reset the row to pending — a zombie worker's mark_done
    # must not flip it to done.
    insert_transcript(db_url, id=tx_id, status="pending")
    try:
        db.mark_done(tx_id)
        assert fetch_transcript(db_url, tx_id)["status"] == "pending"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_mark_failed_requires_processing(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="pending")
    try:
        db.mark_failed(tx_id, "zombie error")
        row = fetch_transcript(db_url, tx_id)
        assert row["status"] == "pending"
        assert row["error"] is None
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_touch_defeats_reset_stuck(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing", updated_minus_seconds=600)
    try:
        db.touch(tx_id)
        assert tx_id not in db.reset_stuck(older_than_sec=300)
        assert fetch_transcript(db_url, tx_id)["status"] == "processing"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_touch_ignores_non_processing_rows(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="pending", updated_minus_seconds=600)
    try:
        before = fetch_transcript(db_url, tx_id)["updatedAt"]
        db.touch(tx_id)
        assert fetch_transcript(db_url, tx_id)["updatedAt"] == before
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
@pytest.mark.asyncio
async def test_job_handler_heartbeats_during_silent_stage(monkeypatch, db_url, tx_id):
    """A pipeline stage that emits nothing for longer than the heartbeat
    interval still gets updatedAt refreshes, and the job completes."""
    from api import main as main_mod
    from api import pipeline as pipeline_mod

    async def slow_run_job(job):
        yield {"type": "progress", "stage": "transcribe", "pct": 10}
        await asyncio.sleep(0.5)  # silent stage
        yield {
            "type": "result",
            "language": "en",
            "duration_sec": 1.0,
            "segments": [{"start": 0, "end": 1, "text": "hi"}],
            "text": "hi",
            "asr_model": "whisper-large-v3",
        }

    touches: list[str] = []
    real_touch = db.touch

    def counting_touch(id: str) -> None:
        touches.append(id)
        real_touch(id)

    monkeypatch.setattr(pipeline_mod, "run_job", slow_run_job)
    monkeypatch.setattr(main_mod, "HEARTBEAT_INTERVAL_SEC", 0.05)
    monkeypatch.setattr(main_mod.db_mod, "touch", counting_touch)

    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="pending")
    try:
        await main_mod._job_handler(tx_id)
        assert touches.count(tx_id) >= 2
        assert fetch_transcript(db_url, tx_id)["status"] == "done"
    finally:
        delete_transcript(db_url, tx_id)
