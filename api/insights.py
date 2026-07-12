"""Summary, chapters, and highlights over a finished transcript.

Each function is a standalone LLM call that returns Pydantic-validated output.
On the first validation failure we retry once with a strict "reply in exactly
this JSON shape" instruction; a second failure surfaces as None.
"""
from __future__ import annotations

import json
import logging
from typing import Any

from pydantic import BaseModel, Field, ValidationError

from . import settings
from .asr import Segment
from .lang import normalize_lang
from .llm import get_client

log = logging.getLogger(__name__)


class SummaryResult(BaseModel):
    summary: str = Field(min_length=1)


def _chat(
    prompt: str,
    *,
    strict: bool = False,
    json_mode: bool = True,
    max_tokens: int | None = None,
    system_override: str | None = None,
    temperature: float = 0.2,
) -> str:
    if system_override is not None:
        system = system_override
    elif json_mode:
        system = (
            "You produce compact, factual output. Respond ONLY with the requested "
            "JSON. Do not include prose outside the JSON."
        )
    else:
        system = (
            "You produce factual, well-structured prose. No editorializing, no "
            "filler, no preamble — output only the requested content."
        )
    if strict and json_mode:
        system += " Your previous response was invalid. Return EXACTLY the JSON shape specified; no extra keys; no markdown fences."
    client = get_client()
    kwargs: dict[str, Any] = {
        "model": settings.LLM_MODEL,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt},
        ],
        "temperature": temperature,
        "max_tokens": max_tokens if max_tokens is not None else settings.LLM_MAX_TOKENS,
    }
    if json_mode:
        kwargs["response_format"] = {"type": "json_object"}
    resp = client.chat.completions.create(**kwargs)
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
                # Clamp to audio end (last boundary) — the LLM sometimes
                # invents an end past the final segment.
                end=min(max(snapped_start, ch.end), boundaries[-1]),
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
    key_points: list[KeyPoint] = Field(min_length=3, max_length=12)
    actions: list[ActionItem] = Field(max_length=10)
    questions: list[str] = Field(max_length=8)


def big_summary(segments: list[Segment]) -> BigSummary | None:
    """Single-call structured summary: TL;DR + key points + actions + questions.

    Time field on each key point is snapped to one of the segment starts so
    the UI can pass the value straight to seek. If both attempts return
    invalid JSON we surface None; the caller (pipeline._emit_insights) is
    responsible for the tldr-only fallback path.

    Note: ``tldr_long`` is no longer requested here — the pipeline runs a
    dedicated ``long_summary()`` call for that and merges the result onto
    the returned BigSummary.
    """
    if not segments:
        return None
    outline = [
        {"i": i, "start": round(s.start, 2), "end": round(s.end, 2),
         "text": s.text[:200]}
        for i, s in enumerate(segments)
    ]
    duration = max(s.end for s in segments)
    # Aim for one key point per ~5 minutes of audio, clamped to [5, 12]. The
    # LLM treats this as a target, not a quota — it can return fewer if the
    # source is monotonous or more if substance demands it.
    minutes = duration / 60.0
    target_points = max(5, min(12, round(minutes / 5)))
    prompt = (
        "Read this transcript outline and produce a structured summary.\n\n"
        f"The full source runs {round(minutes, 1)} minutes "
        f"({round(duration, 1)} seconds). Cover the entire timeline — do NOT "
        "concentrate everything in the first quarter.\n\n"
        "TL;DR: 3–6 sentences in the source language, no editorialization.\n"
        f"key_points: aim for ~{target_points} items, between 5 and 12 total. "
        "Each has title (<=120 chars), detail (1–3 sentences), and time "
        "(seconds) that MUST equal one of the listed segment starts. Order "
        "chronologically AND distribute roughly evenly across the full "
        f"duration — at least one item should fall after "
        f"{round(duration * 0.6, 1)}s, and at least one after "
        f"{round(duration * 0.85, 1)}s.\n"
        "actions: up to 10 commitments inferred from speakers. Empty list OK.\n"
        "questions: up to 8 core questions the discussion addressed. "
        "Empty list for monologues.\n\n"
        'Respond as JSON: {"tldr":"...",'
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
        if 3 <= len(snapped) <= 12:
            return BigSummary(
                tldr=parsed.tldr,
                tldr_long=None,
                key_points=snapped,
                actions=parsed.actions,
                questions=parsed.questions,
            )
    return None


def _clean_markdown(raw: str) -> str:
    text = raw.strip()
    if text.startswith("```"):
        text = text.strip("`").lstrip()
        # Drop leading "markdown" / "md" language tag if present.
        for tag in ("markdown", "md"):
            if text.lower().startswith(tag):
                text = text[len(tag):].lstrip(":").lstrip("\n")
                break
    return text.strip()


_LANG_NAMES = {
    "en": "English", "ru": "Russian", "uk": "Ukrainian", "es": "Spanish",
    "pt": "Portuguese", "fr": "French", "de": "German", "it": "Italian",
    "pl": "Polish", "tr": "Turkish", "nl": "Dutch", "cs": "Czech",
    "ja": "Japanese", "ko": "Korean", "zh": "Chinese", "ar": "Arabic",
    "he": "Hebrew", "fa": "Persian", "hi": "Hindi", "vi": "Vietnamese",
    "id": "Indonesian", "th": "Thai", "ro": "Romanian", "el": "Greek",
    "sv": "Swedish", "no": "Norwegian", "da": "Danish", "fi": "Finnish",
    "hu": "Hungarian", "bg": "Bulgarian", "sr": "Serbian", "hr": "Croatian",
}


def _resolve_lang(language: str | None, segments: list[Segment]) -> tuple[str, str]:
    """Return (iso_code, human_name). Falls back to a Cyrillic/ASCII heuristic
    on a sample of segment text when no usable language is provided."""
    code = normalize_lang(language)
    if not code or code in {"multi", "auto", "und"}:
        sample = " ".join(s.text for s in segments[:8])[:600]
        if any("Ѐ" <= ch <= "ӿ" for ch in sample):
            code = "ru"
        else:
            code = "en"
    name = _LANG_NAMES.get(code, code.upper() if code else "the source language")
    return code, name


def long_summary(
    segments: list[Segment],
    chapter_items: list[ChapterItem] | None = None,
    language: str | None = None,
) -> str | None:
    """Long-form multi-section markdown narrative.

    Decoupled from the JSON BigSummary call so we can ask for a full
    1500–2500-word report without fighting JSON-mode length pressure or the
    other fields' token budget. Returns markdown text on success; the caller
    merges it onto ``BigSummary.tldr_long`` before persisting. Returns
    ``None`` only when both the structured and the simple fallback prompts
    produce unusably short output — we'd rather keep a shorter narrative
    than disappear the Brief/Full picker.

    The output language is locked to the transcript's source language.
    Translation to other languages is handled separately by the translation
    pipeline (see ``translate.translate_insights``); this call must NEVER
    silently translate. When ``chapter_items`` is supplied, the prompt asks
    for one ``###`` subsection per chapter (titles preserved verbatim).
    """
    if not segments:
        return None
    duration = max(s.end for s in segments) if segments else 0.0
    outline = [
        {"i": i, "start": round(s.start, 2), "end": round(s.end, 2),
         "text": s.text[:400]}
        for i, s in enumerate(segments)
    ]
    lang_code, lang_name = _resolve_lang(language, segments)
    # Strong, repeated language pin. The body of the prompt is in English and
    # without this the model will sometimes draft the report in English even
    # when the transcript is in another language. We say it three times — at
    # the top, mid, and the very last line — and use a concrete language name
    # rather than just "the source language" so the instruction can't be
    # interpreted as English.
    lang_pin_top = (
        f"OUTPUT LANGUAGE: {lang_name}.\n"
        f"The transcript below is in {lang_name}. "
        f"Write the ENTIRE summary in {lang_name} — every heading, every "
        f"subheading, every paragraph, every bullet. Do not translate any "
        f"part to English. Do not mix languages.\n\n"
    )
    lang_pin_bottom = (
        f"\n\nReminder: the entire response MUST be written in {lang_name}. "
        f"Do not output English."
    )
    if chapter_items:
        chapter_block = (
            "Use these chapters as the structure for the Detailed walkthrough "
            "section — emit one `### <chapter title>` subsection per chapter, "
            "in order, preserving titles verbatim:\n"
            + "\n".join(
                f"- {ch.title} ({round(ch.start, 1)}s – {round(ch.end, 1)}s)"
                for ch in chapter_items
            )
            + "\n\n"
        )
    else:
        chapter_block = (
            "For the Detailed walkthrough section, infer 4–8 logical "
            f"subsections from the transcript and label each with `### <title>` (in {lang_name}).\n\n"
        )
    duration_hint = (
        f"The full source runs {round(duration / 60, 1)} minutes. "
        "Cover the whole arc end-to-end — do NOT stop after the first 15 minutes.\n\n"
    )
    primary_prompt = (
        lang_pin_top +
        "Write a long-form summary of the following transcript as GitHub Markdown. "
        "Do not editorialize. Target 1500–2500 words of substantive content; do not "
        "pad. No preamble, no closing remarks — start directly with the first heading.\n\n"
        + duration_hint +
        f"Use four top-level `## ` sections, in this order. Translate each "
        f"section title into {lang_name} (keep the `## ` Markdown markers):\n"
        "1. Overview — 2–3 paragraphs setting context: who is speaking, what the "
        "   source is about, why it matters.\n"
        "2. Detailed walkthrough — "
        f"{chapter_block}"
        "   Each `### ` subsection: 3–6 paragraphs that explain the substance — "
        "   arguments made, examples given, decisions reached, numbers cited, "
        "   contrasting views. Quote sparingly and only when paraphrase would "
        "   lose meaning.\n"
        "3. Themes & threads — 2–4 paragraphs surfacing cross-cutting ideas, "
        "   recurring tensions, or patterns spanning multiple chapters.\n"
        "4. Outcomes & open questions — 1–2 paragraphs on what was concluded, "
        "   decided, or committed to, plus questions left unresolved.\n\n"
        "Transcript outline (index | start | end | text):\n"
        + "\n".join(f"{o['i']} | {o['start']} | {o['end']} | {o['text']}" for o in outline)
        + lang_pin_bottom
    )
    raw = _chat(
        primary_prompt,
        json_mode=False,
        max_tokens=settings.LLM_LONG_MAX_TOKENS,
        temperature=0.3,
    )
    text = _clean_markdown(raw)
    has_any_heading = "##" in text or "\n#" in text or text.startswith("#")
    looks_right_lang = _looks_like_language(text, lang_code)
    if len(text) >= 600 and has_any_heading and looks_right_lang:
        return text
    log.warning(
        "long_summary: primary call produced %d chars (heading=%s, lang_ok=%s) — falling back",
        len(text), has_any_heading, looks_right_lang,
    )

    # Fallback: a simpler prompt that doesn't require a fixed section
    # structure. Better to ship a plain 4–8 paragraph narrative than to
    # disappear the Brief/Full picker entirely.
    fallback_prompt = (
        lang_pin_top +
        "Write a thorough long-form summary of the following transcript as plain "
        "Markdown — 4 to 8 paragraphs, separated by blank lines. Cover the whole "
        "arc end-to-end; do not stop early. Do not editorialize. No preamble, no "
        "closing remarks.\n\n"
        + duration_hint +
        "Transcript outline (index | start | end | text):\n"
        + "\n".join(f"{o['i']} | {o['start']} | {o['end']} | {o['text']}" for o in outline)
        + lang_pin_bottom
    )
    raw2 = _chat(
        fallback_prompt,
        json_mode=False,
        max_tokens=settings.LLM_LONG_MAX_TOKENS,
        temperature=0.3,
    )
    text2 = _clean_markdown(raw2)
    if len(text2) >= 400 and "\n\n" in text2 and _looks_like_language(text2, lang_code):
        return text2
    log.warning(
        "long_summary: fallback also produced %d chars (lang_ok=%s) — giving up",
        len(text2), _looks_like_language(text2, lang_code),
    )
    # Last-resort: return the longer of the two raw outputs anyway. Better
    # to show the user a degraded summary than nothing — they can always
    # regenerate. Skip only if both are clearly empty.
    best = text if len(text) >= len(text2) else text2
    if len(best) >= 200:
        return best
    return None


def _looks_like_language(text: str, code: str) -> bool:
    """Cheap script check: catches the common case of the model dropping into
    English when the transcript is in a Cyrillic/CJK/RTL language. Returns
    True when we have no opinion (no signal either way)."""
    if not text:
        return False
    code = normalize_lang(code)
    sample = text[:2000]
    cyrillic = sum(1 for c in sample if "Ѐ" <= c <= "ӿ")
    cjk = sum(1 for c in sample if "一" <= c <= "鿿")
    arabic = sum(1 for c in sample if "؀" <= c <= "ۿ")
    hebrew = sum(1 for c in sample if "֐" <= c <= "׿")
    ascii_letters = sum(1 for c in sample if c.isascii() and c.isalpha())
    if code in {"ru", "uk", "bg", "sr"}:
        return cyrillic >= max(40, ascii_letters // 4)
    if code == "zh" or code == "ja" or code == "ko":
        return cjk >= 30
    if code == "ar" or code == "fa":
        return arabic >= 30
    if code == "he":
        return hebrew >= 30
    # Latin-script languages — we don't have a cheap discriminator, so assume
    # any output is fine. Translation drift between Latin-script languages
    # (e.g. Spanish → English) is much rarer.
    return True
