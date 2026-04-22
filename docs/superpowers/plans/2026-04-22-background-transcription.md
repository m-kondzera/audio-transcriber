# Background Transcription Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Decouple the transcription + translation pipelines from the detail-view SSE so jobs run to completion in the background, with library/detail UI reflecting live progress without manual refresh.

**Architecture:** In-process FastAPI worker pool (`asyncio.Queue` + N consumers, default 2). New `psycopg`-backed DB module gives FastAPI direct UPDATE access to Prisma-owned tables. New per-transcript in-memory pub/sub channel drives the now subscribe-only detail-view SSE. A 30-second sweeper task recovers both missed enqueues and crash-orphaned `processing` rows. Creation POST fires a best-effort enqueue; the sweeper is ground truth.

**Tech Stack:** Python 3.14, FastAPI, psycopg 3, asyncio; Next.js 16 App Router, TypeScript, Prisma 6; Postgres (Neon dev branch).

**Spec:** `docs/superpowers/specs/2026-04-22-background-transcription-design.md`

**Testing note:** The `web/` workspace has no unit-test framework. Frontend verification is manual (browser) + `npm --prefix web run lint`. Python tests live in `api/tests/` via pytest. One integration test (`test_main_background.py`) uses the live `DATABASE_URL` and cleans up any rows it creates.

---

## File Structure

**Create:**
- `api/db.py` — psycopg pool + narrow UPDATE-by-id helpers.
- `api/events.py` — per-id in-memory pub/sub.
- `api/queue.py` — `asyncio.Queue` + consumer pool.
- `api/pipeline.py` — `run_job(id)` async generator extracted from `main.py`'s `_pipeline_stream`.
- `api/sweeper.py` — periodic sweep task.
- `api/tests/test_db.py`
- `api/tests/test_events.py`
- `api/tests/test_queue.py`
- `api/tests/test_sweeper.py`
- `api/tests/test_main_background.py`
- `web/app/api/transcriptions/[id]/retry/route.ts`
- `web/components/library/use-library-auto-refresh.ts`

**Modify:**
- `api/requirements.txt` — add `psycopg[binary]` and `psycopg_pool`.
- `api/main.py` — remove `/transcribe/run` + `/transcribe/youtube`; add `/transcribe/enqueue` + `/transcribe/watch`; wire startup/shutdown for pool + workers + sweeper.
- `api/tests/conftest.py` — fixtures for DB URL, cleanup of test transcripts.
- `web/app/api/transcriptions/route.ts` — fire enqueue best-effort after create.
- `web/app/api/transcriptions/[id]/route.ts` — drop `body.status` from PATCH.
- `web/app/api/transcriptions/[id]/stream/route.ts` — shrink to thin SSE proxy.
- `web/components/detail/use-transcription-stream.ts` — remove abort-marker hack; update `retry()` to call new endpoint.
- `web/components/library/library-view.tsx` — consume `useLibraryAutoRefresh`.
- `web/components/library/transcript-card.tsx` — thin progress bar when `status==='processing'`.
- `web/components/library/table-view.tsx` — thin progress bar when `status==='processing'`.
- `web/lib/prefs.ts` — add `defaultTranslationTarget` field.
- `web/components/settings/defaults-section.tsx` — add select for `defaultTranslationTarget`.

All python commands below run from `api/` via `python -m pytest …`; all web commands from the repository root via `npm --prefix web …`.

---

## Task 1: Add psycopg dependency and DB test scaffolding

**Files:**
- Modify: `api/requirements.txt`
- Modify: `api/tests/conftest.py`

- [ ] **Step 1: Add dependencies**

Open `api/requirements.txt` and append:

```
psycopg[binary]>=3.2
psycopg_pool>=3.2
```

- [ ] **Step 2: Install**

Run: `pip install -r api/requirements.txt`
Expected: installs `psycopg`, `psycopg_pool`.

- [ ] **Step 3: Write conftest scaffolding**

Replace `api/tests/conftest.py` with:

```python
"""Pytest rootdir + shared fixtures for DB-backed tests."""
from __future__ import annotations

import os
import uuid
from typing import Iterator

import pytest


def _db_url() -> str | None:
    return os.getenv("TEST_DATABASE_URL") or os.getenv("DATABASE_URL")


def db_available() -> bool:
    return bool(_db_url())


requires_db = pytest.mark.skipif(not db_available(), reason="DATABASE_URL not set")


@pytest.fixture
def db_url() -> str:
    url = _db_url()
    if not url:
        pytest.skip("DATABASE_URL not set")
    return url


@pytest.fixture
def tx_id() -> Iterator[str]:
    """Yield a fresh transcript id; caller is responsible for creating/cleaning
    rows inside the test body via helpers in tests.db_helpers."""
    yield f"test-{uuid.uuid4().hex[:20]}"
```

- [ ] **Step 4: Create a thin DB helper module for tests**

Create `api/tests/db_helpers.py`:

```python
"""Minimal Postgres helpers used by DB-backed tests. Keeps test setup/teardown
independent of api.db so tests can also exercise api.db itself."""
from __future__ import annotations

import psycopg


def connect(url: str) -> psycopg.Connection:
    return psycopg.connect(url)


def insert_transcript(
    url: str,
    *,
    id: str,
    user_id: str = "local-dev",
    status: str = "pending",
    source_type: str = "upload",
    updated_minus_seconds: int = 0,
) -> None:
    sql = """
        INSERT INTO "Transcript"
          (id, "userId", title, "sourceType", "audioPath", status,
           "asrModel", "requestedAsrModel", translate, diarize,
           "createdAt", "updatedAt")
        VALUES
          (%s, %s, 'test', %s, '', %s,
           'parakeet-1.1b-rnnt-multilingual', 'parakeet-1.1b-rnnt-multilingual',
           false, false,
           NOW(), NOW() - make_interval(secs => %s))
    """
    with connect(url) as conn, conn.cursor() as cur:
        cur.execute(sql, (id, user_id, source_type, status, updated_minus_seconds))
        conn.commit()


def delete_transcript(url: str, id: str) -> None:
    with connect(url) as conn, conn.cursor() as cur:
        cur.execute('DELETE FROM "Transcript" WHERE id=%s', (id,))
        cur.execute('DELETE FROM "Translation" WHERE "transcriptId"=%s', (id,))
        conn.commit()


def fetch_transcript(url: str, id: str) -> dict | None:
    with connect(url) as conn, conn.cursor() as cur:
        cur.execute(
            'SELECT id, status, stage, progress, error, "audioPath", '
            '"updatedAt" FROM "Transcript" WHERE id=%s',
            (id,),
        )
        row = cur.fetchone()
        if not row:
            return None
        cols = [d.name for d in cur.description]
        return dict(zip(cols, row))


def upsert_user(url: str, *, id: str = "local-dev", preferences: dict | None = None) -> None:
    import json
    with connect(url) as conn, conn.cursor() as cur:
        cur.execute(
            'INSERT INTO "User" (id, "createdAt", preferences) VALUES (%s, NOW(), %s) '
            'ON CONFLICT (id) DO UPDATE SET preferences = EXCLUDED.preferences',
            (id, json.dumps(preferences) if preferences is not None else None),
        )
        conn.commit()
```

- [ ] **Step 5: Verify existing tests still pass**

Run: `cd api && python -m pytest -q`
Expected: all existing tests pass, DB-dependent tests (none yet) are skipped if no env var.

- [ ] **Step 6: Commit**

```bash
git add api/requirements.txt api/tests/conftest.py api/tests/db_helpers.py
git commit -m "chore(api): add psycopg dep and DB test fixtures"
```

---

## Task 2: `api/db.py` — connection pool + `claim_pending`

**Files:**
- Create: `api/db.py`
- Create: `api/tests/test_db.py`

- [ ] **Step 1: Write the failing test**

Create `api/tests/test_db.py`:

```python
from __future__ import annotations

import threading
import time

import pytest

from api import db
from .conftest import requires_db
from .db_helpers import delete_transcript, fetch_transcript, insert_transcript


@pytest.fixture(autouse=True)
def _close_pool():
    yield
    db.close_pool()


@requires_db
def test_claim_pending_transitions_row(db_url, tx_id):
    db.init_pool(db_url)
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
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        assert db.claim_pending(tx_id) is False
    finally:
        delete_transcript(db_url, tx_id)
```

Note: `api/db.py`'s public surface deliberately exposes **sync** functions even though callers are async; the worker wraps calls in `asyncio.to_thread`. This keeps the module straightforward and independently testable.

- [ ] **Step 2: Run the test**

Run: `cd api && python -m pytest tests/test_db.py -v`
Expected: ImportError — `api.db` doesn't exist yet.

- [ ] **Step 3: Create `api/db.py`**

```python
"""Narrow Postgres writes used by the background worker.

Sync API by design — callers wrap in ``asyncio.to_thread`` when running under
an event loop. The schema is owned by Prisma (see web/prisma/schema.prisma);
this module only issues UPDATE / SELECT / INSERT by primary key against fields
that already exist there.
"""
from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Any, Iterator

from psycopg_pool import ConnectionPool

_pool: ConnectionPool | None = None


def init_pool(url: str | None = None, *, max_size: int = 10) -> None:
    global _pool
    conninfo = url or os.getenv("DATABASE_URL")
    if not conninfo:
        raise RuntimeError("DATABASE_URL is not set")
    if _pool is not None:
        return
    _pool = ConnectionPool(conninfo=conninfo, max_size=max_size, open=True)


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def _conn() -> Iterator[Any]:
    if _pool is None:
        init_pool()
    assert _pool is not None
    with _pool.connection() as conn:
        yield conn


def claim_pending(id: str) -> bool:
    """Atomic pending → processing transition. Returns True iff this caller
    made the claim."""
    sql = (
        'UPDATE "Transcript" '
        'SET status=%s, stage=%s, progress=%s, error=NULL, "updatedAt"=NOW() '
        'WHERE id=%s AND status=%s '
        'RETURNING id'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("processing", "starting", 0, id, "pending"))
        got = cur.fetchone() is not None
        conn.commit()
        return got
```

- [ ] **Step 4: Run the test (requires DATABASE_URL set)**

Run: `cd api && DATABASE_URL=$DATABASE_URL python -m pytest tests/test_db.py -v`
Expected: all four tests pass. If `DATABASE_URL` is unset, tests are skipped; make sure it's set via `.env` loaded by your shell, or export it.

- [ ] **Step 5: Commit**

```bash
git add api/db.py api/tests/test_db.py
git commit -m "feat(api): add db.claim_pending with atomic transition"
```

---

## Task 3: `api/db.py` — progress, result, done, failed writers

**Files:**
- Modify: `api/db.py`
- Modify: `api/tests/test_db.py`

- [ ] **Step 1: Extend tests**

Append to `api/tests/test_db.py`:

```python
@requires_db
def test_mark_stage(db_url, tx_id):
    db.init_pool(db_url)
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
```

Also append these imports at the top of `test_db.py` if not already there: already covered by the `from api import db` line.

- [ ] **Step 2: Run tests to verify failures**

Run: `cd api && python -m pytest tests/test_db.py -v`
Expected: five new tests fail with `AttributeError: module 'api.db' has no attribute 'mark_stage'` (etc.).

- [ ] **Step 3: Extend `api/db.py`**

Add `import json` to the top-of-file imports (grouped with the other stdlib imports — `os`, `contextlib`, `typing`).

Append the following after `claim_pending`:

```python
def mark_stage(id: str, *, stage: str, progress: int) -> None:
    sql = (
        'UPDATE "Transcript" SET stage=%s, progress=%s, "updatedAt"=NOW() '
        'WHERE id=%s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, (stage, progress, id))
        conn.commit()


def write_result(
    id: str,
    *,
    language: str | None,
    duration_sec: float | None,
    segments: list[dict],
    text: str,
    audio_path: str,
    asr_model: str,
) -> None:
    sql = (
        'UPDATE "Transcript" SET '
        '  language=%s, "durationSec"=%s, segments=%s, text=%s, '
        '  "audioPath"=%s, "asrModel"=%s, "updatedAt"=NOW() '
        'WHERE id=%s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(
            sql,
            (language, duration_sec, json.dumps(segments), text, audio_path, asr_model, id),
        )
        conn.commit()


def mark_asr_fallback(id: str, *, to_model: str) -> None:
    sql = (
        'UPDATE "Transcript" SET "asrModel"=%s, "asrFallback"=true, "updatedAt"=NOW() '
        'WHERE id=%s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, (to_model, id))
        conn.commit()


def write_insight(id: str, *, kind: str, data: Any) -> None:
    """kind in {'big_summary', 'chapters', 'highlights'}.

    ``summaryJson`` is a Prisma ``Json?`` column — pass via ``psycopg.types.json.Json``.
    ``chapters`` and ``highlights`` are Prisma ``String?`` columns storing
    JSON-encoded text — pass via ``json.dumps``.
    """
    from psycopg.types.json import Json
    if kind == "big_summary":
        sql = 'UPDATE "Transcript" SET "summaryJson"=%s, "updatedAt"=NOW() WHERE id=%s'
        value = None if data is None else Json(data)
    elif kind == "chapters":
        sql = 'UPDATE "Transcript" SET chapters=%s, "updatedAt"=NOW() WHERE id=%s'
        value = None if data is None else json.dumps(data)
    elif kind == "highlights":
        sql = 'UPDATE "Transcript" SET highlights=%s, "updatedAt"=NOW() WHERE id=%s'
        value = None if data is None else json.dumps(data)
    else:
        raise ValueError(f"unknown insight kind: {kind}")
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, (value, id))
        conn.commit()


def mark_done(id: str) -> None:
    sql = (
        'UPDATE "Transcript" SET status=%s, progress=100, stage=%s, '
        '"updatedAt"=NOW() WHERE id=%s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("done", "done", id))
        conn.commit()


def mark_failed(id: str, error: str) -> None:
    sql = (
        'UPDATE "Transcript" SET status=%s, error=%s, "updatedAt"=NOW() '
        'WHERE id=%s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("failed", error[:500], id))
        conn.commit()
```

- [ ] **Step 4: Run the tests**

Run: `cd api && python -m pytest tests/test_db.py -v`
Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add api/db.py api/tests/test_db.py
git commit -m "feat(api): add stage/result/done/failed/insight writers"
```

---

## Task 4: `api/db.py` — queries (`list_stuck`, `list_pending`, `fetch_job`, `upsert_translation`)

**Files:**
- Modify: `api/db.py`
- Modify: `api/tests/test_db.py`

- [ ] **Step 1: Write the failing tests**

Append to `api/tests/test_db.py`:

```python
@requires_db
def test_list_pending_returns_ids(db_url):
    db.init_pool(db_url)
    from .db_helpers import insert_transcript, delete_transcript
    ids = [f"test-pending-{i}" for i in range(3)]
    for i in ids:
        insert_transcript(db_url, id=i, status="pending")
    try:
        pending = set(db.list_pending())
        assert set(ids).issubset(pending)
    finally:
        for i in ids:
            delete_transcript(db_url, i)


@requires_db
def test_list_stuck_returns_only_stale_processing(db_url, tx_id):
    db.init_pool(db_url)
    from .db_helpers import insert_transcript, delete_transcript
    stale_id = f"test-stale-{tx_id}"
    fresh_id = f"test-fresh-{tx_id}"
    insert_transcript(db_url, id=stale_id, status="processing", updated_minus_seconds=600)
    insert_transcript(db_url, id=fresh_id, status="processing", updated_minus_seconds=5)
    try:
        stuck = set(db.list_stuck(older_than_sec=300))
        assert stale_id in stuck
        assert fresh_id not in stuck
    finally:
        delete_transcript(db_url, stale_id)
        delete_transcript(db_url, fresh_id)


@requires_db
def test_fetch_job_returns_transcript_and_prefs(db_url, tx_id):
    db.init_pool(db_url)
    from .db_helpers import insert_transcript, delete_transcript, upsert_user
    upsert_user(db_url, id="local-dev", preferences={"defaultTranslationTarget": "en"})
    insert_transcript(db_url, id=tx_id, status="pending")
    try:
        job = db.fetch_job(tx_id)
        assert job is not None
        assert job["id"] == tx_id
        assert job["default_translation_target"] == "en"
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
def test_upsert_translation_insert_then_update(db_url, tx_id):
    db.init_pool(db_url)
    from .db_helpers import insert_transcript, delete_transcript
    insert_transcript(db_url, id=tx_id, status="done")
    try:
        db.upsert_translation(
            transcript_id=tx_id,
            target_lang="en",
            provider="llm",
            source_lang="ru",
            segments=[{"id": 0, "text": "hi"}],
            tldr_short=None, tldr_long=None, key_point_titles=None,
        )
        db.upsert_translation(
            transcript_id=tx_id,
            target_lang="en",
            provider="llm",
            source_lang="ru",
            segments=[{"id": 0, "text": "hello"}],
            tldr_short="short", tldr_long="long", key_point_titles={0: "A"},
        )
        # Verify via direct SQL.
        import psycopg
        with psycopg.connect(db_url) as conn, conn.cursor() as cur:
            cur.execute(
                'SELECT "tldrShort", "tldrLong", "segmentsJson" '
                'FROM "Translation" WHERE "transcriptId"=%s AND "targetLang"=%s',
                (tx_id, "en"),
            )
            row = cur.fetchone()
            assert row[0] == "short"
            assert row[1] == "long"
            assert row[2][0]["text"] == "hello"
    finally:
        delete_transcript(db_url, tx_id)
```

- [ ] **Step 2: Run to verify failure**

Run: `cd api && python -m pytest tests/test_db.py -v`
Expected: new tests fail with AttributeError.

- [ ] **Step 3: Extend `api/db.py`**

Append:

```python
def list_pending() -> list[str]:
    sql = 'SELECT id FROM "Transcript" WHERE status=%s'
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("pending",))
        return [r[0] for r in cur.fetchall()]


def list_stuck(older_than_sec: int = 300) -> list[str]:
    sql = (
        'SELECT id FROM "Transcript" '
        'WHERE status=%s AND "updatedAt" < NOW() - make_interval(secs => %s)'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("processing", older_than_sec))
        return [r[0] for r in cur.fetchall()]


def reset_stuck(older_than_sec: int = 300) -> list[str]:
    """Reset stale processing rows to pending. Returns affected ids."""
    sql = (
        'UPDATE "Transcript" '
        'SET status=%s, "updatedAt"=NOW() '
        'WHERE status=%s AND "updatedAt" < NOW() - make_interval(secs => %s) '
        'RETURNING id'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("pending", "processing", older_than_sec))
        ids = [r[0] for r in cur.fetchall()]
        conn.commit()
        return ids


def fetch_job(id: str) -> dict | None:
    sql = (
        'SELECT t.id, t."userId", t."sourceType", t."sourceUrl", t."sourcePath", '
        '  t.language, t.translate, t.diarize, t."requestedAsrModel", t.status, '
        '  u.preferences '
        'FROM "Transcript" t LEFT JOIN "User" u ON u.id = t."userId" '
        'WHERE t.id = %s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, (id,))
        row = cur.fetchone()
        if not row:
            return None
        (tid, user_id, source_type, source_url, source_path, language,
         translate, diarize, requested_asr_model, status, preferences) = row
        prefs = preferences if isinstance(preferences, dict) else (
            json.loads(preferences) if preferences else {}
        )
        return {
            "id": tid,
            "user_id": user_id,
            "source_type": source_type,
            "source_url": source_url,
            "source_path": source_path,
            "language": language or "multi",
            "translate": bool(translate),
            "diarize": bool(diarize),
            "requested_asr_model": requested_asr_model,
            "status": status,
            "default_translation_target": prefs.get("defaultTranslationTarget") or "en",
        }


def fetch_error(id: str) -> str | None:
    with _conn() as conn, conn.cursor() as cur:
        cur.execute('SELECT error FROM "Transcript" WHERE id=%s', (id,))
        row = cur.fetchone()
        return row[0] if row else None


def fetch_snapshot(id: str) -> dict | None:
    """Current (stage, progress) for use as the first SSE event on subscribe."""
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(
            'SELECT stage, progress FROM "Transcript" WHERE id=%s', (id,)
        )
        row = cur.fetchone()
        if not row:
            return None
        stage, progress = row
        return {
            "type": "progress",
            "stage": stage or "starting",
            "pct": int(progress or 0),
        }


def upsert_translation(
    *,
    transcript_id: str,
    target_lang: str,
    provider: str,
    source_lang: str,
    segments: list[dict] | None,
    tldr_short: str | None,
    tldr_long: str | None,
    key_point_titles: dict[int, str] | None,
) -> None:
    from psycopg.types.json import Json
    sql = (
        'INSERT INTO "Translation" '
        '  (id, "transcriptId", "targetLang", provider, "sourceLang", '
        '   "segmentsJson", "tldrShort", "tldrLong", "keyPointTitles", '
        '   "createdAt", "updatedAt") '
        'VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, NOW(), NOW()) '
        'ON CONFLICT ("transcriptId", "targetLang", provider) DO UPDATE SET '
        '  "sourceLang"=EXCLUDED."sourceLang", '
        '  "segmentsJson"=COALESCE(EXCLUDED."segmentsJson", "Translation"."segmentsJson"), '
        '  "tldrShort"=COALESCE(EXCLUDED."tldrShort", "Translation"."tldrShort"), '
        '  "tldrLong"=COALESCE(EXCLUDED."tldrLong", "Translation"."tldrLong"), '
        '  "keyPointTitles"=COALESCE(EXCLUDED."keyPointTitles", "Translation"."keyPointTitles"), '
        '  "updatedAt"=NOW()'
    )
    import uuid as _uuid
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(
            sql,
            (
                f"tr_{_uuid.uuid4().hex[:22]}",
                transcript_id,
                target_lang,
                provider,
                source_lang,
                Json(segments) if segments is not None else None,
                tldr_short,
                tldr_long,
                Json(key_point_titles) if key_point_titles is not None else None,
            ),
        )
        conn.commit()
```

- [ ] **Step 4: Run tests**

Run: `cd api && python -m pytest tests/test_db.py -v`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add api/db.py api/tests/test_db.py
git commit -m "feat(api): add list/fetch helpers and translation upsert"
```

---

## Task 5: `api/events.py` — in-memory pub/sub

**Files:**
- Create: `api/events.py`
- Create: `api/tests/test_events.py`

- [ ] **Step 1: Write the failing test**

Create `api/tests/test_events.py`:

```python
from __future__ import annotations

import asyncio

import pytest

from api import events


@pytest.mark.asyncio
async def test_publish_fanout_to_all_subscribers():
    bus = events.EventBus()
    q1 = await bus.subscribe("id1")
    q2 = await bus.subscribe("id1")
    await bus.publish("id1", {"type": "progress", "pct": 10})
    e1 = await asyncio.wait_for(q1.get(), timeout=1.0)
    e2 = await asyncio.wait_for(q2.get(), timeout=1.0)
    assert e1 == {"type": "progress", "pct": 10}
    assert e2 == e1


@pytest.mark.asyncio
async def test_publish_no_subscribers_is_noop():
    bus = events.EventBus()
    await bus.publish("ghost", {"type": "progress", "pct": 10})
    q = await bus.subscribe("ghost")
    with pytest.raises(asyncio.TimeoutError):
        await asyncio.wait_for(q.get(), timeout=0.05)


@pytest.mark.asyncio
async def test_close_channel_sends_sentinel():
    bus = events.EventBus()
    q = await bus.subscribe("id1")
    bus.close_channel("id1")
    ev = await asyncio.wait_for(q.get(), timeout=1.0)
    assert ev is None  # sentinel


@pytest.mark.asyncio
async def test_overflow_drops_oldest():
    bus = events.EventBus(maxsize=3)
    q = await bus.subscribe("id1")
    for i in range(5):
        await bus.publish("id1", {"i": i})
    received = []
    while not q.empty():
        received.append(q.get_nowait())
    assert [r["i"] for r in received] == [2, 3, 4]


@pytest.mark.asyncio
async def test_unsubscribe_removes_queue():
    bus = events.EventBus()
    q = await bus.subscribe("id1")
    bus.unsubscribe("id1", q)
    await bus.publish("id1", {"type": "progress"})
    with pytest.raises(asyncio.TimeoutError):
        await asyncio.wait_for(q.get(), timeout=0.05)
```

Add `pytest-asyncio>=0.23` to `api/requirements.txt` if not already present; run `pip install -r api/requirements.txt` to install. (Existing tests run without async fixtures, so this addition is new.)

Also add a `pytest.ini` (if one does not exist in `api/`) so `asyncio_mode` is enabled:

```ini
[pytest]
asyncio_mode = auto
```

Place at `api/pytest.ini`.

- [ ] **Step 2: Run to verify failure**

Run: `cd api && python -m pytest tests/test_events.py -v`
Expected: ImportError for `api.events`.

- [ ] **Step 3: Create `api/events.py`**

```python
"""Per-transcript in-memory pub/sub.

Subscribers receive events as dicts via an ``asyncio.Queue``. ``None`` is the
terminal sentinel sent by ``close_channel``. Queues are bounded — on overflow,
the oldest event is dropped. Subscribers stay responsible for their own
lifecycle: call ``unsubscribe`` when done (e.g., in a ``finally`` block).
"""
from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from typing import Any

log = logging.getLogger(__name__)


class EventBus:
    def __init__(self, maxsize: int = 200) -> None:
        self._subs: dict[str, set[asyncio.Queue[Any]]] = defaultdict(set)
        self._maxsize = maxsize

    async def subscribe(self, id: str) -> asyncio.Queue[Any]:
        q: asyncio.Queue[Any] = asyncio.Queue(maxsize=self._maxsize)
        self._subs[id].add(q)
        return q

    def unsubscribe(self, id: str, q: asyncio.Queue[Any]) -> None:
        self._subs.get(id, set()).discard(q)
        if id in self._subs and not self._subs[id]:
            del self._subs[id]

    async def publish(self, id: str, event: dict) -> None:
        for q in list(self._subs.get(id, ())):
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:
                # Drop oldest, retry once.
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
                try:
                    q.put_nowait(event)
                except asyncio.QueueFull:
                    log.warning("event bus: subscriber still full, dropping id=%s", id)

    def close_channel(self, id: str) -> None:
        for q in list(self._subs.get(id, ())):
            try:
                q.put_nowait(None)
            except asyncio.QueueFull:
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
                try:
                    q.put_nowait(None)
                except asyncio.QueueFull:
                    pass
        self._subs.pop(id, None)


# Module-level singleton used by the FastAPI app.
bus = EventBus()
```

- [ ] **Step 4: Run the tests**

Run: `cd api && python -m pytest tests/test_events.py -v`
Expected: all five pass.

- [ ] **Step 5: Commit**

```bash
git add api/events.py api/tests/test_events.py api/pytest.ini api/requirements.txt
git commit -m "feat(api): add in-memory per-transcript event bus"
```

---

## Task 6: `api/queue.py` — enqueue + consumer pool

**Files:**
- Create: `api/queue.py`
- Create: `api/tests/test_queue.py`

- [ ] **Step 1: Write the failing test**

Create `api/tests/test_queue.py`:

```python
from __future__ import annotations

import asyncio

import pytest

from api import queue as qmod


@pytest.mark.asyncio
async def test_enqueue_and_consume_runs_handler():
    received: list[str] = []
    event = asyncio.Event()

    async def handler(id: str) -> None:
        received.append(id)
        if len(received) == 3:
            event.set()

    pool = qmod.WorkerPool(concurrency=2, handler=handler)
    await pool.start()
    try:
        pool.enqueue("a")
        pool.enqueue("b")
        pool.enqueue("c")
        await asyncio.wait_for(event.wait(), timeout=2.0)
        assert sorted(received) == ["a", "b", "c"]
    finally:
        await pool.stop()


@pytest.mark.asyncio
async def test_concurrency_cap_respected():
    in_flight = 0
    peak = 0
    done = 0
    finished = asyncio.Event()
    lock = asyncio.Lock()

    async def handler(id: str) -> None:
        nonlocal in_flight, peak, done
        async with lock:
            in_flight += 1
            peak = max(peak, in_flight)
        await asyncio.sleep(0.05)
        async with lock:
            in_flight -= 1
            done += 1
            if done == 5:
                finished.set()

    pool = qmod.WorkerPool(concurrency=2, handler=handler)
    await pool.start()
    try:
        for i in range(5):
            pool.enqueue(f"id{i}")
        await asyncio.wait_for(finished.wait(), timeout=3.0)
        assert peak <= 2
    finally:
        await pool.stop()


@pytest.mark.asyncio
async def test_handler_exception_does_not_crash_pool():
    attempts: list[str] = []
    done = asyncio.Event()

    async def handler(id: str) -> None:
        attempts.append(id)
        if id == "a":
            raise RuntimeError("boom")
        if len(attempts) >= 2:
            done.set()

    pool = qmod.WorkerPool(concurrency=1, handler=handler)
    await pool.start()
    try:
        pool.enqueue("a")
        pool.enqueue("b")
        await asyncio.wait_for(done.wait(), timeout=2.0)
    finally:
        await pool.stop()
```

- [ ] **Step 2: Run to verify failure**

Run: `cd api && python -m pytest tests/test_queue.py -v`
Expected: ImportError.

- [ ] **Step 3: Create `api/queue.py`**

```python
"""In-process asyncio queue + worker pool.

Consumers pull transcript ids off the queue and await the handler. Handler
exceptions are caught and logged so one failing job doesn't kill the pool.
Idempotency (double-enqueue of the same id) is the handler's responsibility —
the typical handler does an atomic ``claim_pending`` which no-ops on a
non-pending row.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Awaitable, Callable

log = logging.getLogger(__name__)

Handler = Callable[[str], Awaitable[None]]


class WorkerPool:
    def __init__(self, *, concurrency: int, handler: Handler) -> None:
        self._concurrency = concurrency
        self._handler = handler
        self._queue: asyncio.Queue[str] = asyncio.Queue()
        self._tasks: list[asyncio.Task[None]] = []
        self._stopping = False

    async def start(self) -> None:
        for i in range(self._concurrency):
            self._tasks.append(asyncio.create_task(self._worker(i), name=f"txworker-{i}"))

    def enqueue(self, id: str) -> None:
        if self._stopping:
            log.warning("enqueue after stop: dropping id=%s", id)
            return
        self._queue.put_nowait(id)

    async def stop(self, *, timeout: float = 5.0) -> None:
        self._stopping = True
        for _ in self._tasks:
            self._queue.put_nowait(_STOP_SENTINEL)
        try:
            await asyncio.wait_for(
                asyncio.gather(*self._tasks, return_exceptions=True),
                timeout=timeout,
            )
        except asyncio.TimeoutError:
            for t in self._tasks:
                t.cancel()

    async def _worker(self, idx: int) -> None:
        while True:
            id = await self._queue.get()
            if id is _STOP_SENTINEL:
                return
            try:
                await self._handler(id)
            except Exception:
                log.exception("handler failed id=%s", id)


_STOP_SENTINEL = "__stop__"
```

- [ ] **Step 4: Run the tests**

Run: `cd api && python -m pytest tests/test_queue.py -v`
Expected: all three pass.

- [ ] **Step 5: Commit**

```bash
git add api/queue.py api/tests/test_queue.py
git commit -m "feat(api): add asyncio worker pool with bounded concurrency"
```

---

## Task 7: `api/pipeline.py` — extract `run_job` from `main.py`

**Files:**
- Create: `api/pipeline.py`
- Modify: `api/main.py`

This task is a refactor only — no behavior changes. The translation stages come in Task 8.

- [ ] **Step 1: Create `api/pipeline.py`**

Copy the body of `_pipeline_stream` + `_run_transcribe` + `_emit_insights` + `_upload_audio_with_retries` from `api/main.py` into `api/pipeline.py`, rewritten as async generators that yield raw event dicts (no SSE encoding). Signature:

```python
from __future__ import annotations

import asyncio
import tempfile
import traceback
from pathlib import Path
from typing import AsyncIterator

from . import audio, asr, settings, storage, youtube
from . import insights as insights_mod
from .asr import Segment, TranscriptionResult, Word, segments_from_words
from .asr.parakeet import UnsupportedLanguageError
from .pipeline_transcribe import run_transcribe  # extracted helper below


async def run_job(job: dict) -> AsyncIterator[dict]:
    """Drive download → normalize → transcribe → diarize → upload → insights
    for one transcript. Yields raw event dicts (no SSE framing)."""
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
                youtube.download, source_url, transcript_id, tmp_dir, on_progress=on_progress,
            )
            yield {
                "type": "progress", "stage": "download",
                "pct": int(last_pct["v"]) or 100, "title": title,
                "duration_hint": duration_hint,
            }
        else:
            yield {"type": "progress", "stage": "normalize", "pct": 0}
            ext = storage.source_ext_from_key(source_path)
            local_source = tmp_dir / f"source{ext}"
            await asyncio.to_thread(storage.download_to, source_path, local_source)

        # 2) Normalize.
        wav_path = tmp_dir / f"{transcript_id}.wav"
        await asyncio.to_thread(audio.normalize_to_wav, local_source, wav_path)
        yield {"type": "progress", "stage": "normalize", "pct": 100}

        duration = await asyncio.to_thread(audio.probe_duration, wav_path)
        effective_diarize = do_diarize and backend.supports_diarization

        # 3) Transcribe with Parakeet→Whisper fallback.
        segs, wds, detected_lang, used_backend, fallback = [], [], None, backend, None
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

        # 4) Diarization post-processing.
        segments = list(segs)
        diarize_applied = bool(
            effective_diarize and wds and any(w.speaker for w in wds)
        )
        if diarize_applied:
            yield {"type": "progress", "stage": "diarize", "pct": 0}
            segments = asr.regroup_by_speaker(wds)
            yield {"type": "progress", "stage": "diarize", "pct": 100}

        # 5) Upload normalized WAV.
        upload_err = await asyncio.to_thread(_upload_with_retries, wav_path, transcript_id)
        if upload_err is not None:
            traceback.print_exception(upload_err)
            yield {"type": "warning", "kind": "audio_upload_failed", "message": str(upload_err)}

        # 6) Result + insights.
        text = " ".join(s.text for s in segments if s.text).strip()
        result = TranscriptionResult(
            language=detected_lang, duration_sec=duration,
            segments=segments, text=text,
        )
        yield {
            "type": "result",
            **result.to_dict(),
            "diarization_available": diarize_applied if do_diarize else None,
            "asr_model": used_backend.model_id,
        }
        if settings.INSIGHTS_AUTO and result.segments and result.text:
            async for ev in _emit_insights(result):
                yield ev
    finally:
        tmp.cleanup()


def _upload_with_retries(wav_path: Path, transcript_id: str) -> Exception | None:
    import time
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


async def _emit_insights(result: "TranscriptionResult") -> AsyncIterator[dict]:
    try:
        yield {"type": "insight", "kind": "big_summary", "status": "start"}
        bs = await asyncio.to_thread(insights_mod.big_summary, result.segments)
        if bs is None:
            fb = await asyncio.to_thread(insights_mod.summarize, result.text)
            data = None
            if fb is not None:
                data = {"tldr": fb.summary, "key_points": [], "actions": [], "questions": []}
            yield {"type": "insight", "kind": "big_summary", "status": "done", "data": data}
        else:
            yield {"type": "insight", "kind": "big_summary", "status": "done", "data": bs.model_dump()}
    except Exception as exc:  # noqa: BLE001
        yield {"type": "insight", "kind": "big_summary", "status": "error", "message": str(exc)}

    try:
        yield {"type": "insight", "kind": "chapters", "status": "start"}
        c = await asyncio.to_thread(insights_mod.chapters, result.segments)
        yield {
            "type": "insight", "kind": "chapters", "status": "done",
            "data": [ch.model_dump() for ch in c.chapters] if c else None,
        }
    except Exception as exc:  # noqa: BLE001
        yield {"type": "insight", "kind": "chapters", "status": "error", "message": str(exc)}

    try:
        yield {"type": "insight", "kind": "highlights", "status": "start"}
        h = await asyncio.to_thread(insights_mod.highlights, result.segments)
        yield {
            "type": "insight", "kind": "highlights", "status": "done",
            "data": [x.model_dump() for x in h.highlights] if h else None,
        }
    except Exception as exc:  # noqa: BLE001
        yield {"type": "insight", "kind": "highlights", "status": "error", "message": str(exc)}
```

- [ ] **Step 2: Extract the Parakeet→Whisper fallback into `api/pipeline_transcribe.py`**

Move `_run_transcribe` logic from `main.py` into this file. It's a plain generator — wrap synchronously-called Riva in `asyncio.to_thread`:

```python
# api/pipeline_transcribe.py
from __future__ import annotations

import asyncio
from pathlib import Path
from typing import AsyncIterator

from . import audio, asr, settings
from .asr import Segment, Word, segments_from_words
from .asr.parakeet import UnsupportedLanguageError


async def run_transcribe(
    backend: "asr.ASRBackend",
    wav_path: Path,
    duration: float,
    language: str,
    translate: bool,
    diarize: bool,
) -> AsyncIterator[dict]:
    async def _execute(bk) -> AsyncIterator[dict]:
        segs: list[Segment] = []
        wds: list[Word] = []
        detected: str | None = None

        if bk.supports_word_timestamps and not audio.should_chunk(duration):
            yield {"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1}
            part = await asyncio.to_thread(
                bk.transcribe_path, wav_path,
                language=language, translate=translate,
                diarize=diarize and bk.supports_diarization, offset_sec=0.0,
            )
            detected = part.language
            segs.extend(part.segments)
            for s in part.segments:
                wds.extend(s.words)
            yield {"__collected__": True, "segs": segs, "wds": wds, "detected": detected}
            return

        if bk.supports_word_timestamps and audio.should_chunk(duration):
            total = max(1, int(duration // max(1, settings.CHUNK_MAX_SECONDS)) + 1)
            for i, (chunk_bytes, offset_sec) in enumerate(
                audio.chunk_wav_to_bytes(wav_path)
            ):
                pct = int(10 + min(i, total - 1) / total * 80)
                yield {"type": "progress", "stage": "transcribe", "pct": pct,
                       "chunk": i + 1, "chunks": total}
                part = await asyncio.to_thread(
                    bk.transcribe_bytes, chunk_bytes,
                    language=language, translate=translate,
                    diarize=False, offset_sec=offset_sec,
                )
                if not detected and part.language:
                    detected = part.language
                for s in part.segments:
                    wds.extend(s.words)
            segs = segments_from_words(wds)
            yield {"__collected__": True, "segs": segs, "wds": wds, "detected": detected}
            return

        if audio.should_chunk(duration):
            total = max(1, int(duration // max(1, settings.CHUNK_MAX_SECONDS)) + 1)
            for i, (chunk_bytes, offset_sec) in enumerate(
                audio.chunk_wav_to_bytes(wav_path)
            ):
                pct = int(10 + min(i, total - 1) / total * 80)
                yield {"type": "progress", "stage": "transcribe", "pct": pct,
                       "chunk": i + 1, "chunks": total}
                part = await asyncio.to_thread(
                    bk.transcribe_bytes, chunk_bytes,
                    language=language, translate=translate,
                    diarize=False, offset_sec=offset_sec,
                )
                detected = detected or part.language
                segs.extend(part.segments)
                for s in part.segments:
                    wds.extend(s.words)
            yield {"__collected__": True, "segs": segs, "wds": wds, "detected": detected}
            return

        yield {"type": "progress", "stage": "transcribe", "pct": 20, "chunks": 1}
        part = await asyncio.to_thread(
            bk.transcribe_path, wav_path,
            language=language, translate=translate,
            diarize=False, offset_sec=0.0,
        )
        detected = part.language
        segs.extend(part.segments)
        for s in part.segments:
            wds.extend(s.words)
        yield {"__collected__": True, "segs": segs, "wds": wds, "detected": detected}

    import grpc
    fb_info: dict | None = None
    used_bk = backend
    segs: list = []
    wds: list = []
    detected_lang = None
    try:
        async for ev in _execute(backend):
            if ev.get("__collected__"):
                segs, wds, detected_lang = ev["segs"], ev["wds"], ev["detected"]
            else:
                yield ev
    except UnsupportedLanguageError as err:
        fb_info = {"reason": "unsupported_language", "detail": str(err)}
    except grpc.RpcError as err:
        fb_info = {"reason": "grpc_error",
                   "detail": str(err.details() if hasattr(err, "details") else err)}
    except Exception as err:  # noqa: BLE001
        if backend.model_id == "whisper-large-v3":
            raise
        fb_info = {"reason": "transcribe_error", "detail": str(err)}

    if fb_info is not None:
        fb_backend = asr.get("whisper-large-v3")
        fb_info = {"from": backend.model_id, "to": fb_backend.model_id,
                   **{k: v[:200] if isinstance(v, str) else v for k, v in fb_info.items()}}
        yield {"type": "asr_fallback", **fb_info}
        used_bk = fb_backend
        async for ev in _execute(fb_backend):
            if ev.get("__collected__"):
                segs, wds, detected_lang = ev["segs"], ev["wds"], ev["detected"]
            else:
                yield ev

    yield {
        "__result__": True,
        "segments": segs,
        "words": wds,
        "detected": detected_lang,
        "used_backend": used_bk,
        "fallback": fb_info,
    }
```

Update `api/pipeline.py`'s import to `from .pipeline_transcribe import run_transcribe`.

- [ ] **Step 3: Strip extracted code from `api/main.py`**

In `api/main.py`, remove:
- `_upload_audio_with_retries` (now in `pipeline.py` as `_upload_with_retries`).
- `_run_transcribe` (now in `pipeline_transcribe.py`).
- `_emit_insights` (now in `pipeline.py`).
- `_pipeline_stream` — keep the endpoints calling it for now; we'll replace them in Task 10.

For this task, leave `/transcribe/run` and `/transcribe/youtube` functional by rewriting `_pipeline_stream` to be a thin sync wrapper that iterates `run_job` and SSE-encodes:

```python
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
    from . import pipeline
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
        async for ev in pipeline.run_job(job):
            yield _sse(ev)
        yield _sse({"type": "done"})
    except Exception as exc:  # noqa: BLE001
        import traceback
        traceback.print_exc()
        yield _sse({"type": "error", "message": str(exc)})
```

- [ ] **Step 4: Verify existing tests + smoke check**

Run: `cd api && python -m pytest -q`
Expected: all existing tests pass (no regressions).

Manual: start the backend (`npm run dev`), create a short YouTube transcript end-to-end, verify it still works as today. This confirms the refactor is behavior-preserving.

- [ ] **Step 5: Commit**

```bash
git add api/pipeline.py api/pipeline_transcribe.py api/main.py
git commit -m "refactor(api): extract pipeline.run_job as async generator"
```

---

## Task 8: `api/pipeline.py` — append translation stages

**Files:**
- Modify: `api/pipeline.py`

- [ ] **Step 1: Extend `run_job` with translation**

Replace the insights block in `run_job` (the `if settings.INSIGHTS_AUTO and result.segments and result.text:` block from Task 7) with a version that captures `big_summary` for the translation step, and append the translation block immediately after it. Final form of the tail of `run_job`:

```python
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
        target = job.get("default_translation_target") or None
        if target and result.segments and result.text:
            source_lang = detected_lang or job["language"] or "multi"
            if target != source_lang:
                async for ev in _emit_translation(
                    transcript_id=transcript_id,
                    segments=result.segments,
                    big_summary_data=last_big_summary,
                    source_lang=source_lang,
                    target_lang=target,
                ):
                    yield ev
```

Add `_emit_translation` (keep side effects on DB via `db.upsert_translation`):

```python
async def _emit_translation(
    *,
    transcript_id: str,
    segments,
    big_summary_data,
    source_lang: str,
    target_lang: str,
) -> AsyncIterator[dict]:
    from . import db, translate as translate_mod
    # Segments.
    yield {"type": "progress", "stage": "translate_segments", "pct": 0}
    try:
        seg_dicts = [
            {"id": i, "text": s.text, "start": s.start, "end": s.end}
            for i, s in enumerate(segments)
        ]
        translated_segments = None
        for ev in translate_mod.translate_segments(
            seg_dicts, provider="llm",
            source_lang=source_lang, target_lang=target_lang,
        ):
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
        for ev in translate_mod.translate_insights(
            provider="llm",
            source_lang=source_lang, target_lang=target_lang,
            tldr=tldr,
            tldr_long=big_summary_data.get("tldr_long"),
            key_points=key_points,
        ):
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
```

Note: `api/translate.py`'s `translate_insights` is already defined in `api/translate.py` (referenced in `main.py`). Verify before referencing; if its function signature differs, adjust the call here.

- [ ] **Step 2: Smoke-check existing translate tests**

Run: `cd api && python -m pytest tests/test_translate_end_to_end.py -v`
Expected: existing translation tests still pass (they exercise `translate_segments` directly, unaffected).

- [ ] **Step 3: Commit**

```bash
git add api/pipeline.py
git commit -m "feat(api): background LLM translation as pipeline stage"
```

---

## Task 9: `api/sweeper.py` — periodic sweep task

**Files:**
- Create: `api/sweeper.py`
- Create: `api/tests/test_sweeper.py`

- [ ] **Step 1: Write the failing test**

Create `api/tests/test_sweeper.py`:

```python
from __future__ import annotations

import asyncio

import pytest

from api import sweeper


class FakeDB:
    def __init__(self) -> None:
        self.reset_calls = 0
        self.pending: list[str] = []
        self.reset_returns: list[str] = []

    def reset_stuck(self, older_than_sec: int = 300) -> list[str]:
        self.reset_calls += 1
        out = self.reset_returns
        self.reset_returns = []
        return out

    def list_pending(self) -> list[str]:
        return list(self.pending)


@pytest.mark.asyncio
async def test_sweep_once_enqueues_pending(monkeypatch):
    fake = FakeDB()
    fake.pending = ["a", "b"]
    enqueued: list[str] = []

    s = sweeper.Sweeper(
        db=fake,
        enqueue=lambda id: enqueued.append(id),
        interval_sec=0.05,
        stale_after_sec=300,
    )
    await s.sweep_once()
    assert enqueued == ["a", "b"]
    assert fake.reset_calls == 1


@pytest.mark.asyncio
async def test_sweep_resets_and_enqueues_recovered():
    fake = FakeDB()
    fake.reset_returns = ["stale-1"]
    fake.pending = ["stale-1"]  # after reset, list_pending returns it
    enqueued: list[str] = []

    s = sweeper.Sweeper(
        db=fake,
        enqueue=lambda id: enqueued.append(id),
        interval_sec=0.05,
        stale_after_sec=300,
    )
    await s.sweep_once()
    assert "stale-1" in enqueued


@pytest.mark.asyncio
async def test_start_stop():
    fake = FakeDB()
    fake.pending = []
    s = sweeper.Sweeper(
        db=fake, enqueue=lambda id: None,
        interval_sec=0.05, stale_after_sec=300,
    )
    await s.start()
    await asyncio.sleep(0.15)
    await s.stop()
    assert fake.reset_calls >= 2
```

- [ ] **Step 2: Run to verify failure**

Run: `cd api && python -m pytest tests/test_sweeper.py -v`
Expected: ImportError.

- [ ] **Step 3: Create `api/sweeper.py`**

```python
"""Periodic sweeper for orphaned processing rows and unenqueued pending rows.

Runs at startup (via ``sweep_once``) and then on an interval. Accepts a DB
shim (with ``reset_stuck`` + ``list_pending``) and an ``enqueue`` callback so
it's trivially testable with fakes.
"""
from __future__ import annotations

import asyncio
import logging
from typing import Callable, Protocol

log = logging.getLogger(__name__)


class DBLike(Protocol):
    def reset_stuck(self, older_than_sec: int = ...) -> list[str]: ...
    def list_pending(self) -> list[str]: ...


class Sweeper:
    def __init__(
        self,
        *,
        db: DBLike,
        enqueue: Callable[[str], None],
        interval_sec: float = 30.0,
        stale_after_sec: int = 300,
    ) -> None:
        self._db = db
        self._enqueue = enqueue
        self._interval = interval_sec
        self._stale = stale_after_sec
        self._task: asyncio.Task[None] | None = None
        self._stop = asyncio.Event()

    async def sweep_once(self) -> None:
        try:
            recovered = await asyncio.to_thread(self._db.reset_stuck, self._stale)
            if recovered:
                log.info("sweeper reset %d stale rows: %s", len(recovered), recovered)
            pending = await asyncio.to_thread(self._db.list_pending)
            for id in pending:
                self._enqueue(id)
        except Exception:
            log.exception("sweep failed")

    async def start(self) -> None:
        async def _loop():
            while not self._stop.is_set():
                await self.sweep_once()
                try:
                    await asyncio.wait_for(self._stop.wait(), timeout=self._interval)
                except asyncio.TimeoutError:
                    pass

        self._task = asyncio.create_task(_loop(), name="sweeper")

    async def stop(self, *, timeout: float = 5.0) -> None:
        self._stop.set()
        if self._task:
            try:
                await asyncio.wait_for(self._task, timeout=timeout)
            except asyncio.TimeoutError:
                self._task.cancel()
```

- [ ] **Step 4: Run the tests**

Run: `cd api && python -m pytest tests/test_sweeper.py -v`
Expected: all three pass.

- [ ] **Step 5: Commit**

```bash
git add api/sweeper.py api/tests/test_sweeper.py
git commit -m "feat(api): add periodic sweeper for orphan recovery"
```

---

## Task 10: `api/main.py` — wire worker system; add `/transcribe/enqueue` + `/transcribe/watch`; remove old endpoints

**Files:**
- Modify: `api/main.py`

- [ ] **Step 1: Replace `api/main.py` contents**

Rewrite `api/main.py` to:
1. Remove `/transcribe/run` and `/transcribe/youtube`.
2. Add `/transcribe/enqueue {id}` → 202.
3. Add `/transcribe/watch/{id}` → SSE subscriber.
4. Use FastAPI `lifespan` to start/stop the DB pool, worker pool, and sweeper.

Target file:

```python
"""FastAPI server: background transcription worker + SSE subscriber."""
from __future__ import annotations

import asyncio
import json
import logging
import traceback
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

from . import settings, asr, translators as translators_mod
from . import db as db_mod
from . import events as events_mod
from . import queue as queue_mod
from . import sweeper as sweeper_mod
from . import pipeline as pipeline_mod
from . import audio, storage, youtube
from . import insights as insights_mod
from . import translate as translate_mod
from pathlib import Path
import tempfile
from .llm import health_check as _llm_health

log = logging.getLogger(__name__)


def _sse(event: dict) -> bytes:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n".encode("utf-8")


async def _job_handler(id: str) -> None:
    """Worker handler: claim row, drive pipeline, publish events + persist."""
    claimed = await asyncio.to_thread(db_mod.claim_pending, id)
    if not claimed:
        return
    try:
        job = await asyncio.to_thread(db_mod.fetch_job, id)
        if job is None:
            log.warning("job vanished after claim: id=%s", id)
            return
        # Local throttle state.
        last_pct = {"v": -1}
        last_t = {"v": 0.0}
        last_stage = {"v": ""}
        import time

        async for ev in pipeline_mod.run_job(job):
            await events_mod.bus.publish(id, ev)
            et = ev.get("type")
            if et == "progress":
                stage = ev.get("stage", "")
                pct = int(ev.get("pct", 0))
                now = time.monotonic()
                if (stage != last_stage["v"]
                        or pct - last_pct["v"] >= 5
                        or now - last_t["v"] >= 2.0):
                    await asyncio.to_thread(
                        db_mod.mark_stage, id, stage=stage, progress=pct,
                    )
                    last_pct["v"] = pct
                    last_t["v"] = now
                    last_stage["v"] = stage
            elif et == "asr_fallback":
                await asyncio.to_thread(
                    db_mod.mark_asr_fallback, id, to_model=ev.get("to"),
                )
            elif et == "result":
                await asyncio.to_thread(
                    db_mod.write_result, id,
                    language=ev.get("language"),
                    duration_sec=ev.get("duration_sec"),
                    segments=ev.get("segments") or [],
                    text=ev.get("text") or "",
                    audio_path=storage.audio_key(id),
                    asr_model=ev.get("asr_model") or job["requested_asr_model"],
                )
            elif et == "insight" and ev.get("status") == "done":
                await asyncio.to_thread(
                    db_mod.write_insight, id,
                    kind=ev["kind"], data=ev.get("data"),
                )

        await asyncio.to_thread(db_mod.mark_done, id)
        await events_mod.bus.publish(id, {"type": "done"})
    except Exception as exc:  # noqa: BLE001
        log.exception("job failed id=%s", id)
        msg = str(exc)
        await asyncio.to_thread(db_mod.mark_failed, id, msg)
        await events_mod.bus.publish(id, {"type": "error", "message": msg})
    finally:
        events_mod.bus.close_channel(id)


_worker_pool: queue_mod.WorkerPool | None = None
_sweeper: sweeper_mod.Sweeper | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _worker_pool, _sweeper
    import os
    concurrency = int(os.getenv("WORKER_CONCURRENCY", "2"))
    db_mod.init_pool()
    _worker_pool = queue_mod.WorkerPool(concurrency=concurrency, handler=_job_handler)
    await _worker_pool.start()

    class _DBShim:
        def reset_stuck(self, older_than_sec: int = 300): return db_mod.reset_stuck(older_than_sec)
        def list_pending(self): return db_mod.list_pending()

    _sweeper = sweeper_mod.Sweeper(
        db=_DBShim(),
        enqueue=lambda id: _worker_pool.enqueue(id) if _worker_pool else None,
        interval_sec=30.0,
        stale_after_sec=300,
    )
    await _sweeper.start()
    try:
        yield
    finally:
        if _sweeper: await _sweeper.stop()
        if _worker_pool: await _worker_pool.stop()
        db_mod.close_pool()


app = FastAPI(title="audio-transcriber api", version="0.4.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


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


class EnqueueBody(BaseModel):
    id: str


@app.post("/transcribe/enqueue", status_code=202)
async def transcribe_enqueue(body: EnqueueBody) -> JSONResponse:
    if _worker_pool is None:
        raise HTTPException(status_code=503, detail="worker not ready")
    _worker_pool.enqueue(body.id)
    return JSONResponse({"ok": True}, status_code=202)


@app.get("/transcribe/watch/{id}")
async def transcribe_watch(id: str) -> StreamingResponse:
    async def gen() -> AsyncIterator[bytes]:
        row = await asyncio.to_thread(db_mod.fetch_job, id)
        if row is None:
            yield _sse({"type": "error", "message": "not found"})
            return
        if row["status"] == "done":
            yield _sse({"type": "done"})
            return
        if row["status"] == "failed":
            err = await asyncio.to_thread(db_mod.fetch_error, id)
            yield _sse({"type": "error", "message": err or "failed"})
            return

        # Snapshot: current DB state so the client's progress bar starts accurate.
        snapshot = await asyncio.to_thread(db_mod.fetch_snapshot, id)
        if snapshot:
            yield _sse(snapshot)

        q = await events_mod.bus.subscribe(id)
        try:
            while True:
                ev = await q.get()
                if ev is None:
                    break
                yield _sse(ev)
        finally:
            events_mod.bus.unsubscribe(id, q)

    return StreamingResponse(gen(), media_type="text/event-stream")


class AudioRestoreBody(BaseModel):
    transcript_id: str
    youtube_url: str


@app.post("/audio/restore")
def audio_restore(body: AudioRestoreBody) -> JSONResponse:
    tmp = tempfile.TemporaryDirectory(prefix=f"audiotx_restore_{body.transcript_id}_")
    try:
        tmp_dir = Path(tmp.name)
        source_path, _title, _duration = youtube.download(
            body.youtube_url, body.transcript_id, tmp_dir
        )
        wav_path = tmp_dir / f"{body.transcript_id}.wav"
        audio.normalize_to_wav(source_path, wav_path)
        for attempt in range(3):
            try:
                storage.upload_file(
                    wav_path, storage.audio_key(body.transcript_id),
                    content_type="audio/wav",
                )
                return JSONResponse({"ok": True})
            except Exception as exc:  # noqa: BLE001
                if attempt == 2:
                    raise HTTPException(status_code=502, detail=str(exc)) from exc
                import time
                time.sleep(0.5 * (2**attempt))
        return JSONResponse({"ok": True})
    except Exception as exc:  # noqa: BLE001
        traceback.print_exc()
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    finally:
        tmp.cleanup()


# Retain insights + translate on-demand endpoints verbatim (copy from the
# pre-change file). They are used by the detail view for on-demand regen of
# insights and translation to non-default targets.

class InsightBody(BaseModel):
    transcript_id: str
    segments: list[dict]
    text: str


@app.post("/insights/{kind}")
def regenerate_insight(kind: str, body: InsightBody) -> StreamingResponse:
    if kind not in {"big_summary", "chapters", "highlights"}:
        raise HTTPException(status_code=400, detail="unknown insight kind")

    def gen():
        from .asr import Segment
        try:
            yield _sse({"type": "insight", "kind": kind, "status": "start"})
            segs = [
                Segment(start=float(s["start"]), end=float(s["end"]), text=s["text"])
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


class TranslateSegmentsBody(BaseModel):
    transcript_id: str
    target_lang: str = "en"
    source_lang: str = "multi"
    provider: str = "llm"
    segments: list[dict]


@app.post("/translate/segments")
def translate_segments_route(body: TranslateSegmentsBody) -> StreamingResponse:
    def gen():
        try:
            for ev in translate_mod.translate_segments(
                body.segments, provider=body.provider,
                source_lang=body.source_lang, target_lang=body.target_lang,
            ):
                yield _sse(ev)
            yield _sse({"type": "done"})
        except Exception as exc:  # noqa: BLE001
            yield _sse({"type": "error", "fatal": True, "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")


class TranslateInsightsBody(BaseModel):
    transcript_id: str
    target_lang: str = "en"
    source_lang: str = "multi"
    provider: str = "llm"
    tldr: str
    tldr_long: str | None = None
    key_points: list[dict]


@app.post("/translate/insights")
def translate_insights_route(body: TranslateInsightsBody) -> StreamingResponse:
    def gen():
        try:
            for ev in translate_mod.translate_insights(
                provider=body.provider,
                source_lang=body.source_lang, target_lang=body.target_lang,
                tldr=body.tldr, tldr_long=body.tldr_long,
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
```

Delete all lines related to `/transcribe/run`, `/transcribe/youtube`, `YoutubeBody`, `RunBody`, `_upload_audio_with_retries`, `_run_transcribe`, `_emit_insights`, `_pipeline_stream` that remain from Task 7.

- [ ] **Step 2: Smoke run**

Run: `cd api && uvicorn api.main:app --reload --port 8000 &`
Then: `curl -s http://localhost:8000/health | python -m json.tool`
Expected: JSON with `"ok": true`. Kill the server (`kill %1` or Ctrl-C).

- [ ] **Step 3: Commit**

```bash
git add api/main.py
git commit -m "feat(api): wire worker pool + sweeper; add /enqueue and /watch"
```

---

## Task 11: Integration test — `test_main_background.py`

**Files:**
- Create: `api/tests/test_main_background.py`

- [ ] **Step 1: Write the integration test**

Create `api/tests/test_main_background.py`:

```python
"""End-to-end smoke: enqueue → watch → done, with mocked Riva/yt-dlp/R2.

Exercises the DB claim, worker handler, pub/sub, and watch endpoint.
Requires DATABASE_URL.
"""
from __future__ import annotations

import asyncio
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
        }

    monkeypatch.setattr(pipeline_mod, "run_job", fake_run_job)

    # Import app AFTER patch.
    from api.main import app

    upsert_user(db_url, id="local-dev", preferences={})
    insert_transcript(db_url, id=tx_id, status="pending")

    try:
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
    finally:
        delete_transcript(db_url, tx_id)
```

Add `httpx>=0.27` to `api/requirements.txt` if not already present; install.

- [ ] **Step 2: Run**

Run: `cd api && python -m pytest tests/test_main_background.py -v`
Expected: passes if `DATABASE_URL` is set; skipped otherwise.

- [ ] **Step 3: Commit**

```bash
git add api/tests/test_main_background.py api/requirements.txt
git commit -m "test(api): end-to-end enqueue/watch/done smoke"
```

---

## Task 12: Next.js `POST /api/transcriptions` — fire best-effort enqueue

**Files:**
- Modify: `web/app/api/transcriptions/route.ts`

- [ ] **Step 1: Update the POST handler**

Replace the `POST` function body (from `export async function POST` to its closing brace) to append the enqueue call after the second `prisma.transcript.update`:

```ts
import { API_BASE_URL } from "@/lib/config";

// ...existing imports...

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const body = (await req.json()) as CreateBody;

  if (body.sourceType === "upload" && !body.sourceKey) {
    return NextResponse.json({ error: "sourceKey required for upload" }, { status: 400 });
  }
  if (body.sourceType === "youtube" && !body.sourceUrl) {
    return NextResponse.json({ error: "sourceUrl required for youtube" }, { status: 400 });
  }

  const title =
    body.title?.trim() ||
    body.sourceName?.replace(/\.[^.]+$/, "") ||
    (body.sourceType === "youtube" ? "YouTube transcript" : "Untitled transcript");

  const asrModel = body.asrModel ?? "parakeet-1.1b-rnnt-multilingual";
  const t = await prisma.transcript.create({
    data: {
      userId: user.id,
      folderId: body.folderId ?? null,
      title,
      sourceType: body.sourceType,
      sourceUrl: body.sourceUrl ?? null,
      sourceName: body.sourceName ?? null,
      sourcePath: body.sourceType === "upload" ? body.sourceKey : null,
      audioPath: "",
      language: body.language ?? "multi",
      translate: !!body.translate,
      diarize: !!body.diarize,
      asrModel,
      requestedAsrModel: asrModel,
      status: "pending",
    },
  });

  await prisma.transcript.update({
    where: { id: t.id },
    data: { audioPath: audioKey(t.id) },
  });

  // Fire-and-forget enqueue. Sweep is ground truth.
  fetch(`${API_BASE_URL}/transcribe/enqueue`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: t.id }),
    signal: AbortSignal.timeout(2000),
  }).catch((e) => {
    console.warn("[transcriptions] enqueue failed; sweep will recover", e);
  });

  return NextResponse.json({ id: t.id });
}
```

- [ ] **Step 2: Lint**

Run: `npm --prefix web run lint`
Expected: no new errors in `app/api/transcriptions/route.ts`.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/transcriptions/route.ts
git commit -m "feat(web): fire best-effort enqueue on transcription create"
```

---

## Task 13: Next.js `PATCH /api/transcriptions/[id]` — drop `status` field

**Files:**
- Modify: `web/app/api/transcriptions/[id]/route.ts`

- [ ] **Step 1: Update PATCH to ignore `status`**

Replace the `PatchBody` type and the status-setting block. The new `PatchBody` type drops `status`; delete the `if (typeof body.status === "string") data.status = body.status;` line.

```ts
type PatchBody = {
  title?: string;
  folderId?: string | null;
  segments?: unknown;
  text?: string;
  actionsState?: Record<string, boolean>;
};

export async function PATCH(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const existing = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ error: "not found" }, { status: 404 });

  const body = (await req.json()) as PatchBody;
  const data: Record<string, unknown> = {};
  if (typeof body.title === "string") data.title = body.title.trim() || "Untitled";
  if (body.folderId !== undefined) data.folderId = body.folderId;
  if (body.segments !== undefined) data.segments = JSON.stringify(body.segments);
  if (typeof body.text === "string") data.text = body.text;
  if (body.actionsState !== undefined) {
    if (!isValidActionsState(body.actionsState)) {
      return NextResponse.json({ error: "invalid actionsState" }, { status: 400 });
    }
    data.actionsState = body.actionsState as Prisma.InputJsonValue;
  }

  const updated = await prisma.transcript.update({ where: { id }, data });
  return NextResponse.json({ transcript: updated });
}
```

- [ ] **Step 2: Grep for any remaining PATCH-status callers**

Run: `grep -r "status:" web/components web/app/api --include="*.ts" --include="*.tsx" | grep -i "patch\|prisma" | head`
Expected: no callers set `status` via PATCH on transcriptions.

- [ ] **Step 3: Lint**

Run: `npm --prefix web run lint`
Expected: clean.

- [ ] **Step 4: Commit**

```bash
git add web/app/api/transcriptions/[id]/route.ts
git commit -m "refactor(web): drop status from PATCH /transcriptions/[id]"
```

---

## Task 14: Next.js `/api/transcriptions/[id]/stream` — shrink to thin SSE proxy

**Files:**
- Modify: `web/app/api/transcriptions/[id]/stream/route.ts`

- [ ] **Step 1: Replace the entire file**

```ts
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;

  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    select: { id: true, status: true },
  });
  if (!t) return new Response("not found", { status: 404 });

  if (t.status === "done") {
    return new Response(`data: ${JSON.stringify({ type: "done" })}\n\n`, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  const upstream = await fetch(`${API_BASE_URL}/transcribe/watch/${id}`, {
    headers: { Accept: "text/event-stream" },
    signal: req.signal,
  });

  if (!upstream.ok || !upstream.body) {
    const err = await upstream.text().catch(() => "backend error");
    return new Response(
      `data: ${JSON.stringify({ type: "error", message: err })}\n\n`,
      { status: 200, headers: { "Content-Type": "text/event-stream" } },
    );
  }

  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
```

Deletes roughly 170 lines.

- [ ] **Step 2: Lint**

Run: `npm --prefix web run lint`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/transcriptions/[id]/stream/route.ts
git commit -m "refactor(web): shrink /stream to a thin FastAPI /watch proxy"
```

---

## Task 15: Next.js `/api/transcriptions/[id]/retry` — new endpoint

**Files:**
- Create: `web/app/api/transcriptions/[id]/retry/route.ts`

- [ ] **Step 1: Create the file**

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;

  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    select: { id: true, status: true, requestedAsrModel: true },
  });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (t.status !== "failed") {
    return NextResponse.json({ error: "not in failed state" }, { status: 409 });
  }

  await prisma.transcript.update({
    where: { id },
    data: {
      status: "pending",
      error: null,
      progress: 0,
      stage: null,
      asrModel: t.requestedAsrModel,
      asrFallback: false,
    },
  });

  fetch(`${API_BASE_URL}/transcribe/enqueue`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
    signal: AbortSignal.timeout(2000),
  }).catch((e) => {
    console.warn("[retry] enqueue failed; sweep will recover", e);
  });

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 2: Lint**

Run: `npm --prefix web run lint`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/transcriptions/[id]/retry/route.ts
git commit -m "feat(web): POST /transcriptions/[id]/retry endpoint"
```

---

## Task 16: Client — remove abort-marker hack, update `retry()`

**Files:**
- Modify: `web/components/detail/use-transcription-stream.ts`

- [ ] **Step 1: Delete the abort-marker module scaffolding**

Remove lines ~9–34 entirely (the `TR_ABORT_MARKER` constant and the `window.addEventListener("unhandledrejection", …)` block).

- [ ] **Step 2: Simplify the `useEffect` cleanup**

Inside the `useEffect` body, replace:

```ts
    const controller = new AbortController();
    const abortReason = Object.assign(
      new DOMException("TranscriptRunner cleanup", "AbortError"),
      { [TR_ABORT_MARKER]: true as const },
    );
```

with:

```ts
    const controller = new AbortController();
```

And replace the cleanup `return () => {…}` block:

```ts
    return () => {
      cancelled = true;
      if (reader) {
        reader.cancel().catch(() => {});
      } else {
        controller.abort();
      }
    };
```

- [ ] **Step 3: Update `retry()` to call new endpoint**

Replace the `retry` callback body:

```ts
  const retry = useCallback(async () => {
    try {
      const res = await fetch(`/api/transcriptions/${id}/retry`, { method: "POST" });
      if (!res.ok) {
        setStatus("failed");
        setError(`retry failed (${res.status})`);
        return;
      }
      setStatus("pending");
      setProgress(0);
      setStage("starting");
      setError(null);
      setAsrModel(requestedAsrModel);
      setAsrFallback(false);
      setFallbackReason(null);
      setStreamNonce((n) => n + 1);
    } catch (e) {
      setStatus("failed");
      setError(e instanceof Error ? e.message : "retry failed");
    }
  }, [id, requestedAsrModel]);
```

- [ ] **Step 4: Lint**

Run: `npm --prefix web run lint`
Expected: clean. If eslint complains about `AbortController` unused, ensure it's still referenced in the `fetch` call.

- [ ] **Step 5: Manual smoke**

Start the app locally (`npm run dev`). Create a transcript that will fail (e.g., an invalid YouTube URL). Click **Retry**. Expected: row transitions pending → processing → (eventually) succeeds or fails again cleanly.

- [ ] **Step 6: Commit**

```bash
git add web/components/detail/use-transcription-stream.ts
git commit -m "refactor(web): subscribe-only SSE; retry via server endpoint"
```

---

## Task 17: Client — `useLibraryAutoRefresh` hook + wire into `LibraryView`

**Files:**
- Create: `web/components/library/use-library-auto-refresh.ts`
- Modify: `web/components/library/library-view.tsx`

- [ ] **Step 1: Create the hook**

```ts
// web/components/library/use-library-auto-refresh.ts
"use client";

import { useEffect, useState } from "react";
import type { LibraryTranscript } from "./transcript-card";

export function useLibraryAutoRefresh(
  initial: LibraryTranscript[],
): LibraryTranscript[] {
  const [rows, setRows] = useState(initial);

  useEffect(() => {
    setRows(initial);
  }, [initial]);

  useEffect(() => {
    const anyActive = rows.some(
      (r) => r.status === "pending" || r.status === "processing",
    );
    if (!anyActive) return;

    let cancelled = false;
    let timer: number | null = null;
    let failures = 0;

    const tick = async () => {
      try {
        const res = await fetch("/api/transcriptions", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { transcripts: LibraryTranscript[] };
        if (cancelled) return;
        setRows(json.transcripts);
        failures = 0;
      } catch {
        failures++;
      }
      if (cancelled) return;
      const delay = Math.min(1500 * 2 ** failures, 10_000);
      timer = window.setTimeout(tick, delay);
    };

    timer = window.setTimeout(tick, 1500);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [rows]);

  return rows;
}
```

- [ ] **Step 2: Wire into LibraryView**

Open `web/components/library/library-view.tsx`. Near the top of the `LibraryView` function, replace the local `transcripts` reference with the hook's output:

```tsx
import { useLibraryAutoRefresh } from "./use-library-auto-refresh";

export function LibraryView({
  transcripts: initialTranscripts,
  q, folderId, folderName,
}: {
  transcripts: LibraryTranscript[];
  q: string | undefined;
  folderId: string | undefined;
  folderName: string | null;
}) {
  const transcripts = useLibraryAutoRefresh(initialTranscripts);
  // ...rest unchanged; all references to `transcripts` now read from the hook.
```

Rename the prop destructure from `transcripts` to `transcripts: initialTranscripts` and assign `transcripts` from the hook. Do not rename uses of `transcripts` further down the file.

- [ ] **Step 3: Lint**

Run: `npm --prefix web run lint`
Expected: clean.

- [ ] **Step 4: Manual smoke**

- Open the library, add a new YouTube URL.
- Observe the card appears immediately with `PENDING`, then flips to `PROCESSING`, progress advances, and flips to `DONE` — all without refreshing.
- Confirm polling stops: open DevTools → Network. After the final `done` state, no further `/api/transcriptions` requests should fire.

- [ ] **Step 5: Commit**

```bash
git add web/components/library/use-library-auto-refresh.ts web/components/library/library-view.tsx
git commit -m "feat(web): library auto-refresh while any row is pending/processing"
```

---

## Task 18: Client — progress bar in library card + table row

**Files:**
- Modify: `web/components/library/transcript-card.tsx`
- Modify: `web/components/library/table-view.tsx`

- [ ] **Step 1: Card**

In `transcript-card.tsx`, under the flex row containing `StatusBadge` (around line 96–105), add a thin progress bar that appears only when `item.status === "processing"`:

```tsx
<div className="p-4 flex flex-col gap-2 flex-1">
  <div className="flex items-center gap-2">
    <StatusBadge status={item.status} />
    <span
      className="ml-auto text-[10.5px] font-mono"
      style={{ color: "var(--muted)" }}
    >
      {langTag}
    </span>
  </div>
  {item.status === "processing" ? (
    <div
      className="h-1 w-full overflow-hidden rounded-full"
      style={{ background: "var(--surface-2)" }}
    >
      <div
        className="h-full transition-all duration-300"
        style={{
          width: `${Math.max(2, Math.min(100, item.progress ?? 0))}%`,
          background: "var(--accent)",
        }}
      />
    </div>
  ) : null}
  <div
    className="font-medium text-[14px] truncate"
    style={{ color: "var(--fg)" }}
  >
    {item.title}
  </div>
```

- [ ] **Step 2: Table**

Open `web/components/library/table-view.tsx`. Identify the cell that renders the `StatusBadge`; append a 2-column-inline progress bar cell or a tight under-badge element:

```tsx
{item.status === "processing" ? (
  <div
    className="mt-1 h-0.5 w-16 overflow-hidden rounded-full"
    style={{ background: "var(--surface-2)" }}
  >
    <div
      className="h-full"
      style={{
        width: `${Math.max(2, Math.min(100, item.progress ?? 0))}%`,
        background: "var(--accent)",
      }}
    />
  </div>
) : null}
```

Place it directly below the `<StatusBadge />` node in the same table cell. Do not change any column widths.

- [ ] **Step 3: Lint + visual check**

Run: `npm --prefix web run lint`

Manual: while a transcript is processing, confirm the progress bar visibly advances.

- [ ] **Step 4: Commit**

```bash
git add web/components/library/transcript-card.tsx web/components/library/table-view.tsx
git commit -m "feat(web): inline progress bar in library card + table row"
```

---

## Task 19: Preferences — `defaultTranslationTarget`

**Files:**
- Modify: `web/lib/prefs.ts`
- Modify: `web/components/settings/defaults-section.tsx`

- [ ] **Step 1: Extend the schema**

In `web/lib/prefs.ts`:

```ts
export const PreferencesSchema = z.object({
  schemaVersion: z.literal(1),
  accent: z.enum(["mint", "sage", "amber", "lilac", "coral", "electric"]),
  theme: z.enum(["dark", "light", "system"]),
  density: z.enum(["compact", "comfortable"]),
  defaultAsrModel: z.enum([
    "parakeet-1.1b-rnnt-multilingual",
    "whisper-large-v3",
  ]),
  defaultLanguage: z.string().min(1).max(16),
  defaultDiarize: z.boolean(),
  autoTranslateToEn: z.boolean(),
  translationProvider: z.enum(["llm"]),
  defaultTranslationTarget: z.enum(["none", "en"]).default("en"),
});
```

And add to `DEFAULT_PREFERENCES`:

```ts
export const DEFAULT_PREFERENCES: Preferences = {
  // ...existing fields...
  defaultTranslationTarget: "en",
};
```

Note: we expose a `"none"` option so users can opt out. The worker reads `defaultTranslationTarget === "none"` as "skip background translation".

- [ ] **Step 2: Backend reads the preference**

In `api/db.py::fetch_job`, adjust to honor `"none"`:

```python
target = prefs.get("defaultTranslationTarget")
if target == "none":
    target = None
return {
    # ...
    "default_translation_target": target if target else "en",
}
```

Wait — default to None if explicitly none; default to "en" otherwise. Replace the last line of `fetch_job`'s return dict to:

```python
"default_translation_target": (
    None if target == "none" else (target or "en")
),
```

Update `api/pipeline.py::run_job`'s translation check:

```python
target = job.get("default_translation_target")
if target and result.segments and result.text:
    # ...
```

(Already checks truthiness — `None` skips it. ✓)

- [ ] **Step 3: Settings UI**

In `web/components/settings/defaults-section.tsx`, add a new row (model after the existing Toggle for `autoTranslateToEn`):

```tsx
<Row
  label="Default translation"
  description="Automatically translate transcripts in the background."
>
  <select
    value={prefs.defaultTranslationTarget}
    onChange={(e) => { void patch({ defaultTranslationTarget: e.target.value as "none" | "en" }); }}
    className="rounded-md border px-2 py-1 text-sm"
    style={{ background: "var(--surface)", borderColor: "var(--border)", color: "var(--fg)" }}
  >
    <option value="none">Off</option>
    <option value="en">English</option>
  </select>
</Row>
```

If the existing `Row` component signature differs, match the surrounding toggles (inspect the file first). Do not introduce new styles.

- [ ] **Step 4: Lint**

Run: `npm --prefix web run lint`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add web/lib/prefs.ts web/components/settings/defaults-section.tsx api/db.py
git commit -m "feat: opt-in default translation target in preferences"
```

---

## Task 20: Manual end-to-end smoke test

**Files:** none

- [ ] **Step 1: Start both servers**

Run: `npm run dev` at repo root. Confirm uvicorn + Next.js both come up.

- [ ] **Step 2: Cold boot**

Verify `GET http://localhost:8000/health` returns 200. Check server logs for a single `sweeper` sweep line within 30s.

- [ ] **Step 3: Bulk YouTube test**

- Open the library.
- Add five short (~1 min) YouTube videos in quick succession **without opening the detail view**.
- Observe: the library shows all five as `PENDING`. Within ~2 seconds (worker claim + sweep), up to 2 flip to `PROCESSING` with progress bars. As each finishes, the next starts.
- Wait for all five to reach `DONE`.
- Confirm library progress bars advance and stop polling after completion (DevTools Network).

- [ ] **Step 4: Detail view live updates**

- Start another YouTube upload.
- Click into the detail view while the job is `pending` or early-`processing`.
- Confirm progress bar moves smoothly; transcript + insights appear as events arrive.

- [ ] **Step 5: Restart recovery**

- Start a long YouTube job.
- Kill uvicorn mid-job (Ctrl-C in the api terminal).
- Restart uvicorn (`npm run dev` or direct `uvicorn api.main:app …`).
- Within ~30 seconds (sweep), the orphaned `processing` row resets to `pending` and gets re-queued. Confirm by watching library + backend logs.

- [ ] **Step 6: Translation**

- Ensure Settings → default translation target is `English` and upload a non-English audio.
- Wait for it to finish.
- Open the detail view. The Translation toggle should show translated text **without triggering a new fetch** (Network tab: no call to `/api/translate/segments`).

- [ ] **Step 7: Fix any surfaced issues and commit**

If issues are found, fix inline and add follow-up commits. Then:

```bash
git log --oneline -20
```

Confirm the history reads as expected.
