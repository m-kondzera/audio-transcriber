from __future__ import annotations

import json

from pydantic import BaseModel, ValidationError

from .. import settings
from ..llm import get_client
from .base import BackendError, TranslateItem


class _Resp(BaseModel):
    items: list[dict]


class LLMBackend:
    id = "llm"
    label = "LLM (OpenAI-compatible)"
    # Wildcard — covers anything the LLM will reasonably handle.
    # Downstream code filters by user-requested pair.
    supported_pairs: list[tuple[str, str]] = [
        ("multi", "en"),
        ("ru", "en"), ("es", "en"), ("fr", "en"), ("de", "en"), ("it", "en"),
        ("pt", "en"), ("pl", "en"), ("nl", "en"), ("uk", "en"), ("ja", "en"),
        ("ko", "en"), ("zh", "en"), ("ar", "en"), ("hi", "en"),
    ]

    def translate_batch(
        self,
        items: list[TranslateItem],
        source_lang: str,
        target_lang: str,
    ) -> list[TranslateItem]:
        if not items:
            return []

        prompt = self._build_prompt(items, source_lang, target_lang)
        raw = self._chat(prompt, strict=False)
        try:
            parsed = _Resp.model_validate(_parse_json(raw))
        except (ValidationError, ValueError, json.JSONDecodeError):
            # Retry once with stricter system.
            raw = self._chat(prompt, strict=True)
            try:
                parsed = _Resp.model_validate(_parse_json(raw))
            except (ValidationError, ValueError, json.JSONDecodeError) as exc:
                raise BackendError(f"LLM returned invalid JSON after retry: {exc}") from exc

        by_id: dict[int, str] = {}
        for it in parsed.items:
            if not isinstance(it, dict):
                continue
            if "id" in it and "text" in it and isinstance(it["text"], str):
                try:
                    by_id[int(it["id"])] = it["text"]
                except (TypeError, ValueError):
                    continue

        missing = [i for i in items if i.id not in by_id]
        if missing:
            # Solo retry each missing item once.
            for item in missing:
                solo = self._chat(
                    self._build_prompt([item], source_lang, target_lang),
                    strict=True,
                )
                try:
                    solo_parsed = _Resp.model_validate(_parse_json(solo))
                    for sit in solo_parsed.items:
                        if isinstance(sit, dict) and int(sit.get("id", -1)) == item.id:
                            by_id[item.id] = str(sit.get("text", ""))
                except Exception:  # noqa: BLE001
                    continue

        out: list[TranslateItem] = []
        for src in items:
            translated = by_id.get(src.id)
            if translated is None or not translated.strip():
                out.append(TranslateItem(id=src.id, text=src.text, failed=True))
            else:
                out.append(TranslateItem(id=src.id, text=translated, failed=False))
        return out

    def _build_prompt(
        self,
        items: list[TranslateItem],
        source_lang: str,
        target_lang: str,
    ) -> str:
        lines = [f"{it.id} | {it.text}" for it in items]
        return (
            f"You are translating transcript segments from {source_lang} to {target_lang}.\n"
            "Rules:\n"
            "- Preserve every item's `id` exactly.\n"
            "- Translate only `text`. Do not editorialize.\n"
            "- Keep proper nouns unchanged unless standard translations exist.\n"
            "- Respond ONLY with JSON: "
            '{"items":[{"id":N,"text":"..."},...]}\n\n'
            "Items:\n" + "\n".join(lines)
        )

    def _chat(self, prompt: str, *, strict: bool) -> str:
        system = (
            "You translate text. Respond ONLY with the requested JSON. "
            "No prose outside the JSON."
        )
        if strict:
            system += (
                " Your previous response was invalid. Return EXACTLY the JSON shape specified. "
                "No extra keys. No markdown fences."
            )
        client = get_client()
        resp = client.chat.completions.create(
            model=settings.LLM_MODEL,
            messages=[
                {"role": "system", "content": system},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.2,
            max_tokens=settings.LLM_MAX_TOKENS,
            response_format={"type": "json_object"},
        )
        return resp.choices[0].message.content or ""


def _parse_json(raw: str):
    s = raw.strip()
    if s.startswith("```"):
        s = s.strip("`")
        if s.lower().startswith("json"):
            s = s[4:].lstrip(":").lstrip("\n")
    return json.loads(s)
