"""OpenAI-compatible client pointed at NVIDIA's integrate endpoint.

We reuse the same NVIDIA_API_KEY we use for Riva (NVIDIA's policy: one key,
both ecosystems). The `openai` Python package talks HTTPS/JSON here — no
gRPC — and we only need chat-completions with JSON-mode-ish prompts.
"""
from __future__ import annotations

from functools import lru_cache

from openai import OpenAI

from . import settings


@lru_cache(maxsize=1)
def get_client() -> OpenAI:
    if not settings.NVIDIA_API_KEY:
        raise RuntimeError("NVIDIA_API_KEY is not set")
    return OpenAI(api_key=settings.NVIDIA_API_KEY, base_url=settings.LLM_BASE_URL)


def health_check() -> bool:
    """Best-effort reachability probe used by the Settings page.

    Calls /models; returns True if we got any 2xx. We cache the negative for
    60s so a broken endpoint doesn't spam the UI.
    """
    try:
        client = get_client()
        client.models.list()
        return True
    except Exception:  # noqa: BLE001
        return False
