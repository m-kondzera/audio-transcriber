"""Narrow Postgres writes used by the background worker.

Sync API by design — callers wrap in ``asyncio.to_thread`` when running under
an event loop. The schema is owned by Prisma (see web/prisma/schema.prisma);
this module only issues UPDATE / SELECT / INSERT by primary key against fields
that already exist there.
"""
from __future__ import annotations

import json
import os
import threading
from contextlib import contextmanager
from typing import Any, Iterator

import psycopg
from psycopg.types.json import Json
from psycopg_pool import ConnectionPool

_pool: ConnectionPool | None = None
_pool_lock = threading.Lock()


def init_pool(url: str | None = None, *, max_size: int = 10) -> None:
    global _pool
    conninfo = url or os.getenv("DATABASE_URL")
    if not conninfo:
        raise RuntimeError("DATABASE_URL is not set")
    with _pool_lock:
        if _pool is not None:
            return
        _pool = ConnectionPool(conninfo=conninfo, max_size=max_size, open=True)


def close_pool() -> None:
    global _pool
    with _pool_lock:
        if _pool is None:
            return
        pool, _pool = _pool, None
    pool.close()


@contextmanager
def _conn() -> Iterator[psycopg.Connection]:
    with _pool_lock:
        pool = _pool
    if pool is None:
        init_pool()
        with _pool_lock:
            pool = _pool
    if pool is None:
        raise RuntimeError("DATABASE_URL is not set")
    with pool.connection() as conn:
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
    # The 500-char cap is a self-imposed log-readability limit; the underlying
    # Prisma ``error String?`` column maps to unbounded Postgres TEXT.
    sql = (
        'UPDATE "Transcript" SET status=%s, error=%s, "updatedAt"=NOW() '
        'WHERE id=%s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("failed", error[:500], id))
        conn.commit()
