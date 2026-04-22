from __future__ import annotations

import threading
import time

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
