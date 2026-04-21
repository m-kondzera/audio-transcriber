from __future__ import annotations

from api import translators as T
from api.translate import translate_segments
from api.translators.base import TranslateItem


class _Echo:
    id = "fake-echo"
    label = "Echo"
    supported_pairs = [("ru", "en")]

    def translate_batch(self, items, source_lang, target_lang):
        return [TranslateItem(id=it.id, text=it.text + "!") for it in items]


def test_multiple_sequential_runs_return_same_shape():
    T.register(_Echo())
    segs = [{"id": i, "text": f"t{i}", "start": 0, "end": 1} for i in range(3)]
    first = list(translate_segments(segs, provider="fake-echo", source_lang="ru", target_lang="en"))
    second = list(translate_segments(segs, provider="fake-echo", source_lang="ru", target_lang="en"))
    assert [e["type"] for e in first] == [e["type"] for e in second]
    r1 = [e for e in first if e["type"] == "result"][0]
    r2 = [e for e in second if e["type"] == "result"][0]
    assert [s["text"] for s in r1["segments"]] == [s["text"] for s in r2["segments"]]
    assert all(s["text"].endswith("!") for s in r1["segments"])
