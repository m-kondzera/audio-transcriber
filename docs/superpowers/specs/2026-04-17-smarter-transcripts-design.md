# Smarter Transcripts — Design

**Status:** approved for implementation
**Owners:** Maxim
**Tracks:** A (ASR upgrade) + B (AI insights), shipped together as v1

## Context

The current app transcribes reliably via Riva whisper-large-v3, but the whisper NIM doesn't return word timestamps, so click-to-seek within a segment is a linear interpolation over characters. Diarization is stubbed (pyannote) and never tested end-to-end. Transcripts are just text — no summary, chapters, or quotes.

Two parallel improvements, delivered in one release:

- **Track A** — swap the default ASR to Parakeet-1.1B-RNNT-multilingual (25 languages, returns word timestamps, supports Riva's built-in diarization). Whisper stays available as a fallback. Real word timings replace interpolation; real diarization replaces the pyannote stub.
- **Track B** — layer an NVIDIA chat LLM over finished transcripts to produce a one-paragraph summary, 3–10 timestamped chapters, and 3–5 highlight quotes. No chat / no RAG in v1.

Same NVIDIA ecosystem throughout — one `NVIDIA_API_KEY` used for ASR (gRPC) and the LLM (OpenAI-compatible REST at `integrate.api.nvidia.com/v1`).

## Non-goals (v1)

- Chat-with-transcript / RAG over transcripts.
- Embeddings or vector storage.
- Speaker naming (speakers stay as `SPEAKER_00`, `SPEAKER_01`, …).
- Topic tags, action-item extraction.
- Cloud deploy, auth changes, Postgres migration.
- pyannote support — removed in favor of Riva-native diarization.

## Architecture

### ASR registry

Split the monolithic `api/riva_asr.py` into:

```
api/
  asr/
    __init__.py         # registry of {id → ASRBackend}
    base.py             # shared dataclasses (Word, Segment, TranscriptionResult) + ASRBackend protocol
    parakeet.py         # Parakeet-1.1B-RNNT-multilingual
    whisper.py          # existing whisper-large-v3 path
```

The registry is a plain dict keyed by a stable `model_id` string. Each backend exposes:

```python
class ASRBackend(Protocol):
    model_id: str
    function_id: str
    supports_word_timestamps: bool
    supports_diarization: bool
    supports_translate: bool
    available_languages: list[str]  # or ["multi"]

    def transcribe_bytes(
        self, audio_bytes: bytes, *, language: str, translate: bool,
        diarize: bool, offset_sec: float
    ) -> TranscriptionResult: ...

    def transcribe_path(
        self, wav_path: Path, *, language: str, translate: bool,
        diarize: bool, offset_sec: float
    ) -> TranscriptionResult: ...
```

Callers use `asr.get(model_id).transcribe_*(...)`. Adding a new backend = new file + one registry entry. `transcribe_wav` and `transcribe_wav_bytes` become thin shims for the whisper backend so existing callers don't break during the refactor; they're removed once `main.py` is migrated.

### Word timestamps → sentence segments

When `backend.supports_word_timestamps` is true (Parakeet), the segment builder:

1. Splits on sentence-ending punctuation (`. ! ? 。 ！ ？`).
2. Force-splits any accumulated segment that exceeds ~15 s.
3. Force-splits on a silence gap ≥ 0.8 s between consecutive words.

Output segments carry their `words: Word[]` array, so the UI can do true per-word click-to-seek and word-level active-segment highlighting.

When `supports_word_timestamps` is false (Whisper), we keep today's behavior: one chunk = one segment with `start = offset`, `end = offset + chunk_duration`, and the character-position interpolation in the UI.

### Diarization

`api/diarize.py` is rewritten. No more pyannote, no more HF_TOKEN. It's now a thin helper that applies `SpeakerDiarizationConfig` on the ASR request when:

- the user toggled diarize on, AND
- the selected backend reports `supports_diarization=True`.

Riva returns a `speaker_tag` on each `WordInfo`. We use those directly — no alignment pass needed. Words get grouped into contiguous same-speaker segments by `asr/base.py::regroup_by_speaker`.

If diarize is requested but the backend doesn't support it (Whisper), the pipeline runs without diarization and the result event includes `diarization_available: false` so the UI can surface a one-time "switch to Parakeet for speaker labels" hint.

### Insights layer

```
api/
  llm.py        # OpenAI client factory → integrate.api.nvidia.com/v1
  insights.py   # summarize / chapters / highlights
```

Three independent LLM calls (not one mega-prompt) so each can fail and be regenerated independently. Each call uses structured output:

- `summarize(text) → {summary: str}` — one paragraph, 3–6 sentences, language-matched to source.
- `chapters(segments) → [{title, start, end}, …]` — 3–10 chapters; `start` snapped to the closest existing segment boundary within ±0.5 s (otherwise the chapter is dropped); titles ≤ 8 words, language-matched to source.
- `highlights(segments) → [{text, start, end}, …]` — 3–5 verbatim quotes copied from segments, with their original timestamps.

Validation: Pydantic models on the response. On validation failure, retry once with a stricter "respond in exactly this JSON shape" instruction. If it still fails, return `None` and the UI shows "insights unavailable — retry".

`api/main.py` adds an `insights` pipeline stage after `transcribe`/`diarize`. SSE event shape:

```
{"type":"insight", "kind":"summary",    "status":"start"}
{"type":"insight", "kind":"summary",    "status":"done", "data":{"summary":"..."}}
{"type":"insight", "kind":"chapters",   "status":"start"}
{"type":"insight", "kind":"chapters",   "status":"done", "data":[...]}
{"type":"insight", "kind":"highlights", "status":"start"}
{"type":"insight", "kind":"highlights", "status":"done", "data":[...]}
```

The Next.js stream proxy persists each `done` event into the relevant column.

## Data model

Single Prisma migration on the `Transcript` table:

```prisma
asrModel   String   @default("parakeet-1.1b-rnnt-multilingual")
summary    String?
chapters   String?  // JSON-encoded [{title, start, end}]
highlights String?  // JSON-encoded [{text, start, end}]
```

No new tables. The existing `segments` column already carries `words[]` so nothing changes there — it just gets populated when Parakeet is used.

## UI

### `/new`

Add a **Model** dropdown above **Source language**:

- Parakeet multilingual *(default)* — 25 languages, word timestamps, diarization.
- Parakeet English — highest English accuracy.
- Whisper multilingual — legacy / translate-to-English.

Rules:

- **Source language** options filter to the selected model's supported languages.
- **Translate to English** toggle shows only when Whisper is selected.
- **Speaker diarization** toggle shows only when the selected model supports it.
- Defaults persisted in localStorage so repeat users don't re-pick every time.

### `/t/[id]`

Layout shifts from single column to **main + right-side panel**:

- **Main** — waveform + segment list (unchanged, plus word-level highlighting when words exist).
- **Right panel** (collapsible, ~360 px wide) — three stacked cards:
  - **Summary** — paragraph + Regenerate button.
  - **Chapters** — list of `{title, formatted(start)}` rows; click seeks. Also rendered inline in the transcript as section dividers.
  - **Highlights** — quote cards, each with a seek button.
  - While a card is pending, show a compact "Generating summary…" skeleton.

Collapse state persisted per-user in localStorage.

### Settings

New **Insights** section on `/settings`:

- Auto-generate on completion (default on).
- LLM model dropdown: `meta/llama-3.3-70b-instruct` *(default)*, `meta/llama-3.1-70b-instruct`, `nvidia/llama-3.1-nemotron-70b-instruct`.
- Status row showing whether the LLM endpoint is reachable (mirrors how Riva status is shown today).

## Error handling

- **ASR fails** → transcript status `failed`; user clicks Retry (unchanged).
- **Parakeet fails for a given language** ("fails" = gRPC error or user-selected language not in `parakeet.available_languages`) → one automatic retry with Whisper, UI shows "fell back to Whisper" badge. Chosen because Parakeet's language coverage is narrower.
- **Diarization requested but unsupported by model** → pipeline runs without diarization, result event carries `diarization_available: false`, UI surfaces hint.
- **LLM call fails** → that specific insight column stays `null`; UI card shows "Couldn't generate — Retry". Other insights and the transcript itself are unaffected.
- **LLM endpoint unreachable** → insights stage is skipped entirely with a single error event; user retries from the right panel.

## Configuration

Additions to `.env` / `api/.env`:

```
# LLM (same NVIDIA_API_KEY already used for Riva)
LLM_BASE_URL=https://integrate.api.nvidia.com/v1
LLM_MODEL=meta/llama-3.3-70b-instruct
INSIGHTS_AUTO=true

# ASR defaults
DEFAULT_ASR_MODEL=parakeet-1.1b-rnnt-multilingual
```

## Phasing

Two PRs, each self-contained and shippable:

1. **Phase A (ASR refactor + Parakeet + diarization).**
   - Refactor `riva_asr.py` → `api/asr/*`.
   - Implement `parakeet.py` (function-id `71203149-d3b7-4460-8231-1be2543a1fca`).
   - Port whisper to the new protocol in `whisper.py`.
   - Replace `diarize.py` with Riva-native diarization helper.
   - Add `asrModel` column + migration.
   - Add model dropdown in `/new`; filter language/translate/diarize toggles by capability.
   - Segment builder uses real word timings when present.
2. **Phase B (Insights).**
   - `api/llm.py` + `api/insights.py`.
   - Pipeline `insights` stage + SSE events.
   - `summary` / `chapters` / `highlights` columns + migration.
   - Right-side panel on `/t/[id]` with three cards; inline chapter dividers.
   - Regenerate buttons → `POST /api/transcriptions/[id]/insights` with body `{kind: "summary" | "chapters" | "highlights"}`; response streams SSE with the same `{type:"insight", kind, status, data}` shape used by the main pipeline so one client handler covers both code paths.
   - Settings "Insights" section.

Neither phase blocks the other, but ship A before B so insights land on top of accurate segments/speakers.

## Verification

### Phase A

- **Word timestamps** — transcribe `storage/samples/sample_long.wav` with Parakeet; assert `segments[*].words.length > 0` and monotonically increasing `start` values.
- **Language detection** — upload a Russian clip with `language=multi`; detected language returned as `ru`.
- **Click-to-seek precision** — click on a word mid-segment; audio seeks within 200 ms of the word's own `start`, not the segment's start.
- **Diarization** — transcribe a known 2-speaker conversation (e.g. an interview clip) with diarize=on; assert ≥ 2 distinct `speaker` tags and reasonable turn boundaries (<1s false-positives on our eyeball test).
- **Whisper fallback** — select Whisper, transcribe the YouTube "Me at the zoo" clip; unchanged behavior (single segment, no words, interpolated seek).

### Phase B

- **Summary** — generate on a finished 10-min transcript; result is a single paragraph, 3–6 sentences, matches source language.
- **Chapters** — result is 3–10 items; each `start` matches an existing segment boundary (±0.5 s); clicking a chapter seeks the player there.
- **Highlights** — 3–5 quotes; each `text` appears verbatim somewhere in `segments[*].text`.
- **Regenerate per-card** — clicking Regenerate on one card updates that card only; other cards untouched.
- **Validation retry** — temporarily break the Pydantic schema to force one retry; verify the stricter retry succeeds on our sample.
- **LLM down** — point `LLM_BASE_URL` at an unreachable host; transcript still finishes, right panel shows "Couldn't generate — Retry" on all three cards.

## Open questions / research before Phase A starts

- Does `parakeet-1.1b-rnnt-multilingual-asr` on NVCF actually honor `SpeakerDiarizationConfig`? The model card doesn't say explicitly. We'll probe during Phase A kickoff; if not, diarization is deferred to a later spec and we surface "diarization unavailable for this model" in the UI.
- Parakeet's exact language list (the card says "25 languages" but doesn't enumerate them). We'll capture the list from a probe call and hardcode it in `parakeet.py::available_languages`.

Both are small validation steps at the top of Phase A implementation — not blockers to approval of this design.
