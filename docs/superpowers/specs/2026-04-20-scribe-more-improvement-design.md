# Scribe "More Improvement" — Redesign Spec

**Date:** 2026-04-20
**Source:** `scribe more improvement-handoff.zip` (Claude Design handoff), a full visual rework of Library / New-modal / Detail / Summary / Transcript / Export / Settings.
**Author:** brainstorming session with the project owner.
**Status:** approved end-to-end in brainstorming; pending written-spec sign-off before plan.

## 1. Context & goals

The existing Scribe app ships most of the functional surface area of a TurboScribe clone — upload / YouTube ingest, Riva-backed ASR with Parakeet→Whisper fallback, insights (tldr / key points / actions / questions / chapters / highlights), library with folders, detail with tabs. The handoff delivers a full visual rework plus new capability:

- **Design tokens rewrite.** Six accent palettes (mint default + sage / amber / lilac / coral / electric), paired dark+light variants, `Geist` + `Instrument Serif` + `Geist Mono`, density token (shipped UI-complete but not visually wired — see §12).
- **Shell rework.** Sidebar with folders + theme tabs + user card; Settings as a real preferences page instead of a dev panel.
- **Library rework.** Toolbar + table/cards segmented views, full-bleed MiniWave banner on cards, selection action bar, `⌘K` search chip, sort control.
- **New-modal rework.** Segmented source, model-as-cards with speed / quality meters, language popover, Translate / Diarize chips driven by model caps, ETA footer, `N` hotkey.
- **Detail rework.** Sticky Player with waveform + transport + speed + quick-export popover + bundle-export modal + move + overflow; Summary tab with sub-tabs (Overview / Actions / Q&A / Quotes), three-mode TL;DR card (TL;DR / Brief / Full), EN translation toggle, side-rail "At a glance" + "Full quotes"; Transcript tab with Original / Translation / Side-by-side tri-mode and a translation banner; Chapters and Highlights tabs restyled.
- **Translation subsystem (new).** BE protocol + LLM backend + cache table + SSE streaming routes; UI in Summary + Transcript. Backend is provider-pluggable so DeepL / Google / Gemini / GPT-4o-mini / Riva NMT can be added later without UI changes.
- **User preferences (new).** Server-side persistence of accent / theme / density / default ASR model / default language / default diarize / auto-translate / translation provider.

### Non-goals

- **User-selection highlights** (keyboard `H` to highlight selected transcript text). Current LLM-generated highlights stay; mock's empty-state copy is retouched only.
- **Density visual branches.** Toggle ships in Settings and the preference persists; spacing tokens don't differ yet. A follow-up slice flips visual branches without a schema change.
- **Additional translation providers** beyond the LLM backend. Riva NMT ships as a stub file that proves the seam; no live calls.
- **"Scribe Turbo" as a third ASR backend.** Ships as a disabled "coming soon" card in the New-modal and Settings model grid; no real backend.
- **Global `⌘K` command palette.** Mock's chip is decorative; it enables search-input focus in Library and nothing else.

## 2. Decisions recap

| Dim | Decision |
|---|---|
| Scope decomposition | **A** — one spec, slice-ordered. Six slices, each independently mergeable. |
| Translation provider (now) | **LLM** via existing `api/llm.py` (OpenAI-compatible client). |
| Translation provider (future) | Riva NMT, DeepL, Google, Gemini 2.0 Flash, GPT-4o-mini — plumbed via a `TranslationBackend` protocol. |
| Translation timing | **Lazy-and-cached.** First Translation / Side-by-side / EN-summary toggle triggers the call; the result writes to a DB cache row. Retranslate = delete + re-POST. |
| Summary long-form | **A** — extend `BigSummary` with optional `tldr_long`. Brief = first 2 paragraphs of `tldr_long`. Legacy transcripts hide Brief/Full until Regenerate. |
| Preferences persistence | **A** — `User.preferences Json` column + Zod schema. Server-read in shell layout; `PATCH /api/preferences` for writes. |
| Component primitives | Hand-rolled. Extend `components/ui/` with `Dialog`, `Popover`, `DropdownMenu`, `Tabs`, `Toggle`, `Tooltip`, `Separator`. No shadcn. |
| Highlights | **A** — LLM highlights only. Mock's empty-state is retouched copy. |
| Typography | **A** — add `Instrument Serif` to the shell layout font imports. |
| Density | Settings toggle + pref persistence only; no visual differentiation yet. |
| Accent palette | **A** — all six (mint / sage / amber / lilac / coral / electric). |
| Scribe Turbo | **B** — disabled placeholder in modal + Settings. |
| Danger zone | **A** — "Delete all transcripts" with typed-confirm + transactional delete. |
| Export UX | **C** — quick-export popover on the Player bar **and** bundle/zip modal. |

## 3. Slice outline & acceptance criteria

Six slices. Each merges behind no flag; replacements are drop-in. Old components move to `.deprecated` paths within their slice PR then are deleted at the end of that slice. Bisect is the rollback tool.

### Slice 1 — Foundation

**Scope.** Design tokens (6 accents × dark+light), fonts (`Instrument Serif` added), `globals.css` rewrite, `app/(app)/layout.tsx` reads prefs + sets `data-theme / data-accent / data-density`, `PreferencesProvider` client island, `lib/prefs.ts` with Zod schema + `getPreferences(userId)`, `lib/accents.ts` with `applyAccent()`, `GET/PATCH /api/preferences`, new Sidebar (brand / Library nav / folders list / Settings nav / theme tabs / user card), Settings *skeleton* (Appearance section only — accent picker + theme + density + profile).

**Acceptance.**
- Accent picker in Settings swaps colors on every surface (library, detail, modals).
- Theme + accent + density persist across sessions and across devices (different browsers on same account see same tokens).
- Zero-flicker SSR on initial load: no FOUC between SSR HTML and hydrated React.
- Sidebar shows real folders with live transcript counts.
- Second tab open syncs accent change via `BroadcastChannel('scribe-prefs')`.

### Slice 2 — Library + New-modal

**Scope.** `components/library/*` rewritten (`library-view`, `library-header`, `library-toolbar`, `table-view`, `cards-view`, `transcript-card`, `mini-waveform`, `action-bar`). Sidebar folder wiring (click = filter, new-folder inline `+`). `components/new-modal/*` rewritten (source tabs, model-cards with meters, language popover, Translate / Diarize chips, ETA footer). Global `N` hotkey to open New.

**Acceptance.**
- Table ↔ Cards segmented toggle persists in URL (`?view=table|cards`).
- MiniWave renders seeded synthetic waveforms (no real peaks computed).
- Selection action bar appears on first row select; clears on Esc.
- New-modal model cards disable `Translate to EN` for Parakeet and `Diarize` for Scribe Turbo (and for Whisper when it ignores diarization — caps come from `asr-catalog.ts`).
- `N` outside of input elements opens New-modal; `Esc` closes.
- No behavioural regression on upload / YouTube ingest — transcription starts identically to today.

### Slice 3 — Detail + Player + Export

**Scope.** `detail-shell.tsx` owns tab + translation state; `player-bar.tsx` (title meta, back / play / fwd, waveform via wavesurfer.js, current / remaining / total, speed); `tab-rail.tsx` with count badges. `export/export-popover.tsx` (300-px popover on Player bar, content / format / options). Existing `export-modal.tsx` restyled to new tokens; keeps the zip-bundle path. `chapters-tab.tsx` + `highlights-tab.tsx` retouched empty-state copy.

**Acceptance.**
- Every clickable surface from the mock works.
- Quick-export popover round-trips through existing `POST /api/transcriptions/[id]/export` with identical output bytes for the Original path.
- Zip-bundle modal keeps working (`export-bundle/route.ts`).
- Move-to-folder wire-up uses existing `move-to-folder.tsx` logic.

### Slice 4 — Summary rework

**Scope.** `insights.big_summary()` prompt extended to also emit `tldr_long` (3–6 paragraphs, source language). `BigSummary` type grows optional `tldr_long` field. `parseBigSummary` stays backward-compatible. `components/detail/summary/*` rewritten: `tab.tsx` (sub-tabs), `tldr-card.tsx` (three-mode switcher, gradient cutoff, Read-full-summary CTA), `overview.tsx` (TldrCard + key points), `key-point-card.tsx` (number chip + title + detail + seek), `actions.tsx`, `qa.tsx`, `quotes.tsx`, `side-rail.tsx` ("At a glance" + "Full quotes"). Summary EN toggle is rendered but disabled (enabled in slice 5).

**Acceptance.**
- New transcripts get `tldr_long` via single LLM call.
- Legacy transcripts without `tldr_long` render the 2-mode TldrCard (no switcher).
- Regenerate summary call works end-to-end for both legacy and new transcripts.
- Sub-tab switching is smooth; `actionsState` persistence (checkboxes) unchanged.

### Slice 5 — Translation subsystem

**Scope.**
- **BE.** `api/translate.py` + `api/translators/{base, llm, riva}.py`. `TranslationBackend` protocol with `translate_batch()`. LLM backend batches ~3500 chars per call, JSON-mode, two-attempt retry, solo-retry for missing IDs. Riva backend stubbed (`NotImplementedError`) but registered. SSE routes `POST /translate/segments` and `POST /translate/insights` + `GET /translate/models`.
- **DB.** `Translation` table (migration C).
- **Next.js.** `/api/translate/segments` + `/api/translate/insights` proxies. `GET /api/transcriptions/[id]` extended to hydrate `translations[]`.
- **FE.** Transcript tab rewritten (`tab.tsx` tri-mode, `segment.tsx`, banner with Retranslate). Summary EN toggle wired. `lib/translation.ts` client hook.

**Acceptance.**
- Russian transcript: switching to Translation streams the result, progress visible, cache row written.
- Reload: Translation renders immediately from cache.
- Retranslate deletes the cache row and streams a fresh translation.
- Summary EN toggle flips TL;DR + key-point titles to English; side-rail language field stays at source.
- Side-by-side shows two columns, timestamps aligned per segment.
- Force-error path (invalid `LLM_BASE_URL`): banner turns red, Original view still works.
- Re-transcribe deletes stale translation cache rows for that transcript.

### Slice 6 — Settings completion

**Scope.** `settings/defaults-section.tsx` (model card picker, default language, default diarize toggle, auto-translate-to-EN toggle, translation-provider select). `settings/account-section.tsx` (email, plan pill — placeholder "Free"). `settings/danger-zone.tsx` (Delete-all-transcripts with typed-confirm dialog). `DELETE /api/transcriptions/bulk` route.

**Acceptance.**
- New transcriptions pre-fill from user defaults (model / language / diarize / translate).
- Typed "DELETE" confirm unlocks the destructive button.
- Bulk delete is atomic on the DB side; orphan storage objects are logged non-fatally.
- Translation-provider select shows only providers that `/translate/models` returns (today: `llm` only).

## 4. Directory tree deltas

```
web/
  app/(app)/
    layout.tsx                               ← reads prefs; sets html data-* attrs
    library/page.tsx                         ← rewritten
    t/[id]/page.tsx                          ← rewired to new DetailShell
    settings/page.tsx                        ← rewritten (no dev panel)
  app/api/
    preferences/route.ts                     ← NEW (GET, PATCH)
    translate/
      segments/route.ts                      ← NEW (POST, proxy SSE)
      insights/route.ts                      ← NEW (POST, proxy SSE)
    transcriptions/
      bulk/route.ts                          ← NEW (DELETE)
      [id]/route.ts                          ← GET extended: translations[]
      [id]/stream/route.ts                   ← extended (slice 5): on `result` SSE, DELETE stale Translation rows
  components/
    shell/
      sidebar.tsx                            ← rewritten
      theme-tabs.tsx                         ← NEW
    library/
      action-bar.tsx                         ← rewritten
      cards-view.tsx                         ← rewritten
      library-header.tsx                     ← rewritten
      library-toolbar.tsx                    ← rewritten
      library-view.tsx                       ← rewritten
      mini-waveform.tsx                      ← rewritten (synthetic)
      status-badge.tsx                       ← restyled
      table-view.tsx                         ← rewritten
      transcript-card.tsx                    ← rewritten
      transcript-row.tsx                     ← removed (folded into table-view)
      use-selection.ts                       ← kept
    new-modal/                               ← NEW folder
      new-modal.tsx
      source-tabs.tsx
      drop-zone.tsx
      model-card.tsx
      language-popover.tsx
      option-chip.tsx
    detail/
      detail-shell.tsx                       ← rewired for translation state
      player-bar.tsx                         ← rewritten
      tab-rail.tsx                           ← rewritten
      chapters-tab.tsx                       ← empty-state touched
      highlights-tab.tsx                     ← empty-state touched
      summary/
        tab.tsx                              ← rewritten
        tldr-card.tsx                        ← NEW (3-mode switcher)
        overview.tsx                         ← rewritten
        key-point-card.tsx                   ← rewritten
        actions.tsx                          ← rewritten
        qa.tsx                               ← NEW
        quotes.tsx                           ← NEW
        side-rail.tsx                        ← NEW
      transcript/
        tab.tsx                              ← rewritten (tri-mode)
        segment.tsx                          ← NEW (side-by-side aware)
        translation-banner.tsx               ← NEW
      export/
        export-popover.tsx                   ← NEW (Player-bar popover)
        export-modal.tsx                     ← restyled (keeps zip/bundle)
        export-format-sidebar.tsx            ← restyled (modal use)
        export-options.tsx                   ← restyled
        export-preview.tsx                   ← restyled
    settings/                                ← NEW folder
      accent-picker.tsx
      theme-toggle.tsx                       ← simplified (was /components/)
      density-toggle.tsx
      profile-section.tsx
      appearance-section.tsx
      defaults-section.tsx
      account-section.tsx
      danger-zone.tsx
    ui/
      dialog.tsx                             ← NEW
      popover.tsx                            ← NEW
      dropdown.tsx                           ← NEW
      tabs.tsx                               ← NEW
      toggle.tsx                             ← NEW
      tooltip.tsx                            ← NEW
      separator.tsx                          ← NEW
      modal.tsx                              ← kept (Dialog base)
      select.tsx                             ← kept
  lib/
    prefs.ts                                 ← NEW (Zod schema, getPreferences)
    accents.ts                               ← NEW (6 palettes, applyAccent)
    translation.ts                           ← NEW (useTranslation hook + merge)
    asr-catalog.ts                           ← extended (+ Scribe Turbo stub)
    big-summary.ts                           ← extended (+ tldr_long field)
    exporters.ts                             ← kept
    exporters/                               ← kept
  prisma/
    schema.prisma                            ← 3 migrations (see §5)
    migrations/
      20260421_user_preferences/
      20260421_translation_cache/
      20260421_tldr_long/                    ← no-op schema; marker-only if big-summary JSON doesn't change schema

api/
  translate.py                               ← NEW (orchestrator + batching)
  translators/                               ← NEW
    __init__.py                              ← registry: catalog / get / list_providers
    base.py                                  ← TranslationBackend Protocol
    llm.py                                   ← LLM backend (live)
    riva.py                                  ← Riva NMT backend (stub)
  insights.py                                ← big_summary() prompt extended
  main.py                                    ← + /translate/segments, /translate/insights, /translate/models
  tests/
    test_big_summary_tldr_long.py            ← NEW
    test_translate_batching.py               ← NEW
    test_translator_protocol.py              ← NEW
    test_llm_backend_retry.py                ← NEW
    test_translate_end_to_end.py             ← NEW
    test_cache_retranslate.py                ← NEW
```

## 5. Data model diffs

Three migrations, sequenced.

### 5.1 Migration A — `20260421_user_preferences` (slice 1)

Adds a nullable `preferences Json` column on `User`. Zod validated server-side.

```prisma
model User {
  // …existing fields…
  preferences Json?
}
```

Zod shape (source of truth in `lib/prefs.ts`):

```ts
const PreferencesSchema = z.object({
  schemaVersion: z.literal(1),
  accent: z.enum(["mint","sage","amber","lilac","coral","electric"]),
  theme: z.enum(["dark","light","system"]),
  density: z.enum(["compact","comfortable"]),
  defaultAsrModel: z.enum(["parakeet-1.1b-rnnt-multilingual","whisper-large-v3"]),
  defaultLanguage: z.string(),
  defaultDiarize: z.boolean(),
  autoTranslateToEn: z.boolean(),
  translationProvider: z.enum(["llm"]),   // extensible; add entries with each new backend
});

const DEFAULTS: Preferences = {
  schemaVersion: 1,
  accent: "mint",
  theme: "system",
  density: "comfortable",
  defaultAsrModel: "parakeet-1.1b-rnnt-multilingual",
  defaultLanguage: "multi",
  defaultDiarize: true,
  autoTranslateToEn: false,
  translationProvider: "llm",
};
```

`getPreferences(userId)` reads the row; if `preferences === null` or parse fails, returns `DEFAULTS` (no write). First successful `PATCH /api/preferences` writes the seeded+merged shape.

### 5.2 Migration B — `20260421_tldr_long` (slice 4)

No schema change — `summaryJson` stays `Json?`. The `BigSummary` TypeScript + Pydantic types grow an optional `tldr_long: string | null`. Legacy rows parse (field absent → undefined → Brief/Full hidden).

```python
class BigSummary(BaseModel):
    tldr: str = Field(min_length=1)
    tldr_long: str | None = None    # NEW, 3-6 paragraphs
    key_points: list[KeyPoint] = Field(min_length=3, max_length=7)
    actions: list[ActionItem] = Field(max_length=10)
    questions: list[str] = Field(max_length=8)
```

Migration exists only as a marker file; no SQL.

### 5.3 Migration C — `20260421_translation_cache` (slice 5)

```prisma
model Translation {
  id           String   @id @default(cuid())
  transcriptId String
  transcript   Transcript @relation(fields: [transcriptId], references: [id], onDelete: Cascade)

  targetLang   String   // "en"; extensible
  provider     String   // "llm"; extensible
  sourceLang   String   // snapshot of detected language at translate-time

  // Per-segment array aligned to transcript.segments by index.
  // [{ id, text, start, end, failed? }]  — text is the ONLY translated field;
  // failed:true rows kept original text with an indicator for the UI.
  segmentsJson Json

  // Translated summary pieces (null until Summary EN toggle fires).
  tldrShort      String?
  tldrLong       String?
  keyPointTitles Json?   // string[] aligned to BigSummary.key_points index

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([transcriptId, targetLang, provider])
  @@index([transcriptId])
}

model Transcript {
  // …existing fields…
  translations Translation[]
}
```

Notes:
- **Per-segment, not per-paragraph** — aligns 1:1 with ASR segments so Side-by-side is a `zip`, not an alignment diff.
- **No translated chapters / actions / questions.** Out of scope for this spec.
- **Retranslate** = `DELETE + POST` on the composite key.
- **Retranscribe invalidation.** `_pipeline_stream` in `api/main.py` emits a `result` event; the Next.js proxy handling that event now also issues `DELETE FROM Translation WHERE transcriptId = ?` (via Prisma) before forwarding.

## 6. API surface

### 6.1 Next.js routes

| Route | Method | Slice | Contract |
|---|---|---|---|
| `/api/preferences` | `GET` | 1 | Returns resolved `Preferences` (defaults merged for unset keys). |
| `/api/preferences` | `PATCH` | 1 | Body = partial `Preferences`. Zod-validated; merged with existing; written. Returns full resolved object. |
| `/api/transcriptions/bulk` | `DELETE` | 6 | No body. Deletes every transcript owned by current user + their storage objects in one transaction. Returns `{ count, errors? }`. |
| `/api/translate/segments` | `POST` | 5 | Body `{ transcriptId, targetLang }`. Reads cache first; on hit streams `{ type:"done", cache:true }` alone; on miss proxies FastAPI SSE, upserts cache on `result`. |
| `/api/translate/insights` | `POST` | 5 | Body `{ transcriptId, targetLang }`. Same cache-first rule; translates `tldr`, `tldr_long?`, `key_points[].title`. |
| `/api/transcriptions/[id]` | `GET` | 5 | Extended: response includes `translations: Translation[]`. |

All other Next.js routes unchanged.

### 6.2 FastAPI endpoints

| Route | Method | Slice | Contract |
|---|---|---|---|
| `/translate/segments` | POST (SSE) | 5 | `{ transcript_id, target_lang, source_lang, provider, segments:[{id,text}] }` → `progress` events (`done/total`), `result` with `{ segments:[{id,text,failed?}] }`, `done`. |
| `/translate/insights` | POST (SSE) | 5 | `{ transcript_id, target_lang, source_lang, provider, tldr, tldr_long?, key_points:[{idx,title}] }` → same event shape, result `{ tldr, tldr_long?, key_point_titles:[{idx,title}] }`. |
| `/translate/models` | GET | 5 | `{ providers:[{id, label, supported_pairs:[{from,to}]}] }`. Riva filtered out unless `RIVA_NMT_ENABLED=1`. |
| `/health` | GET | 5 | Extended: `translate_providers: string[]`, `translation_ready: bool`. |

## 7. Translation subsystem

### 7.1 Protocol (`api/translators/base.py`)

```python
class TranslateItem(TypedDict):
    id: int | str
    text: str

class TranslationBackend(Protocol):
    id: str                                # "llm", "riva", ...
    label: str
    supported_pairs: list[tuple[str, str]]

    def translate_batch(
        self,
        items: list[TranslateItem],
        source_lang: str,
        target_lang: str,
    ) -> list[TranslateItem]: ...
```

### 7.2 Registry (`api/translators/__init__.py`)

Mirrors `api/asr/__init__.py`. Exposes `catalog()`, `get(id)`, `list_providers()`. Adding a new backend = one file + one line in the registry.

### 7.3 LLM backend (`api/translators/llm.py`)

- Reuses `api/llm.py` OpenAI-compatible client.
- One chat completion per batch, JSON mode, temperature 0.2.
- Batch ≈ 3500 chars. Never crosses a segment mid-sentence.
- Two-attempt retry on JSON validation failure (mirrors `insights._chat`). Second attempt adds a strict system adjunct.
- Missing IDs in the response: re-requested in a solo call. Three solo failures → segment marked `failed:true`; original text kept in the cache with a UI indicator.
- Prompt template:

```
You are translating transcript segments from {src} to {tgt}.
Rules:
- Preserve every item's `id` exactly.
- Translate only `text`. Do not editorialize.
- Keep proper nouns unchanged unless standard translations exist.
- Respond ONLY with JSON: {"items":[{"id":N,"text":"..."},...]}.

Items:
1 | <segment text>
2 | <segment text>
...
```

### 7.4 Riva NMT stub (`api/translators/riva.py`)

Real class with real function-id `0778f2eb-b64d-45e7-acae-7dd9b9b35b4d` and real `supported_pairs` shape; `translate_batch` body is `raise NotImplementedError(...)`. Registered in the catalog but filtered from `/translate/models` unless `RIVA_NMT_ENABLED=1`.

### 7.5 End-to-end flow

```mermaid
sequenceDiagram
    participant UI
    participant Next as Next.js /api/translate/segments
    participant Fast as FastAPI /translate/segments
    participant LLM
    participant DB

    UI->>Next: POST {transcriptId, targetLang}
    Next->>DB: find Translation where (tid, lang, provider)
    alt cache hit
      Next-->>UI: SSE { type:"done", cache:true, row }
    else miss
      Next->>Fast: POST {segments, src, tgt, provider}
      loop each batch
        Fast->>LLM: chat.completions.create(JSON mode)
        LLM-->>Fast: {items:[{id,text}]}
        Fast-->>Next: SSE progress
        Next-->>UI: forward event
      end
      Fast-->>Next: SSE result
      Next->>DB: upsert Translation row (atomic, post-stream)
      Next-->>UI: forward done { cache:false }
    end
```

Cache write happens **after** the final `result` event so a cancel / disconnect mid-stream never persists a partial row.

### 7.6 Client hook (`web/lib/translation.ts`)

```ts
function useTranslation(transcriptId: string, targetLang: "en"): {
  segments: TranslatedSegment[] | null;
  tldr: string | null;
  tldrLong: string | null;
  keyPointTitles: Record<number, string> | null;
  state: "idle" | "loading" | "streaming" | "done" | "error";
  progress: { done: number; total: number } | null;
  error: string | null;
  retranslate(): Promise<void>;
}
```

- Initial values hydrate from `translations[]` in the detail page's server-side fetch.
- On first switch to Translation / Side-by-side → fires `POST /api/translate/segments`.
- On first Summary EN toggle → fires `POST /api/translate/insights`.
- Hook dedupes concurrent requests by `(transcriptId, targetLang)`.
- Abort on unmount via `AbortController`; BE finishes the in-flight batch but drops the rest.

### 7.7 Extensibility check

Adding Gemini 2.0 Flash later:
1. New file `api/translators/gemini.py`.
2. Register in `__init__.py`.
3. Add `"gemini-2.0-flash"` to the `translationProvider` enum in `lib/prefs.ts`.
4. Settings provider `<select>` auto-picks up `/translate/models`.

No UI changes, no DB changes, no route changes.

## 8. Error paths, edge cases, legacy behavior

| Scenario | Detection | UI behavior | Slice |
|---|---|---|---|
| Legacy transcript missing `tldr_long` | `bigSummary.tldr_long === undefined` | TldrCard falls back to 2-mode (TL;DR only, no switcher). | 4 |
| Legacy `summaryJson` with pre-redesign shape | Zod parse fails in `parseBigSummary` | Error strip with "Regenerate summary" button; Overview falls back to raw TL;DR as plain text. | 4 |
| Translation partial failure (1+ batches) | BE emits `{type:"error", segment_id}` per failed seg | Segment renders original text italic + inline `↻` retry button; peers render normally. Cache row stored with `failed:true` on those indices. | 5 |
| Translation total failure (all batches) | BE emits `{type:"error", fatal:true}` or proxy fails | Transcript tab banner turns red: "Translation failed · {reason}". Original view still works. Retranslate visible. Nothing written to cache. | 5 |
| LLM provider unreachable | Exception in `translators/llm.py` | Same as total failure + Settings health badge shows "llm: unreachable". | 5 |
| Retranscribe while translation cached | Segment IDs change | Cache rows force-deleted on the retranscribe `result` event in `_pipeline_stream`'s Next.js proxy. | 5 |
| Preferences missing (new user) | `User.preferences === null` | `getPreferences` returns defaults; first PATCH seeds row. | 1 |
| Preferences shape drift | `schemaVersion` mismatch / Zod fail | Server 500 on `GET /api/preferences`; client falls back to defaults; telemetry log. Next PATCH overwrites with valid shape. | 1 |
| Bulk delete partial failure | Any `deleteTranscriptObjects` throws | DB rows rollback; orphan storage logged non-fatally. Response `{ count, errors: [ids] }`. Partial-success toast. | 6 |
| Folder deleted while viewing filtered Library | Prisma relation `onDelete: SetNull` | `/library?folderId=X` returns 0 rows; "Folder no longer exists — showing all transcripts" notice + redirect to `/library`. | 2 |
| Language picker mismatch vs model caps | `asr-catalog.ts` | Unsupported entries disabled in popover; tooltip "Not supported by {model}". Default falls back to `multi` on model swap. | 2 |
| Parakeet + Translate-to-EN toggled | `supportsTranslate: false` | Chip disabled at 35% opacity; tooltip "Not available on Parakeet — use Whisper". | 2 |
| FastAPI unreachable during new transcription | Fetch throws | Transcript row → `status:"failed"`, `error:"backend_unreachable"`; library row shows ERROR pill + Retry on hover. | 2 |
| FastAPI unreachable during translation | Same | Banner: "Translation backend unreachable. Original transcript is fine." Retranslate retries. | 5 |
| User switches view mid-translation stream | Hook stays subscribed | Stream continues to completion; cache writes on `done`; switching back shows completed state. No duplicate requests (dedupe by key). | 5 |
| User closes tab mid-stream | AbortController fires | BE finishes in-flight batch, drops rest. No partial write. | 5 |
| "Delete all transcripts" confirm mistyped | Zod check on exact `"DELETE"` | Button disabled until exact match. | 6 |

### SSR theme flash

Prefs are server-read in `layout.tsx`; `<html data-theme data-accent data-density>` is correct on first paint. `accents.ts` emits inline `<style>` with CSS vars from the server. For `theme:"system"`, a `<script nomodule>` one-liner reads `matchMedia` and flips `data-theme` before hydration — standard anti-flash pattern.

### Accent swap mid-session

Accent change via Settings writes to `PATCH /api/preferences` **and** calls `applyAccent()` locally for instant feedback. On PATCH failure, toast + revert. `BroadcastChannel('scribe-prefs')` syncs open tabs without reload.

### Backward-compatible rollout

Each slice ships drop-in. No feature flags. Old components move to `.deprecated` paths within their slice PR, then are deleted at slice end. Bisect is the rollback tool.

## 9. Testing strategy

Backend: pytest. Frontend: type-check + manual QA + `/browse` skill for visual parity. No new frontend test framework.

### 9.1 Backend unit tests (new)

| Test | Slice | What it proves |
|---|---|---|
| `test_big_summary_tldr_long` | 4 | New field present; 3–6 paragraphs; same language as `tldr`. Legacy JSON without the field still parses. |
| `test_translate_batching` | 5 | Given 50 fake segments, batches sum to full count; no segment crosses a batch; char budget respected. |
| `test_translator_protocol` | 5 | Register `FakeBackend`; `catalog()`, `get("fake")`, `list_providers()` round-trip. |
| `test_llm_backend_retry` | 5 | Invalid JSON on attempt 1, valid on attempt 2 → passes. Three failures → `BackendError`. |
| `test_translate_end_to_end` | 5 | Fake backend with deterministic output; POST → SSE → result; cache upsert happens exactly once, after the final `result` event. |
| `test_cache_retranslate` | 5 | DELETE + POST replaces existing row; composite key `(transcriptId, targetLang, provider)` upheld. |

### 9.2 Next.js route contracts

Zod schemas in `lib/prefs.ts` + `lib/translation.ts` are source of truth. Enforcement = TypeScript + `prisma validate` + `next build`.

### 9.3 Frontend manual QA

Every slice PR ships a short manual test plan in the description. Example for Slice 5:

1. Open a Russian transcript. Switch Transcript tab to Translation → streams in, progress visible, cache row written.
2. Reload. Translation renders immediately from cache.
3. Click Retranslate. Banner resets, fresh stream replaces the row.
4. Click Summary EN toggle. TL;DR + key-point titles flip to EN; side-rail "Language" stays at source.
5. Switch to Side-by-side. Two columns, timestamps aligned.
6. Force-error: invalid `LLM_BASE_URL`. Banner red; Original view still works.

### 9.4 Regression bars

- `/api/transcriptions/[id]/export` produces **byte-identical** output on the Original path (binary diff of docx / pdf before vs after slice 3).
- `/transcribe/run` and `/transcribe/youtube` SSE event shapes unchanged.
- `next build` green on every slice PR.
- `mypy` / `ruff` clean on BE changes.

## 10. Skills to pull in during implementation

Per the user's request, the following skills are referenced by the implementation plan (not invoked during brainstorming):

- **`/frontend-design`** — used when building slice 1 foundation + any new primitive in `components/ui/`.
- **`/next-best-practices`** — referenced for Next.js 16 App Router patterns: server components reading prefs, client islands, SSE streaming via proxy, route handlers.
- **`/ui-ux-pro-max`** — referenced for density, color systems, accessibility, and interaction states across slices 2–6.
- **`/vercel-react-best-practices`** — referenced in every slice's review step for component structure, hooks usage, accessibility, performance, and TypeScript patterns.
- **`/shadcn`** — not used. Decision locked: hand-rolled primitives only.

## 11. Out-of-scope (explicit)

- Global `⌘K` command palette (chip is decorative; only focuses search input).
- User-selection transcript highlights with `H` hotkey.
- Density visual branches (toggle and pref ship; spacing tokens don't differ).
- DeepL / Google / Gemini / GPT-4o-mini translation backends (Riva NMT is a stub file only; LLM is the only live backend).
- Third ASR backend "Scribe Turbo" (disabled placeholder only).
- Plan-tier billing, minutes tracking (placeholder pill in Settings only).
- Translated chapter titles, action items, or Q&A answers (not shown in the mock).
- User-initiated highlight creation (current LLM highlights preserved as-is).

## 12. Density clarification (Q7b)

The user answered "complete not implement density" — interpreted as: **ship the Settings toggle UI and persist the `density` preference to the DB, but do not wire visual branches.** A future slice (not part of this spec) flips `data-density` consumers across the app.

If that interpretation is wrong, fix here before plan is written.

## 13. Slice ordering (locked)

1. Foundation
2. Library + New-modal
3. Detail + Player + Export
4. Summary rework
5. Translation subsystem
6. Settings completion

## 14. Definition of done

- All six slices merged to `main`.
- All new backend tests green.
- Legacy transcripts still render end-to-end (Summary, Transcript, Detail surfaces).
- A net-new transcription produces `tldr_long`, default-language pre-fill works, the EN toggle streams and caches translations.
- Settings reflect all user prefs; theme / accent / density survive device swap.
- "Delete all transcripts" works end-to-end with typed confirm.
