from __future__ import annotations

from . import llm as _llm
from .base import BackendError, TranslateItem, TranslationBackend

_REGISTRY: dict[str, TranslationBackend] = {}


def register(backend: TranslationBackend) -> None:
    _REGISTRY[backend.id] = backend


def get(backend_id: str) -> TranslationBackend:
    try:
        return _REGISTRY[backend_id]
    except KeyError as exc:
        raise BackendError(f"Unknown translation backend: {backend_id}") from exc


def catalog() -> list[TranslationBackend]:
    return list(_REGISTRY.values())


def list_providers() -> list[dict]:
    return [
        {
            "id": b.id,
            "label": b.label,
            "supported_pairs": [{"from": s, "to": t} for (s, t) in b.supported_pairs],
        }
        for b in _REGISTRY.values()
    ]


# Register built-in backends on import.
register(_llm.LLMBackend())

__all__ = [
    "BackendError",
    "TranslateItem",
    "TranslationBackend",
    "register",
    "get",
    "catalog",
    "list_providers",
]
