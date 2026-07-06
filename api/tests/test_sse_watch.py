"""C-2: the watch endpoint must terminate for jobs that finished before (or
while) the client subscribed, and emit keepalives on idle streams.
"""
from __future__ import annotations

import asyncio

import pytest
from httpx import ASGITransport, AsyncClient

from api import db
from .conftest import requires_db
from .db_helpers import delete_transcript, insert_transcript, upsert_user


@pytest.fixture(autouse=True)
def _close_pool():
    yield
    db.close_pool()


@requires_db
@pytest.mark.asyncio
async def test_watch_finished_job_terminates(db_url, tx_id):
    """Late subscribe on a job whose channel is long gone: the stream must
    emit `done` and close instead of blocking on a sentinel that will never
    arrive."""
    from api.main import app

    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="done")
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            async def read_events() -> list[str]:
                lines = []
                async with client.stream("GET", f"/transcribe/watch/{tx_id}") as s:
                    async for line in s.aiter_lines():
                        if line.strip():
                            lines.append(line)
                return lines

            lines = await asyncio.wait_for(read_events(), timeout=5.0)
        assert any('"done"' in l for l in lines)
    finally:
        delete_transcript(db_url, tx_id)


@requires_db
@pytest.mark.asyncio
async def test_watch_idle_stream_emits_keepalives(monkeypatch, db_url, tx_id):
    """No events for several keepalive intervals -> comment lines appear.
    (ASGITransport buffers until the stream closes, so we end the stream via
    the bus and inspect the collected output.)"""
    from api import events as events_mod
    from api import main as main_mod
    from api.main import app

    monkeypatch.setattr(main_mod, "KEEPALIVE_INTERVAL_SEC", 0.05)

    db.init_pool(db_url)
    upsert_user(db_url)
    insert_transcript(db_url, id=tx_id, status="processing")
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            async def read_all() -> list[str]:
                lines = []
                async with client.stream("GET", f"/transcribe/watch/{tx_id}") as s:
                    async for line in s.aiter_lines():
                        if line.strip():
                            lines.append(line)
                return lines

            async def finish_later() -> None:
                # Long enough to cover the generator's initial DB roundtrips
                # (remote Postgres) plus several keepalive intervals of idle.
                await asyncio.sleep(2.0)
                await events_mod.bus.publish(tx_id, {"type": "done"})
                events_mod.bus.close_channel(tx_id)

            lines, _ = await asyncio.wait_for(
                asyncio.gather(read_all(), finish_later()), timeout=15.0
            )
        assert any(l.startswith(": keepalive") for l in lines)
        assert any('"done"' in l for l in lines)
    finally:
        delete_transcript(db_url, tx_id)
