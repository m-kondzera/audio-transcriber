"""Per-transcript in-memory pub/sub.

Subscribers receive events as dicts via an ``asyncio.Queue``. ``None`` is the
terminal sentinel sent by ``close_channel``. Queues are bounded — on overflow,
the oldest event is dropped. Subscribers stay responsible for their own
lifecycle: call ``unsubscribe`` when done (e.g., in a ``finally`` block).
"""
from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from typing import Any

log = logging.getLogger(__name__)


class EventBus:
    def __init__(self, maxsize: int = 200) -> None:
        self._subs: dict[str, set[asyncio.Queue[Any]]] = defaultdict(set)
        self._maxsize = maxsize

    async def subscribe(self, id: str) -> asyncio.Queue[Any]:
        q: asyncio.Queue[Any] = asyncio.Queue(maxsize=self._maxsize)
        self._subs[id].add(q)
        return q

    def unsubscribe(self, id: str, q: asyncio.Queue[Any]) -> None:
        self._subs.get(id, set()).discard(q)
        if id in self._subs and not self._subs[id]:
            del self._subs[id]

    async def publish(self, id: str, event: dict) -> None:
        for q in list(self._subs.get(id, ())):
            try:
                q.put_nowait(event)
            except asyncio.QueueFull:
                # Drop oldest, retry once.
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
                try:
                    q.put_nowait(event)
                except asyncio.QueueFull:
                    log.warning("event bus: subscriber still full, dropping id=%s", id)

    def close_channel(self, id: str) -> None:
        for q in list(self._subs.get(id, ())):
            try:
                q.put_nowait(None)
            except asyncio.QueueFull:
                try:
                    q.get_nowait()
                except asyncio.QueueEmpty:
                    pass
                try:
                    q.put_nowait(None)
                except asyncio.QueueFull:
                    pass
        self._subs.pop(id, None)


# Module-level singleton used by the FastAPI app.
bus = EventBus()
