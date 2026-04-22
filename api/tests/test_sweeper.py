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
