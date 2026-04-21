from __future__ import annotations

from .base import TranslateItem


class RivaNMTBackend:
    id = "riva"
    label = "NVIDIA Riva NMT (riva-translate-1.6b)"
    # Values are placeholders that match the public NIM function signature.
    function_id = "0778f2eb-b64d-45e7-acae-7dd9b9b35b4d"
    endpoint = "grpc.nvcf.nvidia.com:443"

    supported_pairs: list[tuple[str, str]] = [
        ("en", "de"), ("en", "fr"), ("en", "es"), ("en", "ru"),
        ("de", "en"), ("fr", "en"), ("es", "en"), ("ru", "en"),
    ]

    def translate_batch(
        self,
        items: list[TranslateItem],
        source_lang: str,
        target_lang: str,
    ) -> list[TranslateItem]:
        raise NotImplementedError(
            "Riva NMT backend is stubbed; enable in a future slice via RIVA_NMT_ENABLED=1.",
        )
