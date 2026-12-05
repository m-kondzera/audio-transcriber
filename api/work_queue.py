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
        self._queue: asyncio.Queue[str | object] = asyncio.Queue()
        self._queued: set[str] = set()
        self._tasks: list[asyncio.Task[None]] = []
        self._stopping = False

    async def start(self) -> None:
        for i in range(self._concurrency):
            self._tasks.append(asyncio.create_task(self._worker(i), name=f"txworker-{i}"))

    def enqueue(self, id: str) -> None:
        if self._stopping:
            log.warning("enqueue after stop: dropping id=%s", id)
            return
        # The sweeper re-enqueues every pending id each tick; without this
        # the queue grows by the whole backlog every 30s while workers are busy.
        if id in self._queued:
            return
        self._queued.add(id)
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
            self._queued.discard(id)
            try:
                await self._handler(str(id))
            except Exception:
                log.exception("handler failed id=%s", id)


# A unique object compared with `is` — a string sentinel would collide with a
# legitimately enqueued id of the same value (and relied on interning).
_STOP_SENTINEL = object()
