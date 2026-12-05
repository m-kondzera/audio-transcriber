"""ASR backend registry.

Import each backend module for its side-effect of calling `register(...)`.
Consumers use `get(model_id)` to fetch a backend and then call
`transcribe_bytes` / `transcribe_path` on it.
"""
from __future__ import annotations

from .base import (
    ASRAuthError,
    ASRBackend,
    Segment,
    TranscriptionResult,
    Word,
    regroup_by_speaker,
    segments_from_words,
)

BACKENDS: dict[str, ASRBackend] = {}


def register(backend: ASRBackend) -> None:
    BACKENDS[backend.model_id] = backend


def get(model_id: str) -> ASRBackend:
    if model_id not in BACKENDS:
        raise KeyError(f"unknown asr model: {model_id!r}; have {list(BACKENDS)}")
    return BACKENDS[model_id]


def ids() -> list[str]:
    return list(BACKENDS.keys())


__all__ = [
    "ASRAuthError",
    "ASRBackend",
    "BACKENDS",
    "Segment",
    "TranscriptionResult",
    "Word",
    "get",
    "ids",
    "register",
    "regroup_by_speaker",
    "segments_from_words",
]

# Import backends at the end so they can rely on the registry being set up.
from . import whisper  # noqa: E402, F401
from . import parakeet  # noqa: E402, F401
