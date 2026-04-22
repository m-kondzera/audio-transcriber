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
