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
    import json as _json
    import psycopg as _psycopg

    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        segs = [{"start": 0, "end": 1, "text": "hi"}]
        db.write_result(
            tx_id,
            language="en",
            duration_sec=12.5,
            segments=segs,
            text="hi",
            audio_path="audio/test.wav",
            asr_model="whisper-large-v3",
        )
        row = fetch_transcript(db_url, tx_id)
        assert row["audioPath"] == "audio/test.wav"
        with _psycopg.connect(db_url) as c, c.cursor() as cur:
            cur.execute(
                'SELECT language, "durationSec", segments, text, "asrModel" '
                'FROM "Transcript" WHERE id=%s', (tx_id,),
            )
            lang, dur, seg_json, text, model = cur.fetchone()
        assert lang == "en"
        assert dur == 12.5
        assert _json.loads(seg_json) == segs
        assert text == "hi"
        assert model == "whisper-large-v3"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_mark_asr_fallback_sets_model_and_flag(db_url, tx_id):
    import psycopg as _psycopg

    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        db.mark_asr_fallback(tx_id, to_model="whisper-large-v3")
        with _psycopg.connect(db_url) as c, c.cursor() as cur:
            cur.execute(
                'SELECT "asrModel", "asrFallback" FROM "Transcript" WHERE id=%s',
                (tx_id,),
            )
            model, flag = cur.fetchone()
        assert model == "whisper-large-v3"
        assert flag is True
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_write_insight_big_summary_uses_json_column(db_url, tx_id):
    import psycopg as _psycopg

    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        data = {"tldr": "ok", "key_points": [{"title": "A"}], "actions": [], "questions": []}
        db.write_insight(tx_id, kind="big_summary", data=data)
        with _psycopg.connect(db_url) as c, c.cursor() as cur:
            cur.execute(
                'SELECT "summaryJson" FROM "Transcript" WHERE id=%s', (tx_id,),
            )
            (stored,) = cur.fetchone()
        # psycopg's Json adapter stores into a JSONB column; on read we get the
        # parsed dict back (not a JSON string).
        assert isinstance(stored, dict)
        assert stored["tldr"] == "ok"
        assert stored["key_points"][0]["title"] == "A"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_write_insight_chapters_uses_string_column(db_url, tx_id):
    import json as _json
    import psycopg as _psycopg

    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        chapters = [{"title": "Intro", "startSec": 0}]
        db.write_insight(tx_id, kind="chapters", data=chapters)
        with _psycopg.connect(db_url) as c, c.cursor() as cur:
            cur.execute(
                'SELECT chapters FROM "Transcript" WHERE id=%s', (tx_id,),
            )
            (stored,) = cur.fetchone()
        # chapters column is Prisma String? — psycopg returns a str; we decode.
        assert isinstance(stored, str)
        assert _json.loads(stored) == chapters
    finally:
        delete_transcript(db_url, tx_id)


def test_write_insight_unknown_kind_raises():
    # No DB connection needed — the ValueError fires before the SQL runs, so
    # we don't need @requires_db or a pool.
    with pytest.raises(ValueError, match="unknown insight kind"):
        db.write_insight("x", kind="bogus", data={})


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
    """Deleted mid-job: every writer must silently no-op, not raise."""
    db.init_pool(db_url)
    # Cover all writers that might fire after the worker's claim_pending
    # but before the job finishes — any one of these could race with a
    # client-initiated delete.
    db.mark_stage("missing", stage="x", progress=10)
    db.write_result(
        "missing",
        language=None,
        duration_sec=None,
        segments=[],
        text="",
        audio_path="x",
        asr_model="y",
    )
    db.mark_asr_fallback("missing", to_model="whisper-large-v3")
    db.write_insight("missing", kind="big_summary", data={"tldr": "x"})
    db.write_insight("missing", kind="chapters", data=[])
    db.write_insight("missing", kind="highlights", data=[])
    db.mark_done("missing")
    db.mark_failed("missing", "x")
