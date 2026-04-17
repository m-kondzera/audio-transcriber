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
