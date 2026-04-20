# api/tests/test_big_summary_tldr_long.py
from __future__ import annotations

from unittest.mock import patch

from api.asr import Segment
from api.insights import BigSummary, big_summary


FAKE_RESPONSE = {
    "tldr": "Short summary, three sentences.",
    "tldr_long": (
        "First paragraph of the long summary.\n\n"
        "Second paragraph of the long summary.\n\n"
        "Third paragraph of the long summary."
    ),
    "key_points": [
        {"title": "Intro",   "detail": "Intro detail.",   "time": 0.0},
        {"title": "Middle",  "detail": "Middle detail.",  "time": 10.0},
        {"title": "Closing", "detail": "Closing detail.", "time": 20.0},
    ],
    "actions":   [{"text": "Do X"}],
    "questions": ["What is X?"],
}


def _fake_chat(_prompt: str, *, strict: bool = False) -> str:  # noqa: ARG001
    import json
    return json.dumps(FAKE_RESPONSE)


def _segs() -> list[Segment]:
    return [
        Segment(start=0.0,  end=5.0,  text="Intro text.",   words=[]),
        Segment(start=10.0, end=15.0, text="Middle text.",  words=[]),
        Segment(start=20.0, end=25.0, text="Closing text.", words=[]),
    ]


def test_big_summary_includes_tldr_long():
    with patch("api.insights._chat", _fake_chat):
        out: BigSummary | None = big_summary(_segs())
    assert out is not None
    assert out.tldr_long is not None
    assert out.tldr_long.count("\n\n") == 2


def test_legacy_big_summary_without_tldr_long_still_parses():
    legacy = {**FAKE_RESPONSE}
    legacy.pop("tldr_long")
    def _chat(_p: str, *, strict: bool = False) -> str:  # noqa: ARG001
        import json
        return json.dumps(legacy)
    with patch("api.insights._chat", _chat):
        out = big_summary(_segs())
    assert out is not None
    assert out.tldr_long is None
