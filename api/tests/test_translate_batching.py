from __future__ import annotations

from api import translators as T
from api.translate import MAX_BATCH_CHARS, make_batches, translate_insights
from api.translators.base import TranslateItem


def test_empty_input_returns_no_batches():
    assert make_batches([]) == []


def test_batches_respect_max_chars():
    items = [TranslateItem(id=i, text="x" * 1000) for i in range(10)]
    batches = make_batches(items, max_chars=3500)
    assert all(sum(len(it.text) for it in b) <= 3500 for b in batches)


def test_no_item_is_split_across_batches():
    items = [TranslateItem(id=i, text="x" * 1000) for i in range(10)]
    batches = make_batches(items, max_chars=3500)
    flat = [it.id for b in batches for it in b]
    assert flat == list(range(10))


def test_oversize_item_gets_its_own_batch():
    items = [TranslateItem(id=0, text="y" * (MAX_BATCH_CHARS + 1000))]
    batches = make_batches(items)
    assert len(batches) == 1
    assert batches[0][0].id == 0


def test_sum_of_batches_equals_input():
    items = [TranslateItem(id=i, text="abcdef") for i in range(50)]
    batches = make_batches(items, max_chars=30)
    assert sum(len(b) for b in batches) == 50


class RecordingUpperBackend:
    """Uppercases text and records the size of every translate_batch call."""

    id = "fake-recording"
    label = "Fake (recording)"
    supported_pairs = [("ru", "en")]

    def __init__(self) -> None:
        self.call_chars: list[int] = []

    def translate_batch(self, items, source_lang, target_lang):
        self.call_chars.append(sum(len(it.text) for it in items))
        return [TranslateItem(id=it.id, text=it.text.upper()) for it in items]


def test_translate_insights_batches_long_tldr(monkeypatch):
    # C-5: a >10k-char tldr_long must not go out as one oversized LLM call.
    backend = RecordingUpperBackend()
    T.register(backend)

    paragraphs = [(f"paragraph {i} " + "слово " * 180).strip() for i in range(12)]
    tldr_long = "\n\n".join(paragraphs)
    assert len(tldr_long) > 10_000

    events = list(translate_insights(
        provider="fake-recording",
        source_lang="ru",
        target_lang="en",
        tldr="Кратко о главном.",
        tldr_long=tldr_long,
        key_points=[{"idx": 0, "title": "первый"}, {"idx": 1, "title": "второй"}],
    ))

    # Every LLM call stays under the batch cap (no single item exceeds it here).
    assert len(backend.call_chars) > 1
    assert all(chars <= MAX_BATCH_CHARS for chars in backend.call_chars)

    results = [e for e in events if e["type"] == "result"]
    assert len(results) == 1
    out = results[0]
    assert out["tldr"] == "Кратко о главном.".upper()
    # Paragraph structure survives the round trip.
    assert out["tldr_long"] == "\n\n".join(p.upper() for p in paragraphs)
    assert [t["title"] for t in out["key_point_titles"]] == ["ПЕРВЫЙ", "ВТОРОЙ"]

    progress = [e for e in events if e["type"] == "progress"]
    assert progress[0]["done"] == 0
    assert progress[-1]["done"] == progress[-1]["total"]


def test_translate_insights_without_tldr_long():
    backend = RecordingUpperBackend()
    T.register(backend)

    events = list(translate_insights(
        provider="fake-recording",
        source_lang="ru",
        target_lang="en",
        tldr="Кратко.",
        tldr_long=None,
        key_points=[{"idx": 0, "title": "один"}],
    ))
    results = [e for e in events if e["type"] == "result"]
    assert len(results) == 1
    assert results[0]["tldr"] == "КРАТКО."
    assert results[0]["tldr_long"] is None
