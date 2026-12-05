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
import uuid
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
        # Neon (and most serverless Postgres) closes idle connections aggressively
        # and can suspend compute. Without `check`, the pool hands out dead conns
        # and every query fails with "server closed the connection unexpectedly".
        _pool = ConnectionPool(
            conninfo=conninfo,
            max_size=max_size,
            open=True,
            check=ConnectionPool.check_connection,
            max_idle=300,
        )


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


def touch(id: str) -> None:
    """Heartbeat: refresh ``updatedAt`` on a live processing row so the
    sweeper doesn't mistake a long silent stage (a multi-minute LLM call
    writes nothing) for a stuck job. Guarded on status so a zombie worker
    can't keep a reset row alive."""
    sql = 'UPDATE "Transcript" SET "updatedAt"=NOW() WHERE id=%s AND status=%s'
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, (id, "processing"))
        conn.commit()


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
    # Guarded on status: if the sweeper reset this row to pending (and another
    # worker may have claimed it), the original worker's terminal write must
    # not apply.
    sql = (
        'UPDATE "Transcript" SET status=%s, progress=100, stage=%s, '
        '"updatedAt"=NOW() WHERE id=%s AND status=%s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("done", "done", id, "processing"))
        conn.commit()


def mark_failed(id: str, error: str) -> None:
    # The 500-char cap is a self-imposed log-readability limit; the underlying
    # Prisma ``error String?`` column maps to unbounded Postgres TEXT.
    # Guarded on status for the same reason as mark_done.
    sql = (
        'UPDATE "Transcript" SET status=%s, error=%s, "updatedAt"=NOW() '
        'WHERE id=%s AND status=%s'
    )
    with _conn() as conn, conn.cursor() as cur:
        cur.execute(sql, ("failed", error[:500], id, "processing"))
        conn.commit()


def list_pending() -> list[str]:
    # createdAt ASC so the sweeper re-enqueues in submission order — matters
    # after a long outage where dozens of pending rows pile up.
    sql = (
        'SELECT id FROM "Transcript" '
        'WHERE status=%s ORDER BY "createdAt" ASC'
    )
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
            # "none" is the explicit opt-out; any other value falls back to "en".
            "default_translation_target": (
                None if prefs.get("defaultTranslationTarget") == "none"
                else (prefs.get("defaultTranslationTarget") or "en")
            ),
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
    """Insert or update a Translation row.

    The first upsert for a given (transcript_id, target_lang, provider) triple
    must pass ``segments`` — Prisma's ``Translation.segmentsJson`` is NOT NULL.
    Subsequent upserts (e.g., insights-only follow-up) may pass ``segments=None``;
    the ``COALESCE(EXCLUDED.segmentsJson, "Translation"."segmentsJson")`` clause
    preserves the existing value. Callers that rely on this contract should
    write segments first, then any insight-only follow-ups — matching the
    pipeline's ``_emit_translation`` order.
    """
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
    with _conn() as conn, conn.cursor() as cur:
        if segments is None:
            # Postgres checks NOT NULL on the proposed row before it looks
            # for a conflict, so the INSERT below fails on a NULL
            # segmentsJson even when the row exists — the insights-only
            # follow-up was never persisted. Update the existing row instead;
            # with no row yet, fall through to the INSERT (and its error).
            cur.execute(
                'UPDATE "Translation" SET "sourceLang"=%s, '
                '  "tldrShort"=COALESCE(%s, "tldrShort"), '
                '  "tldrLong"=COALESCE(%s, "tldrLong"), '
                '  "keyPointTitles"=COALESCE(%s::jsonb, "keyPointTitles"), '
                '  "updatedAt"=NOW() '
                'WHERE "transcriptId"=%s AND "targetLang"=%s AND provider=%s',
                (
                    source_lang,
                    tldr_short,
                    tldr_long,
                    Json(key_point_titles) if key_point_titles is not None else None,
                    transcript_id,
                    target_lang,
                    provider,
                ),
            )
            if cur.rowcount:
                conn.commit()
                return
        cur.execute(
            sql,
            (
                f"tr_{uuid.uuid4().hex[:22]}",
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
