from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Iterator

from . import translators as T
from .translators.base import BackendError, TranslateItem, TranslationBackend


MAX_BATCH_CHARS = 3500


@dataclass
class BatchProgress:
    done: int
    total: int


def make_batches(items: list[TranslateItem], max_chars: int = MAX_BATCH_CHARS) -> list[list[TranslateItem]]:
    """Pack items into batches under `max_chars`. Never splits an item mid-sentence.

    A single item exceeding `max_chars` goes in its own batch (we do not chunk
    text). Empty items pass through unchanged.
    """
    batches: list[list[TranslateItem]] = []
    current: list[TranslateItem] = []
    current_chars = 0
    for it in items:
        w = len(it.text)
        if current and current_chars + w > max_chars:
            batches.append(current)
            current, current_chars = [], 0
        current.append(it)
        current_chars += w
    if current:
        batches.append(current)
    return batches


def translate_segments(
    segments: Iterable[dict],
    *,
    provider: str,
    source_lang: str,
    target_lang: str,
) -> Iterator[dict]:
    """Yield progress + result events as dicts (SSE serialisation done in main.py).

    Input `segments` are dicts shaped `{id, text}`. Extra keys are preserved on
    the output.
    """
    backend: TranslationBackend = T.get(provider)
    seg_list = list(segments)
    items = [TranslateItem(id=int(s["id"]), text=str(s.get("text", ""))) for s in seg_list]
    batches = make_batches(items)
    total = sum(len(b) for b in batches)

    yield {"type": "progress", "done": 0, "total": total}

    try:
        translated: dict[int, TranslateItem] = {}
        done_count = 0
        for batch in batches:
            result = backend.translate_batch(batch, source_lang, target_lang)
            for r in result:
                translated[r.id] = r
            done_count += len(batch)
            yield {"type": "progress", "done": done_count, "total": total}

        out_segments: list[dict] = []
        for src, item in zip(seg_list, items):
            r = translated.get(item.id)
            if r is None:
                out_segments.append({**src, "text": src.get("text", ""), "failed": True})
            else:
                out_segments.append({**src, "text": r.text, "failed": r.failed})
        yield {"type": "result", "segments": out_segments}
    except BackendError as exc:
        yield {"type": "error", "fatal": True, "message": str(exc)}


def translate_insights(
    *,
    provider: str,
    source_lang: str,
    target_lang: str,
    tldr: str,
    tldr_long: str | None,
    key_points: list[dict],  # [{idx, title}]
) -> Iterator[dict]:
    """Translate tldr + tldr_long + key point titles in a single batch."""
    backend: TranslationBackend = T.get(provider)
    items: list[TranslateItem] = [TranslateItem(id=0, text=tldr)]
    if tldr_long is not None and tldr_long.strip():
        items.append(TranslateItem(id=1, text=tldr_long))
    for kp in key_points:
        items.append(TranslateItem(id=2 + int(kp["idx"]), text=str(kp["title"])))

    yield {"type": "progress", "done": 0, "total": len(items)}
    try:
        results = backend.translate_batch(items, source_lang, target_lang)
    except BackendError as exc:
        yield {"type": "error", "fatal": True, "message": str(exc)}
        return

    by_id = {r.id: r for r in results}
    out_tldr = by_id[0].text if 0 in by_id else tldr
    out_tldr_long: str | None = by_id[1].text if 1 in by_id else tldr_long
    out_titles: list[dict] = []
    for kp in key_points:
        rid = 2 + int(kp["idx"])
        r = by_id.get(rid)
        out_titles.append({
            "idx": int(kp["idx"]),
            "title": r.text if r else str(kp["title"]),
        })

    yield {"type": "progress", "done": len(items), "total": len(items)}
    yield {
        "type": "result",
        "tldr": out_tldr,
        "tldr_long": out_tldr_long,
        "key_point_titles": out_titles,
    }
