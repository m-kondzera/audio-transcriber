"""Summary, chapters, and highlights over a finished transcript.

Each function is a standalone LLM call that returns Pydantic-validated output.
On the first validation failure we retry once with a strict "reply in exactly
this JSON shape" instruction; a second failure surfaces as None.
"""
from __future__ import annotations

import json
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from . import settings
from .asr import Segment
from .llm import get_client


class SummaryResult(BaseModel):
    summary: str = Field(min_length=1)


def _chat(prompt: str, *, strict: bool = False) -> str:
    system = (
        "You produce compact, factual output. Respond ONLY with the requested "
        "JSON. Do not include prose outside the JSON."
    )
    if strict:
        system += " Your previous response was invalid. Return EXACTLY the JSON shape specified; no extra keys; no markdown fences."
    client = get_client()
    resp = client.chat.completions.create(
        model=settings.LLM_MODEL,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        temperature=0.2,
        response_format={"type": "json_object"},
    )
    return resp.choices[0].message.content or ""


def _parse_json(raw: str) -> Any:
    # Strip fenced code blocks defensively.
    s = raw.strip()
    if s.startswith("```"):
        s = s.strip("`")
        # after strip, leading "json\n" may remain
        if s.lower().startswith("json"):
            s = s[4:].lstrip(":").lstrip("\n")
    return json.loads(s)


def summarize(text: str) -> SummaryResult | None:
    prompt = (
        "Summarize the following transcript in ONE paragraph of 3 to 6 sentences. "
        "Match the source language. Do not editorialize.\n\n"
        'Respond as JSON: {"summary": "<one paragraph>"}\n\n'
        "---\nTranscript:\n"
        + text
    )
    for attempt in (False, True):
        raw = _chat(prompt, strict=attempt)
        try:
            return SummaryResult.model_validate(_parse_json(raw))
        except (ValidationError, ValueError, json.JSONDecodeError):
            continue
    return None


SNAP_TOL = 0.5


def _snap_to_boundary(t: float, boundaries: list[float], tol: float = SNAP_TOL) -> float | None:
    """Return the closest boundary within `tol`, else None."""
    if not boundaries:
        return None
    best = min(boundaries, key=lambda b: abs(b - t))
    return best if abs(best - t) <= tol else None


class ChapterItem(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    start: float
    end: float


class ChaptersResult(BaseModel):
    chapters: list[ChapterItem]


def chapters(segments: list[Segment]) -> ChaptersResult | None:
    if not segments:
        return ChaptersResult(chapters=[])
    # Ask the LLM for 3–10 chapters over the transcript outline.
    outline = [
        {"i": i, "start": round(s.start, 2), "end": round(s.end, 2), "text": s.text[:200]}
        for i, s in enumerate(segments)
    ]
    prompt = (
        "You are chaptering a transcript. Produce 3 to 10 chapters total. "
        "Each chapter title is <= 8 words, matches the source language. "
        "Pick a start/end that aligns with the outline's start/end times.\n\n"
        'Respond as JSON: {"chapters":[{"title":"...","start":<sec>,"end":<sec>}, ...]}\n\n'
        "Outline (index | start | end | text):\n"
        + "\n".join(f"{o['i']} | {o['start']} | {o['end']} | {o['text']}" for o in outline)
    )
    boundaries = [s.start for s in segments] + [segments[-1].end]
    for attempt in (False, True):
        raw = _chat(prompt, strict=attempt)
        try:
            parsed = ChaptersResult.model_validate(_parse_json(raw))
        except (ValidationError, ValueError, json.JSONDecodeError):
            continue
        cleaned: list[ChapterItem] = []
        for ch in parsed.chapters:
            snapped_start = _snap_to_boundary(ch.start, boundaries)
            if snapped_start is None:
                continue
            cleaned.append(ChapterItem(
                title=ch.title, start=snapped_start,
                end=max(snapped_start, ch.end),
            ))
        if 3 <= len(cleaned) <= 10:
            return ChaptersResult(chapters=cleaned)
    return None


class HighlightItem(BaseModel):
    text: str = Field(min_length=1)
    start: float
    end: float


class HighlightsResult(BaseModel):
    highlights: list[HighlightItem]


def highlights(segments: list[Segment]) -> HighlightsResult | None:
    if not segments:
        return HighlightsResult(highlights=[])
    body = [
        {"i": i, "start": round(s.start, 2), "end": round(s.end, 2), "text": s.text}
        for i, s in enumerate(segments)
    ]
    prompt = (
        "Pick 3 to 5 short verbatim quotes from this transcript. "
        "Each quote MUST appear exactly (character-for-character) in one of the "
        "segment texts below. Keep quotes <= 160 characters. Use the start/end "
        "of the segment the quote comes from.\n\n"
        'Respond as JSON: {"highlights":[{"text":"...","start":<sec>,"end":<sec>}, ...]}\n\n'
        "Segments (i | start | end | text):\n"
        + "\n".join(f"{b['i']} | {b['start']} | {b['end']} | {b['text']}" for b in body)
    )
    all_text = " ".join(s.text for s in segments)
    for attempt in (False, True):
        raw = _chat(prompt, strict=attempt)
        try:
            parsed = HighlightsResult.model_validate(_parse_json(raw))
        except (ValidationError, ValueError, json.JSONDecodeError):
            continue
        cleaned = [h for h in parsed.highlights if h.text in all_text]
        if 3 <= len(cleaned) <= 5:
            return HighlightsResult(highlights=cleaned)
    return None


class KeyPoint(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    detail: str = Field(min_length=1)
    time: float                                  # seconds


class ActionItem(BaseModel):
    text: str = Field(min_length=1)


class BigSummary(BaseModel):
    tldr: str = Field(min_length=1)
    tldr_long: str | None = None
    key_points: list[KeyPoint] = Field(min_length=3, max_length=7)
    actions: list[ActionItem] = Field(max_length=10)
    questions: list[str] = Field(max_length=8)


def big_summary(segments: list[Segment]) -> BigSummary | None:
    """Single-call summary with TL;DR + key points + actions + questions.

    Time field on each key point is snapped to one of the segment starts so
    the UI can pass the value straight to seek. If both attempts return
    invalid JSON we surface None; the caller (main.py _emit_insights) is
    responsible for the tldr-only fallback path.
    """
    if not segments:
        return None
    outline = [
        {"i": i, "start": round(s.start, 2), "end": round(s.end, 2),
         "text": s.text[:200]}
        for i, s in enumerate(segments)
    ]
    prompt = (
        "Read this transcript outline and produce a big summary.\n\n"
        "TL;DR: 3–6 sentences in the source language, no editorialization.\n"
        "tldr_long: a longer 3–6 PARAGRAPH narrative in the source language. "
        "Separate paragraphs with a blank line (\\n\\n). "
        "Do NOT repeat the TL;DR verbatim; expand on context, reasoning, and nuance. "
        "Each paragraph 2–5 sentences.\n"
        "key_points: 3–7 items. Each has title (<=120 chars), detail (1–3 sentences), "
        "and time (seconds) that MUST equal one of the listed segment starts. "
        "Order chronologically.\n"
        "actions: up to 10 commitments inferred from speakers. Empty list OK.\n"
        "questions: up to 8 core questions the discussion addressed. "
        "Empty list for monologues.\n\n"
        'Respond as JSON: {"tldr":"...","tldr_long":"p1\\n\\np2\\n\\np3",'
        '"key_points":[{"title":"...","detail":"...","time":N}], '
        '"actions":[{"text":"..."}], "questions":["..."]}\n\n'
        "Outline (index | start | end | text):\n"
        + "\n".join(f"{o['i']} | {o['start']} | {o['end']} | {o['text']}" for o in outline)
    )
    boundaries = [s.start for s in segments]
    for attempt in (False, True):
        raw = _chat(prompt, strict=attempt)
        try:
            parsed = BigSummary.model_validate(_parse_json(raw))
        except (ValidationError, ValueError, json.JSONDecodeError):
            continue
        snapped: list[KeyPoint] = []
        for kp in parsed.key_points:
            s = _snap_to_boundary(kp.time, boundaries, tol=0.5)
            if s is None:
                continue
            snapped.append(KeyPoint(title=kp.title, detail=kp.detail, time=s))
        if 3 <= len(snapped) <= 7:
            return BigSummary(
                tldr=parsed.tldr,
                tldr_long=parsed.tldr_long,
                key_points=snapped,
                actions=parsed.actions,
                questions=parsed.questions,
            )
    return None
