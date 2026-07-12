"""C-7: /health must not do a live LLM round-trip per hit.

health_check() caches its result (positive and negative) for 60s and sends
the probe with a short timeout so a wedged endpoint can't hang the route.
"""
from __future__ import annotations

import pytest

from api import llm


class _FakeModels:
    def __init__(self, owner: "_FakeClient", fail: bool) -> None:
        self._owner = owner
        self._fail = fail

    def list(self):
        self._owner.calls += 1
        if self._fail:
            raise RuntimeError("endpoint down")
        return []


class _FakeClient:
    def __init__(self, fail: bool = False) -> None:
        self.calls = 0
        self.timeouts: list[float] = []
        self._fail = fail

    def with_options(self, *, timeout: float) -> "_FakeClient":
        self.timeouts.append(timeout)
        return self

    @property
    def models(self) -> _FakeModels:
        return _FakeModels(self, self._fail)


@pytest.fixture(autouse=True)
def _reset_cache(monkeypatch):
    monkeypatch.setattr(llm, "_health_cache", None)


def test_result_is_cached_within_ttl(monkeypatch):
    fake = _FakeClient()
    monkeypatch.setattr(llm, "get_client", lambda: fake)

    assert llm.health_check() is True
    assert llm.health_check() is True
    assert fake.calls == 1


def test_negative_result_is_cached_too(monkeypatch):
    fake = _FakeClient(fail=True)
    monkeypatch.setattr(llm, "get_client", lambda: fake)

    assert llm.health_check() is False
    assert llm.health_check() is False
    assert fake.calls == 1


def test_cache_expires_after_ttl(monkeypatch):
    fake = _FakeClient()
    monkeypatch.setattr(llm, "get_client", lambda: fake)

    now = {"v": 1000.0}
    monkeypatch.setattr(llm.time, "monotonic", lambda: now["v"])

    assert llm.health_check() is True
    now["v"] += llm._HEALTH_CACHE_TTL_SEC + 1
    assert llm.health_check() is True
    assert fake.calls == 2


def test_probe_uses_short_timeout(monkeypatch):
    fake = _FakeClient()
    monkeypatch.setattr(llm, "get_client", lambda: fake)

    llm.health_check()
    assert fake.timeouts == [llm._HEALTH_TIMEOUT_SEC]
