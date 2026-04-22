from __future__ import annotations

import asyncio

import pytest

from api import events


@pytest.mark.asyncio
async def test_publish_fanout_to_all_subscribers():
    bus = events.EventBus()
    q1 = await bus.subscribe("id1")
    q2 = await bus.subscribe("id1")
    await bus.publish("id1", {"type": "progress", "pct": 10})
    e1 = await asyncio.wait_for(q1.get(), timeout=1.0)
    e2 = await asyncio.wait_for(q2.get(), timeout=1.0)
    assert e1 == {"type": "progress", "pct": 10}
    assert e2 == e1


@pytest.mark.asyncio
async def test_publish_no_subscribers_is_noop():
    bus = events.EventBus()
    await bus.publish("ghost", {"type": "progress", "pct": 10})
    q = await bus.subscribe("ghost")
    with pytest.raises(asyncio.TimeoutError):
        await asyncio.wait_for(q.get(), timeout=0.05)


@pytest.mark.asyncio
async def test_close_channel_sends_sentinel():
    bus = events.EventBus()
    q = await bus.subscribe("id1")
    bus.close_channel("id1")
    ev = await asyncio.wait_for(q.get(), timeout=1.0)
    assert ev is None  # sentinel


@pytest.mark.asyncio
async def test_overflow_drops_oldest():
    bus = events.EventBus(maxsize=3)
    q = await bus.subscribe("id1")
    for i in range(5):
        await bus.publish("id1", {"i": i})
    received = []
    while not q.empty():
        received.append(q.get_nowait())
    assert [r["i"] for r in received] == [2, 3, 4]


@pytest.mark.asyncio
async def test_unsubscribe_removes_queue():
    bus = events.EventBus()
    q = await bus.subscribe("id1")
    bus.unsubscribe("id1", q)
    await bus.publish("id1", {"type": "progress"})
    with pytest.raises(asyncio.TimeoutError):
        await asyncio.wait_for(q.get(), timeout=0.05)
