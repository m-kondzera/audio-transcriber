"""Language-code normalization applied at every language boundary.

Backends and the web catalog use region codes (``ru-RU``, ``en-US``) while
the LLM guards, Whisper, and translation targets use bare ISO codes. One
helper, used everywhere a comparison or prompt needs a bare code.
"""
from __future__ import annotations


def normalize_lang(code: str | None) -> str:
    """``"ru-RU"`` -> ``"ru"``, ``" EN "`` -> ``"en"``, ``None`` -> ``""``.

    Sentinels (``multi``, ``auto``, ``und``) pass through lowercased.
    """
    return (code or "").strip().split("-")[0].lower()
