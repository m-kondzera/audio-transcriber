"""S-2: when API_TOKEN is configured, every route except /health requires the
shared-secret header. No DB needed — enqueue without a worker pool returns
503, which proves the request got past the middleware.
"""
from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

from api import settings


@pytest.fixture
def client() -> AsyncClient:
    from api.main import app

    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_missing_token_is_rejected(monkeypatch, client):
    monkeypatch.setattr(settings, "API_TOKEN", "sekret")
    async with client:
        r = await client.post("/transcribe/enqueue", json={"id": "x"})
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_wrong_token_is_rejected(monkeypatch, client):
    monkeypatch.setattr(settings, "API_TOKEN", "sekret")
    async with client:
        r = await client.post(
            "/transcribe/enqueue",
            json={"id": "x"},
            headers={"x-api-token": "wrong"},
        )
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_correct_token_reaches_handler(monkeypatch, client):
    monkeypatch.setattr(settings, "API_TOKEN", "sekret")
    async with client:
        r = await client.post(
            "/transcribe/enqueue",
            json={"id": "x"},
            headers={"x-api-token": "sekret"},
        )
    # No lifespan -> no worker pool -> 503 from the handler itself.
    assert r.status_code == 503


@pytest.mark.asyncio
async def test_no_token_configured_disables_enforcement(monkeypatch, client):
    monkeypatch.setattr(settings, "API_TOKEN", "")
    async with client:
        r = await client.post("/transcribe/enqueue", json={"id": "x"})
    assert r.status_code == 503
