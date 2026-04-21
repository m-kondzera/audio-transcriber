from __future__ import annotations

from unittest.mock import patch

import pytest

from api.translators.base import BackendError, TranslateItem
from api.translators.llm import LLMBackend


def test_second_attempt_recovers_invalid_json():
    calls = {"n": 0}

    def fake_chat(_self, _prompt, *, strict):  # noqa: ARG001
        calls["n"] += 1
        if calls["n"] == 1:
            return "not json"
        return '{"items":[{"id":1,"text":"translated"}]}'

    backend = LLMBackend()
    with patch.object(LLMBackend, "_chat", fake_chat):
        out = backend.translate_batch(
            [TranslateItem(id=1, text="оригинал")], "ru", "en",
        )
    assert out[0].text == "translated"
    assert out[0].failed is False
    assert calls["n"] == 2


def test_three_total_failures_raises():
    def fake_chat(_self, _prompt, *, strict):  # noqa: ARG001
        return "still not json"

    backend = LLMBackend()
    with patch.object(LLMBackend, "_chat", fake_chat):
        with pytest.raises(BackendError):
            backend.translate_batch(
                [TranslateItem(id=1, text="x")], "ru", "en",
            )


def test_missing_id_marked_failed_keeps_original():
    def fake_chat(_self, _prompt, *, strict):  # noqa: ARG001
        # Returns valid JSON but omits id=2.
        return '{"items":[{"id":1,"text":"one"}]}'

    backend = LLMBackend()
    with patch.object(LLMBackend, "_chat", fake_chat):
        out = backend.translate_batch(
            [
                TranslateItem(id=1, text="один"),
                TranslateItem(id=2, text="два"),
            ],
            "ru",
            "en",
        )
    assert out[0].text == "one"
    assert out[0].failed is False
    assert out[1].text == "два"
    assert out[1].failed is True
