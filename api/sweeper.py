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
