from __future__ import annotations

import threading

import pytest

from api import db
from .conftest import requires_db
from .db_helpers import delete_transcript, fetch_transcript, insert_transcript, upsert_user


@pytest.fixture(autouse=True)
def _close_pool():
    yield
    db.close_pool()


@requires_db
def test_claim_pending_transitions_row(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="pending")
    try:
        assert db.claim_pending(tx_id) is True
        row = fetch_transcript(db_url, tx_id)
        assert row["status"] == "processing"
        assert row["stage"] == "starting"
        assert row["progress"] == 0
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_claim_pending_is_atomic_under_concurrency(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="pending")
    wins: list[bool] = []
    lock = threading.Lock()

    def worker():
        result = db.claim_pending(tx_id)
        with lock:
            wins.append(result)

    try:
        threads = [threading.Thread(target=worker) for _ in range(5)]
        for t in threads: t.start()
        for t in threads: t.join()
        assert wins.count(True) == 1
        assert wins.count(False) == 4
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_claim_pending_returns_false_for_missing_row(db_url):
    db.init_pool(db_url)
    assert db.claim_pending("does-not-exist") is False


@requires_db
def test_claim_pending_returns_false_for_non_pending_row(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        assert db.claim_pending(tx_id) is False
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_mark_stage(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        db.mark_stage(tx_id, stage="transcribe", progress=20)
        row = fetch_transcript(db_url, tx_id)
        assert row["stage"] == "transcribe"
        assert row["progress"] == 20
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_write_result(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        db.write_result(
            tx_id,
            language="en",
            duration_sec=12.5,
            segments=[{"start": 0, "end": 1, "text": "hi"}],
            text="hi",
            audio_path="audio/test.wav",
            asr_model="whisper-large-v3",
        )
        row = fetch_transcript(db_url, tx_id)
        assert row["audioPath"] == "audio/test.wav"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_mark_done(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        db.mark_done(tx_id)
        row = fetch_transcript(db_url, tx_id)
        assert row["status"] == "done"
        assert row["progress"] == 100
        assert row["stage"] == "done"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_mark_failed(db_url, tx_id):
    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        db.mark_failed(tx_id, "boom")
        row = fetch_transcript(db_url, tx_id)
        assert row["status"] == "failed"
        assert row["error"] == "boom"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_writes_are_noop_on_missing_row(db_url):
    """Deleted mid-job: writes should not raise."""
    db.init_pool(db_url)
    # None of these should raise.
    db.mark_stage("missing", stage="x", progress=10)
    db.mark_done("missing")
    db.mark_failed("missing", "x")
