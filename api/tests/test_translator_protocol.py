from __future__ import annotations

from api import translators as T
from api.translators.base import TranslateItem


def test_catalog_includes_llm():
    ids = {b.id for b in T.catalog()}
    assert "llm" in ids


def test_get_roundtrip():
    assert T.get("llm").id == "llm"


def test_list_providers_exposes_llm():
    ids = {p["id"] for p in T.list_providers()}
    assert "llm" in ids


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
