from __future__ import annotations

import asyncio

import pytest

from api import work_queue as qmod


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
