"""C-3: region codes (ru-RU) must not defeat the language guards.

Covers normalize_lang itself, the insights language resolution/guard, the
Parakeet wire-language resolution, and the regenerate endpoint passing
language + stored chapters through to long_summary.
"""
from __future__ import annotations

import json

import pytest

from api.lang import normalize_lang
from api.insights import _looks_like_language, _resolve_lang


RUSSIAN_TEXT = (
    "Это подробный разбор доклада о языковых моделях. "
    "Автор объясняет, почему нормализация кодов языков важна для качества. "
) * 10

ENGLISH_TEXT = (
    "This is a detailed walkthrough of the talk about language models. "
    "The author explains why language code normalization matters. "
) * 10


def test_normalize_lang_basic():
    assert normalize_lang("ru-RU") == "ru"
    assert normalize_lang("en-US") == "en"
    assert normalize_lang(" EN ") == "en"
    assert normalize_lang("multi") == "multi"
    assert normalize_lang(None) == ""
    assert normalize_lang("") == ""


def test_resolve_lang_region_code_maps_to_name():
    code, name = _resolve_lang("ru-RU", [])
    assert code == "ru"
    assert name == "Russian"


def test_looks_like_language_guard_fires_for_region_code():
    # An English draft for a ru-RU transcript must fail the guard.
    assert _looks_like_language(ENGLISH_TEXT, "ru-RU") is False
    assert _looks_like_language(RUSSIAN_TEXT, "ru-RU") is True


def test_parakeet_wire_language_resolution():
    riva = pytest.importorskip("riva.client")  # noqa: F841
    from api.asr.parakeet import (
        PARAKEET_LANGUAGES,
        UnsupportedLanguageError,
        _resolve_wire_language,
    )

    # Bare code matches the region-coded catalog — no needless fallback.
    assert _resolve_wire_language("ru", PARAKEET_LANGUAGES) == "ru-RU"
    # Region code passes through unchanged.
    assert _resolve_wire_language("ru-RU", PARAKEET_LANGUAGES) == "ru-RU"
    # Sentinels and empty map to multi.
    assert _resolve_wire_language("multi", PARAKEET_LANGUAGES) == "multi"
    assert _resolve_wire_language("", PARAKEET_LANGUAGES) == "multi"
    # Genuinely unsupported still raises.
    with pytest.raises(UnsupportedLanguageError):
        _resolve_wire_language("ja", PARAKEET_LANGUAGES)


@pytest.mark.asyncio
async def test_regenerate_big_summary_passes_language_and_chapters(monkeypatch):
    from httpx import ASGITransport, AsyncClient

    from api import insights as insights_mod
    from api.insights import BigSummary, ChapterItem, KeyPoint
    from api.main import app

    seen: dict = {}

    def fake_big_summary(segments):
        return BigSummary(
            tldr="Кратко.",
            key_points=[
                KeyPoint(title="a", detail="b", time=0.0),
                KeyPoint(title="c", detail="d", time=1.0),
                KeyPoint(title="e", detail="f", time=2.0),
            ],
            actions=[],
            questions=[],
        )

    def fake_long_summary(segments, chapter_items, language):
        seen["chapters"] = chapter_items
        seen["language"] = language
        return "## Обзор\n\nДлинный текст."

    monkeypatch.setattr(insights_mod, "big_summary", fake_big_summary)
    monkeypatch.setattr(insights_mod, "long_summary", fake_long_summary)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/insights/big_summary",
            json={
                "transcript_id": "t1",
                "segments": [{"start": 0, "end": 2, "text": "привет"}],
                "text": "привет",
                "language": "ru-RU",
                "chapters": [{"title": "Глава 1", "start": 0.0, "end": 2.0}],
            },
        )
        assert r.status_code == 200
        body = r.text

    assert seen["language"] == "ru-RU"
    assert seen["chapters"] == [ChapterItem(title="Глава 1", start=0.0, end=2.0)]
    done = [
        json.loads(line[5:])
        for line in body.splitlines()
        if line.startswith("data:")
    ]
    assert any(
        e.get("status") == "done" and (e.get("data") or {}).get("tldr_long")
        for e in done
    )
