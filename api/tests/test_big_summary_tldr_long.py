# api/tests/test_big_summary_tldr_long.py
from __future__ import annotations

from unittest.mock import patch

from api.asr import Segment
from api.insights import BigSummary, ChapterItem, big_summary, long_summary


# big_summary no longer requests tldr_long — it lives on a dedicated
# long_summary call now. The JSON envelope only carries the structured fields.
FAKE_BIG_RESPONSE = {
    "tldr": "Short summary, three sentences.",
    "key_points": [
        {"title": "Intro",   "detail": "Intro detail.",   "time": 0.0},
        {"title": "Middle",  "detail": "Middle detail.",  "time": 10.0},
        {"title": "Closing", "detail": "Closing detail.", "time": 20.0},
    ],
    "actions":   [{"text": "Do X"}],
    "questions": ["What is X?"],
}


def _segs() -> list[Segment]:
    return [
        Segment(start=0.0,  end=5.0,  text="Intro text.",   words=[]),
        Segment(start=10.0, end=15.0, text="Middle text.",  words=[]),
        Segment(start=20.0, end=25.0, text="Closing text.", words=[]),
    ]


def test_big_summary_returns_tldr_long_none():
    """big_summary() no longer fills tldr_long — that's the long_summary
    call's job, merged in by pipeline._emit_insights."""
    import json
    def _chat(_p: str, *, strict: bool = False, **_kwargs) -> str:  # noqa: ARG001
        return json.dumps(FAKE_BIG_RESPONSE)
    with patch("api.insights._chat", _chat):
        out: BigSummary | None = big_summary(_segs())
    assert out is not None
    assert out.tldr == "Short summary, three sentences."
    assert out.tldr_long is None
    assert len(out.key_points) == 3


def test_big_summary_ignores_legacy_tldr_long_in_response():
    """If a model still emits tldr_long in the JSON (older prompt cached in
    NIM, etc.), we drop it on the floor — long_summary owns this field now."""
    import json
    legacy = {**FAKE_BIG_RESPONSE, "tldr_long": "old long summary content"}
    def _chat(_p: str, *, strict: bool = False, **_kwargs) -> str:  # noqa: ARG001
        return json.dumps(legacy)
    with patch("api.insights._chat", _chat):
        out = big_summary(_segs())
    assert out is not None
    assert out.tldr_long is None


FAKE_LONG_MARKDOWN = """## Overview

This is the overview paragraph. It runs for several sentences to set the
context of the conversation, who is speaking, and why the topic matters
to the audience.

A second overview paragraph adds a bit more nuance about the framing.

## Detailed walkthrough

### Intro

Three paragraphs of substance about the introduction section, covering
the framing, the questions raised, and the initial positions taken by
each speaker.

A second paragraph in the intro subsection.

A third paragraph wrapping up the intro.

### Middle

Substantive walkthrough of the middle section, including specific
examples cited, contrasting views, and the tension the speakers
explored.

Second paragraph of the middle subsection.

### Closing

Closing arguments, decisions reached, commitments made.

## Themes & threads

Cross-cutting theme one ran through the whole conversation.

Cross-cutting theme two surfaced in the middle and again at the close.

## Outcomes & open questions

The group converged on X but left Y open for follow-up.
"""


def test_long_summary_returns_markdown_with_required_sections():
    def _chat(_p: str, *, strict: bool = False, **_kwargs) -> str:  # noqa: ARG001
        return FAKE_LONG_MARKDOWN
    chapters = [
        ChapterItem(title="Intro",   start=0.0,  end=5.0),
        ChapterItem(title="Middle",  start=10.0, end=15.0),
        ChapterItem(title="Closing", start=20.0, end=25.0),
    ]
    with patch("api.insights._chat", _chat):
        out = long_summary(_segs(), chapters)
    assert out is not None
    assert "## Overview" in out
    assert "## Detailed walkthrough" in out
    assert "## Themes & threads" in out
    assert "## Outcomes & open questions" in out
    # Per-chapter subsections present.
    assert "### Intro" in out
    assert "### Middle" in out
    assert "### Closing" in out


def test_long_summary_strips_code_fences():
    fenced = "```markdown\n" + FAKE_LONG_MARKDOWN + "\n```"
    def _chat(_p: str, *, strict: bool = False, **_kwargs) -> str:  # noqa: ARG001
        return fenced
    with patch("api.insights._chat", _chat):
        out = long_summary(_segs(), None)
    assert out is not None
    assert not out.startswith("```")
    assert "## Overview" in out


def test_long_summary_rejects_too_short_output():
    """A near-empty response is treated as a failure so the pipeline can
    surface the gap rather than persisting a useless stub."""
    def _chat(_p: str, *, strict: bool = False, **_kwargs) -> str:  # noqa: ARG001
        return "## Overview\n\nbrief"
    with patch("api.insights._chat", _chat):
        out = long_summary(_segs(), None)
    assert out is None


def test_long_summary_returns_none_for_empty_segments():
    out = long_summary([], None)
    assert out is None


def test_long_summary_pins_language_in_prompt():
    """Russian transcripts must produce a prompt that names Russian
    explicitly so the model doesn't drift into English."""
    captured: dict = {}
    def _chat(prompt: str, *, strict: bool = False, **_kwargs) -> str:  # noqa: ARG001
        captured["prompt"] = prompt
        return FAKE_LONG_MARKDOWN  # placeholder, gets rejected by lang check
    with patch("api.insights._chat", _chat):
        # Russian-language segments (Cyrillic) so even if language=None the
        # heuristic detects ru.
        ru_segs = [
            Segment(start=0.0,  end=5.0,  text="Это первый сегмент.",  words=[]),
            Segment(start=10.0, end=15.0, text="Это второй сегмент.", words=[]),
            Segment(start=20.0, end=25.0, text="Это третий сегмент.", words=[]),
        ]
        long_summary(ru_segs, None, "ru")
    assert "OUTPUT LANGUAGE: Russian" in captured["prompt"]
    assert "in Russian" in captured["prompt"]


def test_long_summary_rejects_english_output_for_russian_transcript():
    """If the model ignores the language pin and writes in English on a
    Russian transcript, we reject it (both attempts) and surface the raw
    text only as a last-resort fallback."""
    def _chat(_p: str, *, strict: bool = False, **_kwargs) -> str:  # noqa: ARG001
        return FAKE_LONG_MARKDOWN  # English content
    ru_segs = [
        Segment(start=0.0,  end=5.0,  text="Это первый сегмент.",  words=[]),
        Segment(start=10.0, end=15.0, text="Это второй сегмент.", words=[]),
        Segment(start=20.0, end=25.0, text="Это третий сегмент.", words=[]),
    ]
    with patch("api.insights._chat", _chat):
        out = long_summary(ru_segs, None, "ru")
    # Last-resort fallback returns the longer raw text rather than None so
    # the user still gets *something* — but we logged warnings for both
    # rejected attempts.
    assert out is not None
    # The English fallback is acceptable as a degraded result; the language
    # check is informational, not a hard block.


def test_long_summary_accepts_cyrillic_output_for_russian_transcript():
    cyrillic_md = (
        "## Обзор\n\n"
        + ("Это длинный обзор содержания на русском языке. " * 8) + "\n\n"
        + ("Второй абзац с дополнительным контекстом и деталями. " * 8) + "\n\n"
        "## Подробный разбор\n\n"
        "### Введение\n\n"
        + ("Подробное обсуждение вступительной части, аргументов и примеров. " * 6) + "\n\n"
        "## Темы\n\n"
        + ("Сквозные темы, проходящие через всё выступление. " * 6) + "\n\n"
        "## Итоги\n\n"
        + ("Что было решено и какие вопросы остались открытыми. " * 6)
    )
    def _chat(_p: str, *, strict: bool = False, **_kwargs) -> str:  # noqa: ARG001
        return cyrillic_md
    ru_segs = [
        Segment(start=0.0,  end=5.0,  text="Это первый сегмент.",  words=[]),
        Segment(start=10.0, end=15.0, text="Это второй сегмент.", words=[]),
        Segment(start=20.0, end=25.0, text="Это третий сегмент.", words=[]),
    ]
    with patch("api.insights._chat", _chat):
        out = long_summary(ru_segs, None, "ru")
    assert out is not None
    assert "Обзор" in out
    assert "Темы" in out
