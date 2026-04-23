"""Pytest rootdir + shared fixtures for DB-backed tests."""
from __future__ import annotations

import os
import uuid
from pathlib import Path
from typing import Iterator

import pytest
from dotenv import load_dotenv

_ROOT = Path(__file__).resolve().parents[2]
# In dev, the Postgres DATABASE_URL lives in web/.env (Next.js owns it).
# api/.env has the FastAPI-specific keys. Load both (existing env wins).
load_dotenv(_ROOT / "api" / ".env", override=False)
load_dotenv(_ROOT / "web" / ".env", override=False)
load_dotenv(_ROOT / "web" / ".env.local", override=False)


def _db_url() -> str | None:
    return os.getenv("TEST_DATABASE_URL") or os.getenv("DATABASE_URL")


def db_available() -> bool:
    return bool(_db_url())


requires_db = pytest.mark.skipif(not db_available(), reason="DATABASE_URL not set")


@pytest.fixture
def db_url() -> str:
    url = _db_url()
    if not url:
        pytest.skip("DATABASE_URL not set")
    return url


@pytest.fixture
def tx_id() -> Iterator[str]:
    """Yield a fresh transcript id; caller is responsible for creating/cleaning
    rows inside the test body via helpers in tests.db_helpers."""
    yield f"test-{uuid.uuid4().hex[:20]}"
