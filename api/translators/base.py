from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass
class TranslateItem:
    id: int
    text: str
    failed: bool = False


class BackendError(RuntimeError):
    """Raised when a translation backend fails after its internal retries."""


class TranslationBackend(Protocol):
    id: str
    label: str
    # list of (source, target) language codes the backend supports
    supported_pairs: list[tuple[str, str]]

    def translate_batch(
        self,
        items: list[TranslateItem],
        source_lang: str,
        target_lang: str,
    ) -> list[TranslateItem]:
        ...
