import json
from unittest.mock import patch

import pytest

from api.asr import Segment
from api import insights


def _segments() -> list[Segment]:
    return [
        Segment(start=0.0, end=60.0, text="Intro chitchat about REM sleep."),
        Segment(start=60.0, end=120.0, text="Dr Shah outlines the three-pass model."),
        Segment(start=120.0, end=180.0, text="Caffeine quarter-life discussion."),
        Segment(start=180.0, end=240.0, text="Practical schedule recommendations."),
    ]


VALID_JSON = json.dumps({
    "tldr": "Sleep researcher Dr Shah explains REM is about memory integration, not dreams. "
            "She proposes a three-pass consolidation model and discusses applied caffeine timing "
            "and why polyphasic sleep fails.",
    "key_points": [
        {"title": "REM is integration", "detail": "Dreams are a byproduct.", "time": 0.0},
        {"title": "Three-pass model", "detail": "Stabilize, integrate, prune.", "time": 60.0},
        {"title": "Caffeine quarter-life", "detail": "Not half-life.", "time": 120.0},
    ],
    "actions": [{"text": "Follow up on fMRI paper"}],
    "questions": ["How did we get REM wrong for forty years?"],
})

INVALID_JSON = json.dumps({"tldr": "", "key_points": []})


def test_big_summary_parses_valid_response():
    with patch.object(insights, "_chat", return_value=VALID_JSON):
        result = insights.big_summary(_segments())
    assert result is not None
    assert len(result.key_points) == 3
    boundaries = {0.0, 60.0, 120.0, 180.0}
    assert all(kp.time in boundaries for kp in result.key_points)


def test_big_summary_retries_then_succeeds():
    calls = {"n": 0}
    def fake(_prompt, *, strict=False):
        calls["n"] += 1
        return INVALID_JSON if calls["n"] == 1 else VALID_JSON
    with patch.object(insights, "_chat", side_effect=fake):
        result = insights.big_summary(_segments())
    assert result is not None
    assert calls["n"] == 2


def test_big_summary_falls_back_after_two_failures():
    with patch.object(insights, "_chat", return_value=INVALID_JSON):
        result = insights.big_summary(_segments())
    assert result is None
