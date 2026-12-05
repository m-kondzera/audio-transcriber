from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Iterable, Iterator

from . import translators as T
from .translators.base import BackendError, TranslateItem, TranslationBackend


MAX_BATCH_CHARS = 3500
# Batches are independent LLM round trips; run a few at once. Sequentially
# the translation step dominated the whole job (minutes for a short clip).
BATCH_CONCURRENCY = 4


def _translate_batches(
    backend: TranslationBackend,
    batches: list[list[TranslateItem]],
    source_lang: str,
    target_lang: str,
) -> Iterator[tuple[list[TranslateItem], list[TranslateItem]]]:
    """Yield ``(batch, translated)`` in input order, translating up to
    ``BATCH_CONCURRENCY`` batches at a time."""
    with ThreadPoolExecutor(max_workers=BATCH_CONCURRENCY) as pool:
        results = pool.map(
            lambda b: backend.translate_batch(b, source_lang, target_lang), batches
        )
        yield from zip(batches, results)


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
        for batch, result in _translate_batches(
            backend, batches, source_lang, target_lang
        ):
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
    """Translate tldr + key point titles in size-capped batches; tldr_long
    goes paragraph-by-paragraph so a 10k+ char long summary never rides in a
    single LLM call (truncated output -> invalid JSON -> silently dropped).
    """
    backend: TranslationBackend = T.get(provider)
    items: list[TranslateItem] = [TranslateItem(id=0, text=tldr)]
    for kp in key_points:
        items.append(TranslateItem(id=2 + int(kp["idx"]), text=str(kp["title"])))

    # Blank-line runs collapse to one separator; paragraph order carries ids.
    paragraphs: list[str] = []
    if tldr_long is not None and tldr_long.strip():
        paragraphs = [p for p in re.split(r"\n{2,}", tldr_long.strip()) if p.strip()]
    para_items = [TranslateItem(id=i, text=p) for i, p in enumerate(paragraphs)]

    total = len(items) + len(para_items)
    done = 0
    yield {"type": "progress", "done": 0, "total": total}
    try:
        by_id: dict[int, TranslateItem] = {}
        for batch, result in _translate_batches(
            backend, make_batches(items), source_lang, target_lang
        ):
            for r in result:
                by_id[r.id] = r
            done += len(batch)
            yield {"type": "progress", "done": done, "total": total}

        para_by_id: dict[int, TranslateItem] = {}
        for batch, result in _translate_batches(
            backend, make_batches(para_items), source_lang, target_lang
        ):
            for r in result:
                para_by_id[r.id] = r
            done += len(batch)
            yield {"type": "progress", "done": done, "total": total}
    except BackendError as exc:
        yield {"type": "error", "fatal": True, "message": str(exc)}
        return

    out_tldr = by_id[0].text if 0 in by_id else tldr
    out_tldr_long: str | None = tldr_long
    if para_items:
        # Failed paragraphs already carry their source text.
        out_tldr_long = "\n\n".join(
            para_by_id[i].text if i in para_by_id else p
            for i, p in enumerate(paragraphs)
        )
    out_titles: list[dict] = []
    for kp in key_points:
        rid = 2 + int(kp["idx"])
        r = by_id.get(rid)
        out_titles.append({
            "idx": int(kp["idx"]),
            "title": r.text if r else str(kp["title"]),
        })

    yield {
        "type": "result",
        "tldr": out_tldr,
        "tldr_long": out_tldr_long,
        "key_point_titles": out_titles,
    }
