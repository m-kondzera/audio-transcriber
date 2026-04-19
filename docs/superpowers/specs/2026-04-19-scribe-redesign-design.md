# Scribe Redesign — Design Spec

**Date:** 2026-04-19
**Branch:** `main` (working from)
**Source:** `.design-ref/project/` (Claude Design handoff bundle, "Scribe existed" project)

## Goal

Match the design pack pixel-for-pixel in the existing Next.js 16 / FastAPI codebase, extending both the web UI and the Python backend where the design requires functionality the app does not yet have. The design medium is HTML/CSS/JS prototypes (`atoms.jsx`, `library.jsx`, `detail.jsx`, `data.jsx`, `sidebar.jsx`, `index.html`, `styles.css`); the implementation target is the existing React/TypeScript components under `web/components/` and the FastAPI service under `api/`.

## Confirmed scope decisions

| # | Decision | Choice |
|---|----------|--------|
| 1 | Summary extension scope | **Full extension.** Rewrite the Python LLM call to return `{tldr, key_points[{title, detail, time}], actions[{text}], questions[]}`; add a JSON column on `Transcript`; expose action-item completion state via PATCH; build the Big Summary view exactly as designed. |
| 2 | Export formats | **All six.** Keep txt/srt/vtt/json. Add DOCX, PDF, and ZIP bundling for multi-select. |
| 3 | Detail page layout | **Full tabs.** Replace single-page layout with 4 tabs (Summary / Transcript / Chapters / Highlights). Sticky PlayerBar lives below the header so it persists across all tabs. Right-side `<InsightsPanel>` is removed; chapters/highlights become full tabs. |
| 4 | Library views | **Cards + Table only.** Skip the design's List view per user direction. |
| 5 | Share action | **Hide entirely.** No public sharing in the app today; drop the Share button from the action bar and overflow menu. |
| 6 | Existing data migration | **Wipe.** No production users yet, so we run a fresh Prisma migration that drops the old `summary` column and creates `summaryJson` + `actionsState`. No backfill needed. |
| 7 | Pages restyled | **Library + Detail + Settings + New.** Settings and New aren't in the design pack; they get the same visual language (tokens, surfaces, button styles) without inventing new IA. |

## Implementation approach

**Vertical slices by user-visible feature.** Each slice is independently shippable, builds on the previous one, and can be reverted in isolation. Single branch, 5 commits, one PR at the end. No feature flags — there are no production users to stage for.

### Slice ordering

1. **Library** — Cards + Table views, sort, hover quick-actions, status badges + mini-waveform, ActionBar with Export submenu (txt/srt/vtt/json), Move, Copy, Rename, Delete. Splits oversized `library-view.tsx` into focused files.
2. **Detail shell** — Tabs, sticky PlayerBar below header, prominent Export button + ⋯ overflow. Removes right-side InsightsPanel. Splits `transcript-runner.tsx` into a hook + shell.
3. **Big Summary backend + UI** — New Pydantic schema and LLM prompt, new JSON columns, action-item PATCH, Big Summary view with TL;DR + Key Points + sub-tabs (Actions / Q&A) + side rail.
4. **Rich Export modal** — Format sidebar + options grid + live preview pane. Adds DOCX (`docx` npm), PDF (`@react-pdf/renderer`), ZIP (`archiver`).
5. **Settings + New polish** — Same dark/glass/accent treatment, no functional changes.

---

## File architecture

New top-level structure under `web/components/`, organized by page-area, not by component-kind:

```
web/components/
  library/
    library-view.tsx           shell: state + view switch (≤120 lines)
    library-header.tsx         h1 + search + view-switcher + sort + Select toggle + New
    cards-view.tsx             grid of TranscriptCard
    table-view.tsx             dense table rows
    transcript-card.tsx        single card (status badge, mini-wave, hover actions)
    transcript-row.tsx         single table row
    action-bar.tsx             floating bar shell + sub-menus (export/move)
    use-selection.ts           selection set hook (toggle/clear/all)
    mini-waveform.tsx          shared deterministic waveform from id
    status-badge.tsx           lifted out of current library-view.tsx
  detail/
    detail-shell.tsx           header + sticky PlayerBar + tab-rail + tab content
    detail-header.tsx          back, title (rename), meta chips, Export, ⋯
    player-bar.tsx             rewind / play / forward / waveform / time / 1.0×
    tab-rail.tsx               4 tabs with counts
    summary-tab.tsx            Big Summary view (TL;DR + Key Points + sub-tabs)
    transcript-tab.tsx         segment list with the current SegmentList inside
    chapters-tab.tsx           chapter cards with active state
    highlights-tab.tsx         large pull-quote cards
    summary/
      tldr-block.tsx
      key-point-card.tsx
      actions-section.tsx
      questions-section.tsx
      summary-side-rail.tsx    At-a-glance + Pull quotes + Speakers
    export-modal/
      export-modal.tsx         shell + format sidebar + footer
      export-options.tsx       checkboxes grid
      export-preview.tsx       per-format preview pane
    use-transcription-stream.ts SSE hook (lifted from transcript-runner.tsx)
    use-detail-state.ts        currentTime / playing / activeTab
```

### Files retired

- `transcript-runner.tsx` — split: streaming logic → `use-transcription-stream.ts`; everything else → `detail-shell.tsx` + child tab components.
- `insights-panel.tsx` — deleted (Chapters & Highlights become tabs).
- `summary-hero.tsx` — deleted (replaced by `summary-tab.tsx` + side rail).
- `export-menu.tsx` — deleted (replaced by header Export button → modal).

### Files kept

- `detail-overflow.tsx` — kept; only the Share item is removed.
- `move-to-folder.tsx`, `rename-title.tsx` — used by the new header.
- `segment-list.tsx`, `waveform-player.tsx` — embedded inside the new tab components and PlayerBar respectively.
- `sidebar.tsx`, `new-folder-button.tsx`, `delete-transcript.tsx` — unchanged.

### Backend (`api/`)

- `insights.py` keeps `summarize() / chapters() / highlights()` for the per-kind regenerate routes, but adds `big_summary(segments) -> BigSummary | None` for the new combined call.
- `main.py` updates `_emit_insights()` to fire one `kind=big_summary` SSE event in place of the current `kind=summary` event.
- `POST /insights/big_summary` mirrors the existing per-kind regenerate route.

---

## Slice 1 — Library

### Component contracts

- `LibraryView({ transcripts, q, folderId })` — server component passes data; client shell owns view + selection + sort state. Persists `view` and `sort` to `localStorage` under `scribe.view` / `scribe.sort`.
- `LibraryHeader({ count, folderName, query, sort, view, bulkMode, onChange* })` — pure render; emits change callbacks.
- `CardsView({ items, selected, bulkMode, onToggle, onOpen })` — grid of `<TranscriptCard>`. Click semantics: bulk-mode → toggle selection; otherwise → navigate to `/t/[id]`. Uses `<Link>` so middle-click / cmd-click work.
- `TableView({ items, selected, bulkMode, onToggle, onOpen })` — same prop shape, denser grid layout matching the design's `TableView`.
- `TranscriptCard({ t, isSel, bulkMode, onToggle })` — owns hover quick-actions (Export shortcut + More). Renders `<StatusBadge>`, snippet, `<MiniWaveform id={t.id} />`, language/duration chips, relative time.
- `ActionBar({ items, onClear, onSelectAll, allSelected })` — internal state for which sub-menu is open (export / move). Click-outside closes. In Slice 1, Export submenu is direct downloads of txt/srt/vtt/json; Slice 4 swaps in the modal.
- `useSelection()` — `{ selected, toggle, clear, selectAll, has }`. Pure hook, testable in isolation.

### Sort

- Modes: `recent` (default; `createdAt desc`), `duration` (`durationSec desc`).
- Client-side over the already-fetched 200-row window. Server-side sort is out of scope.

### Search

- Stays as form-submit GET to `/library?q=…&folderId=…`. Server filters via Prisma (`OR: [{ title: contains q }, { text: contains q }]`).
- Adds the visual `⌘K` kbd hint. No global hotkey wiring in this slice.

### Status badges + mini-waveform

- `<StatusBadge status progress />` lifts to `web/components/library/status-badge.tsx`.
- `<MiniWaveform id height />` is deterministic: hash `id` to a fixed bar pattern. Port `waveSeed` from `.design-ref/project/atoms.jsx` to `web/lib/waveform.ts`. No real audio analysis — pure visual filler.

### Hover quick-actions

- Cards and rows show Export shortcut + More on hover.
- In Slice 1, Export shortcut = download `txt` directly (sensible default). Slice 4 replaces with modal trigger.
- More = enter bulk mode + select this row.

### Persisted state

- `scribe.view` (cards | table)
- `scribe.sort` (recent | duration)

### Out of scope for this slice

- Keyboard shortcut wiring (cmd-K).
- Drag-to-folder.
- Infinite scroll.
- Server-side sort.

---

## Slice 2 — Detail shell

### Routing & data flow

`/t/[id]/page.tsx` stays as a server component that loads the Transcript row and passes everything to a single client `<DetailShell>` instead of today's `<TranscriptRunner>`.

### Component contracts

- `DetailShell({ transcript, initialSegments, initialChapters, initialHighlights, initialSummaryJson })` — owns: `activeTab`, `currentTime`, `playing`, plus all SSE-driven state via `useTranscriptionStream(id)`. Renders header → sticky PlayerBar → tab rail → active tab.
- `useTranscriptionStream(id)` — extracted verbatim from current `transcript-runner.tsx` (lines 115–243). Returns `{ status, progress, stage, segments, summaryJson, chapters, highlights, asrModel, asrFallback, regenerate(kind), retry() }`. AbortController, `__transcript_runner_abort__` marker, and `streamNonce` retry trigger move into this hook unchanged. Pure side effect; no JSX.
- `useDetailState({ durationSec })` — `{ currentTime, setCurrentTime, playing, setPlaying, activeTab, setActiveTab, seekAndPlay(sec), jumpToTab(tab, sec) }`. `jumpToTab` is the cross-tab navigation primitive: a Key Point's "play" chip sets time + flips to Transcript tab + starts playback.
- `DetailHeader({ transcript, onExport, onRename, onMoveFolder, onDelete })` — back button, inline-rename title, meta chips (lang / duration / speakers / Diarized / asrModel mono), prominent Export button (opens modal), `<DetailOverflow>` (existing, Share removed).
- `PlayerBar({ src, durationSec, currentTime, playing, onSeek, onTogglePlay, onSpeed })` — sticky `top-16`, full-width waveform with click-to-seek (port the waveSeed-driven bars from design's `PlayerBar`), -15s/+15s buttons, big play/pause, time/remaining/total, 1.0× speed pill cycling 0.75 / 1 / 1.25 / 1.5. Wraps the existing `WaveformPlayer` for the audio element + analyzer.
- `TabRail({ active, counts, onChange })` — 4 tabs with the underline-on-active style from `.design-ref/project/styles.css` (`.tab-underline.is-active::after`). Counts come from `segments.length / chapters.length / highlights.length`. Summary tab has no count.
- `TranscriptTab({ segments, currentTime, onSeek, editable })` — wraps the existing `<SegmentList>` with the design's "With speakers / Paragraphs" toggle + Timestamps + Auto-scroll checkboxes. Auto-scroll calls `scrollToTime` on segment-list ref when active segment changes.
- `ChaptersTab({ chapters, currentTime, onJump })` and `HighlightsTab({ highlights, onJump })` — straightforward render of the design's chapter cards and pull-quote cards.
- `SummaryTab` — placeholder shell in this slice (renders TL;DR from existing string `transcript.summary` if present, else "No summary yet" with Generate button). Filled out in Slice 3.

### State seam

The hook owns *what data exists*; the shell owns *what's currently displayed*. Cross-tab actions (jump-to-time from a Key Point) pass through the shell so the hook stays UI-unaware.

### Loading / error / processing states

- `status ∈ {pending, processing}` and segments empty: render existing `<ProgressPanel>` full-bleed inside the active tab. Tab rail stays clickable.
- `status === "failed"`: existing failure banner + Retry button at top of every tab.
- `asrFallback === true`: existing `<FallbackBanner>` once at top of `<DetailShell>` (not per-tab).

### Export button (this slice)

Slice 2 introduces a minimal `<ExportModal>` shell at `web/components/detail/export-modal/export-modal.tsx` containing only four direct-download buttons (txt/srt/vtt/json) wired to the existing `/api/transcriptions/[id]/export?format=…` route. The shell establishes the open/close lifecycle and modal frame; Slice 4 swaps the body for the format sidebar + options + preview without changing the open/close contract.

### Persisted state

- `scribe.detail.tab` — last active tab
- `scribe.detail.transcript-mode` — with-speakers vs paragraphs
- `scribe.detail.timestamps` — boolean
- `scribe.detail.autoscroll` — boolean
- `scribe.detail.speed` — number (0.75 / 1 / 1.25 / 1.5)

Per-transcript state (currentTime, activeTab) is *not* persisted across loads.

### Files retired in this slice

`transcript-runner.tsx`, `insights-panel.tsx`, `summary-hero.tsx`, `export-menu.tsx` — each deleted, not stubbed.

---

## Slice 3 — Big Summary backend + UI

### Backend: Pydantic models

In `api/insights.py`:

```py
class KeyPoint(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    detail: str = Field(min_length=1)
    time: float                                  # seconds, snapped to a segment.start

class ActionItem(BaseModel):
    text: str = Field(min_length=1)

class BigSummary(BaseModel):
    tldr: str = Field(min_length=1)              # 3–6 sentences
    key_points: list[KeyPoint] = Field(min_length=3, max_length=7)
    actions: list[ActionItem] = Field(max_length=10)   # may be empty
    questions: list[str] = Field(max_length=8)         # may be empty
```

### Backend: `big_summary(segments)`

- Single LLM call (cost-conscious — one transcript context vs four).
- Prompt: "Read this transcript outline (`i | start | end | text`). Produce TL;DR (3–6 sentences, source language); 3–7 key points with `time` aligned to one of the listed segment starts; up to 10 action items inferred from speakers' commitments (omit if none); up to 8 core questions the discussion addressed (omit for monologues)."
- Same validate-and-retry-once pattern as existing `chapters()`.
- Time snapping reuses `_snap_to_boundary(t, boundaries, tol=0.5)` from `insights.py`.
- Failure mode: two invalid LLM responses → fall back to `summarize()` for TL;DR-only, leaving `key_points / actions / questions` empty. UI degrades gracefully.

### Backend: pipeline integration

- `_emit_insights()` in `main.py` fires one `{type: "insight", kind: "big_summary", status: "done", data: {...}}` SSE event in place of the current `kind: "summary"` event.
- Chapters + highlights events stay as-is.
- New route `POST /insights/big_summary` mirrors the existing per-kind regenerate route.

### Data model

Single Prisma migration `20260419_big_summary` (run via `prisma migrate reset --force` in dev, no production users):

- Drop `Transcript.summary` (`String?`).
- Add `Transcript.summaryJson` (`Json?`).
- Add `Transcript.actionsState` (`Json?`) — `{ "<index>": true }` for completed action items.

**Why separate `actionsState`** rather than embedding `done` in `summaryJson`: regeneration replaces `summaryJson` wholesale; user check marks survive because they live in `actionsState`. Trade-off: if regeneration rewrites action items, completed state may attach to a semantically different item. Acceptable since user can uncheck.

### Web parsing helper

`web/lib/big-summary.ts`:

```ts
export type KeyPoint = { title: string; detail: string; time: number };
export type ActionItem = { text: string };
export type BigSummary = {
  tldr: string;
  keyPoints: KeyPoint[];
  actions: ActionItem[];
  questions: string[];
};
export function parseBigSummary(json: Prisma.JsonValue | null): BigSummary | null;
```

Uses zod parse, returns null on failure.

### Frontend components

- `SummaryTab({ summary, actionsState, segments, transcript, onJump, onRegenerate, onToggleAction })` — owns sub-tab state (`overview | actions | questions`).
- `TldrBlock({ tldr, durationSec, wordCount })` — section label + prose at `prose-summary` style (17px / 1.75 line-height).
- `KeyPointCard({ point, index, onJump })` — numbered chip (`01`, `02`, …), title, collapsible detail (default open), play-button chip with `formatDuration(point.time)`. Click play → `onJump(point.time)` → shell flips to Transcript tab + seeks + plays.
- `ActionsSection({ actions, actionsState, onToggle })` — checkable list. `onToggle(idx)` → optimistic local update + `PATCH /api/transcriptions/[id]` with `{ actionsState }`.
- `QuestionsSection({ questions })` — numbered Q1/Q2/Q3 list.
- `SummarySideRail({ transcript, segments, summary, onJumpHighlight })` — three glass cards:
  - **At a glance**: duration / words (computed from segments) / speakers / language / chapters / reading time (~words/220).
  - **Pull quotes**: top 3 from `highlights[]`. Click → `seekAndPlay`.
  - **Speakers**: derived from segments — unique speaker IDs, color-coded via the same hash from `segment-list.tsx` (lifted to `web/lib/speakers.ts`), with speaking percentage = `sum(end-start where speaker=X) / total`. Rename button is decorative in this slice.

Sub-tab "Actions" badge count = `actions.filter((_, i) => !actionsState[i]).length`.

### Action-item PATCH

`PATCH /api/transcriptions/[id]` already accepts `title` / `folderId` / `segments`. Extend to accept `actionsState: Record<string, boolean>`. Validation: keys must be numeric strings, values boolean.

### Out of scope for this slice

- Speaker rename functionality (decorative button only).
- Reading-time configurability (fixed at 220 wpm).

---

## Slice 4 — Rich Export modal

### Format support matrix

| Format | Generated where | Library used |
|--------|-----------------|--------------|
| txt    | Server (`exportSegments`) | none — already done |
| srt    | Server | none |
| vtt    | Server | none |
| json   | Server | none |
| docx   | Server (`runtime: nodejs`) | `docx` (npm) |
| pdf    | Server | `@react-pdf/renderer` |
| zip    | Server, multi-select bundle | `archiver` |

**Why these libs**: `docx` and `@react-pdf/renderer` are mature, pure-JS, work in Vercel's Node runtime without binaries. `pdf-lib` is leaner but doesn't lay out flowing text well; `@react-pdf/renderer` lets us reuse JSX-style component structure for the report layout.

### API surface

**Existing route extended:**

`GET /api/transcriptions/[id]/export?format=<fmt>&opts=<base64-json>`

- `format` enum widens to `txt | srt | vtt | json | docx | pdf`.
- `opts` carries `{ timestamps, speakers, chapters, summary, highlights }`. Decoded server-side. Defaults: `timestamps=true, speakers=true, chapters=true, summary=false, highlights=false`.
- Server delegates to `exporters.ts` for text formats, `exporters/docx.ts` and `exporters/pdf.tsx` for the binary formats.

**New route for ZIP bundle:**

`POST /api/transcriptions/export-bundle`

- Body: `{ ids: string[], format: ExportFormat, opts? }`.
- Streams a zip via `archiver` directly (`Content-Type: application/zip`), one file per id named `<safeTitle>.<ext>`.
- Auth check pulls only transcripts owned by current user; unknown ids silently dropped.
- Cap at 50 ids per request.

### Modal contracts

- `ExportModal({ open, onClose, transcript, multiSelect? })` — renders nothing when `!open`. `multiSelect` is the array of ids when launched from the library ActionBar; otherwise single-id mode bound to `transcript`.
- `ExportFormatSidebar({ value, onChange })` — six pill-buttons matching design's `FORMATS` list (label + 1-line desc + uppercase ext chip).
- `ExportOptions({ format, opts, onChange })` — checkbox grid; some checkboxes disabled per format.
- `ExportPreview({ format, transcript, opts })` — generates ~120 lines of preview client-side using the same text formatters from `exporters.ts`. For docx/pdf, shows a pre-rendered structural diagram (the design's static report-shape preview), not the live binary.
- `ExportFooter({ format, multiSelect, onCancel, onDownload })` — filename hint, Cancel ghost button, big accent Download button.

### Wire-up changes

- **Detail header Export button** → opens `<ExportModal transcript={t} />`.
- **Library `<ActionBar>` Export button** → opens `<ExportModal multiSelect={selectedIds} />`. Replaces the direct-download submenu. The "individual files" multi-export option is dropped — Bundle as .zip is the one path.
- **Card hover Export shortcut** → opens `<ExportModal transcript={t} />` (replaces Slice 1's direct txt download).

### Performance & failure modes

- Server runtime stays `nodejs`.
- DOCX/PDF generation is synchronous and runs inside the request — typical transcripts (10–60k words) finish well under 5s. Vercel Functions default timeout is 300s.
- ZIP streams as it builds; no full-archive buffering.
- Export errors return JSON `{ error }` with status; modal shows inline error and preserves user's options.

### Out of scope for this slice

- Email-export-link flow.
- Format-specific styling controls (font, page size).
- Background job queue.

---

## Slice 5 — Settings + New polish

Design pack is silent on these pages; the goal is *match the same visual language* without inventing new IA.

### Tokens & primitives reused (no invention)

- Surfaces: existing `--background / --surface / --overlay-1/2/3 / --border` from `globals.css`.
- Buttons: Sidebar's accent-pill style (gradient + inset white highlight + green glow shadow) for primary; `glass-panel` for secondary surfaces.
- Headers: same sticky 64px pattern as Library/Detail (`h-16 border-b border-overlay-1 bg-background/60 backdrop-blur-xl`).
- Form fields: existing `var(--overlay-1)` background + `var(--overlay-2)` border + accent focus ring.

### Settings page

- Sticky header with title "Settings".
- Sections become `glass-panel` cards with `rounded-2xl` + 1px border.
- Existing logical sections (Insights, ASR config, Account if any) keep their fields and order — only chrome changes.
- Toggle controls and selects swap to the design's pill style (matches the Library view-switcher).

### New transcription page

- Sticky header.
- Form gets the `glass-panel` card treatment with two segmented modes (Upload / YouTube) styled like the Detail tab rail.
- Upload dropzone: dashed `border-overlay-2`, accent on hover/active.
- ASR model + language + diarize/translate controls: same pill toggles as Library.
- Submit button: accent gradient pill (matches Sidebar's "New transcription" + Library's "New" button).

### Files touched

- `web/app/(app)/settings/page.tsx` (and any client subcomponents) — class-only changes.
- `web/components/new-form.tsx` — class-only changes.

### Out of scope

- Changing fields, adding settings, restructuring the form, editing copy. Pure visual pass.

---

## Cross-cutting: error handling

| Layer | Behavior |
|-------|----------|
| `useTranscriptionStream` | SSE `error` event → `status='failed' + error`. Network failure → same. Existing AbortController + marker pattern preserved verbatim. |
| `regenerate(kind)` | Per-card state machine `idle → loading → error/idle`. Failure shows inline retry on that section only; other tabs unaffected. |
| Action-item PATCH | Optimistic UI update. Failure → rollback local state + toast "Couldn't save"; not modal. |
| Export modal | Per-request `try/catch`; failure renders inline red banner inside modal, options preserved. |
| Bundle endpoint | Streaming archive: mid-stream failure aborts the response with `archive.abort()`. Pre-flight validates ownership of all ids. |
| Big-summary backend | Validate-and-retry-once. Two failures → return `None` → SSE `insight error` → UI shows "Couldn't generate" with regenerate button. |

**Trust boundaries**: server validates `format`, `opts`, `actionsState` shape and ownership of every id. Client trusts server-returned `summaryJson` shape only after passing the parser's zod check.

## Cross-cutting: testing

**Backend (`api/tests/`)** — pytest, follows existing pattern:

- `test_big_summary.py` — feed a fixture transcript outline, mock LLM with valid + invalid + retry-then-valid responses, assert pydantic validation, time-snapping, fallback to single-paragraph on double failure.
- `test_export_docx.py`, `test_export_pdf.py` — render a fixture transcript, parse the output (docx via `python-docx` for assertion, PDF via `pypdfium2` text extraction) and assert presence of speakers/chapters/timestamps when those opts are on.

**Frontend** — light:

- Type checks (`tsc --noEmit`) for prop contracts.
- Manual UI dogfood per slice using `/qa` (gstack) on the dev server with before/after screenshots.
- One integration smoke per slice via `/browse`: upload a fixture mp3 → wait for processing → verify Library list → open detail → click each tab → trigger an export.

Adding Vitest + React Testing Library is a follow-up, not part of this redesign.

## Cross-cutting: rollout

Single branch, 5 commits (one per slice). Each slice independently revertable. No feature flags. After all 5 commits land, single PR for review, then merge.

---

## Open follow-ups (not in this spec)

- Vitest + RTL setup for the `web/` workspace.
- Speaker rename UX (decorative button placeholder in Slice 3).
- Global cmd-K command palette (visual hint only in Slice 1).
- Email/share-link flow (Share button removed in this redesign).
- Server-side library sort and pagination beyond 200 rows.
