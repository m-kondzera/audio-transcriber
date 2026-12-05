"""OpenAI-compatible client pointed at NVIDIA's integrate endpoint.

We reuse the same NVIDIA_API_KEY we use for Riva (NVIDIA's policy: one key,
both ecosystems). The `openai` Python package talks HTTPS/JSON here — no
gRPC — and we only need chat-completions with JSON-mode-ish prompts.
"""
from __future__ import annotations

import time
from functools import lru_cache

from openai import OpenAI

from . import settings


@lru_cache(maxsize=1)
def get_client() -> OpenAI:
    if not settings.NVIDIA_API_KEY:
        raise RuntimeError("NVIDIA_API_KEY is not set")
    return OpenAI(
        api_key=settings.NVIDIA_API_KEY,
        base_url=settings.LLM_BASE_URL,
        timeout=settings.LLM_TIMEOUT_SEC,
    )


def reasoning_kwargs() -> dict:
    """Extra chat-completion arguments controlling model reasoning."""
    if not settings.LLM_REASONING_EFFORT:
        return {}
    return {"reasoning_effort": settings.LLM_REASONING_EFFORT}


def strip_code_fence(raw: str, *tags: str) -> str:
    """Strip the Markdown code fence some models wrap around output despite
    instructions. ``tags`` are language labels to drop after the fence
    (e.g. ``"json"``, ``"markdown"``). Shared by every LLM-output consumer —
    this used to be copy-pasted three times.
    """
    s = raw.strip()
    if s.startswith("```"):
        s = s.strip("`").lstrip()
        for tag in tags:
            if s.lower().startswith(tag):
                s = s[len(tag):].lstrip(":").lstrip("\n")
                break
    return s.strip()


_HEALTH_CACHE_TTL_SEC = 60.0
_HEALTH_TIMEOUT_SEC = 5.0
_health_cache: tuple[float, bool] | None = None  # (monotonic ts, result)


def health_check() -> bool:
    """Best-effort reachability probe used by the Settings page.

    Calls /models with a short timeout; the result (positive or negative) is
    cached for 60s so a wedged endpoint can neither hang /health nor get
    spammed by it (C-7).
    """
    global _health_cache
    now = time.monotonic()
    if _health_cache is not None and now - _health_cache[0] < _HEALTH_CACHE_TTL_SEC:
        return _health_cache[1]
    try:
        client = get_client()
        client.with_options(timeout=_HEALTH_TIMEOUT_SEC).models.list()
        ok = True
    except Exception:  # noqa: BLE001
        ok = False
    _health_cache = (now, ok)
    return ok
