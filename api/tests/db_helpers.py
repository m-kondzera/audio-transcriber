"""Minimal Postgres helpers used by DB-backed tests. Keeps test setup/teardown
independent of api.db so tests can also exercise api.db itself."""
from __future__ import annotations

import json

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
    # Translation rows cascade via the FK (schema.prisma Translation.transcriptId
    # onDelete: Cascade), so deleting the Transcript alone is enough.
    with connect(url) as conn, conn.cursor() as cur:
        cur.execute('DELETE FROM "Transcript" WHERE id=%s', (id,))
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
    with connect(url) as conn, conn.cursor() as cur:
        cur.execute(
            'INSERT INTO "User" (id, "createdAt", preferences) VALUES (%s, NOW(), %s) '
            'ON CONFLICT (id) DO UPDATE SET preferences = EXCLUDED.preferences',
            (id, json.dumps(preferences) if preferences is not None else None),
        )
        conn.commit()
