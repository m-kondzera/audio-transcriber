"""Pytest rootdir + shared fixtures for DB-backed tests."""
from __future__ import annotations

import os
import uuid
from pathlib import Path
from typing import Iterator

import pytest
from dotenv import load_dotenv

# Load env from the project root the same way api/settings.py does, so
# DATABASE_URL is available to tests without the caller having to export it.
_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(_ROOT / ".env", override=False)
load_dotenv(_ROOT / ".env.local", override=False)
load_dotenv(_ROOT / "api" / ".env", override=True)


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
