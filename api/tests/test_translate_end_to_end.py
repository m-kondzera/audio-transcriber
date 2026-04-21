from __future__ import annotations

from api import translators as T
from api.translate import translate_segments
from api.translators.base import TranslateItem


class FakeUpperBackend:
    id = "fake-upper"
    label = "Fake (upper)"
    supported_pairs = [("ru", "en")]

    def translate_batch(self, items, source_lang, target_lang):
        return [TranslateItem(id=it.id, text=it.text.upper()) for it in items]


def test_translate_segments_streams_progress_and_result(monkeypatch):
    T.register(FakeUpperBackend())
    segments = [
        {"id": 1, "text": "one", "start": 0.0, "end": 1.0},
        {"id": 2, "text": "two", "start": 1.0, "end": 2.0},
        {"id": 3, "text": "three", "start": 2.0, "end": 3.0},
    ]
    events = list(translate_segments(
        segments, provider="fake-upper", source_lang="ru", target_lang="en",
    ))

    progress = [e for e in events if e["type"] == "progress"]
    results = [e for e in events if e["type"] == "result"]
    assert len(progress) >= 2                   # at least start + end
    assert progress[0] == {"type": "progress", "done": 0, "total": 3}
    assert progress[-1] == {"type": "progress", "done": 3, "total": 3}
    assert len(results) == 1
    assert [s["text"] for s in results[0]["segments"]] == ["ONE", "TWO", "THREE"]
    # Ensure extra keys pass through.
    assert results[0]["segments"][0]["start"] == 0.0
