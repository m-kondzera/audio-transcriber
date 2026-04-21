from __future__ import annotations

from api import translators as T
from api.translators.base import TranslateItem


def test_catalog_includes_llm_and_riva():
    ids = {b.id for b in T.catalog()}
    assert "llm" in ids
    assert "riva" in ids


def test_get_roundtrip():
    assert T.get("llm").id == "llm"
    assert T.get("riva").id == "riva"


def test_list_providers_hides_riva_by_default(monkeypatch):
    monkeypatch.delenv("RIVA_NMT_ENABLED", raising=False)
    ids = {p["id"] for p in T.list_providers()}
    assert "llm" in ids
    assert "riva" not in ids


def test_list_providers_shows_riva_when_enabled(monkeypatch):
    monkeypatch.setenv("RIVA_NMT_ENABLED", "1")
    ids = {p["id"] for p in T.list_providers()}
    assert "riva" in ids


def test_register_fake_backend():
    class Fake:
        id = "fake-xyz"
        label = "Fake"
        supported_pairs = [("ru", "en")]

        def translate_batch(self, items, source_lang, target_lang):
            return [TranslateItem(id=it.id, text=it.text.upper()) for it in items]

    T.register(Fake())
    assert T.get("fake-xyz").id == "fake-xyz"
    out = T.get("fake-xyz").translate_batch(
        [TranslateItem(id=1, text="hi")], "ru", "en",
    )
    assert out[0].text == "HI"
