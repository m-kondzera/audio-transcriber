"""Narrow Postgres writes used by the background worker.

Sync API by design — callers wrap in ``asyncio.to_thread`` when running under
an event loop. The schema is owned by Prisma (see web/prisma/schema.prisma);
this module only issues UPDATE / SELECT / INSERT by primary key against fields
that already exist there.
"""
from __future__ import annotations

import os
import threading
from contextlib import contextmanager
from typing import Iterator

import psycopg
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
