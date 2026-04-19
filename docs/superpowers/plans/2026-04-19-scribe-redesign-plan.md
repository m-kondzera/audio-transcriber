# Scribe Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the Next.js 16 + FastAPI Scribe app to parity with the `.design-ref/project/` handoff — Library Cards+Table, Detail tabs with sticky PlayerBar, Big Summary backend + UI, rich Export modal, and Settings/New polish.

**Architecture:** Five vertical slices on a single branch, one commit per slice. Frontend reorganized by page-area (`web/components/library/`, `web/components/detail/`) with focused files (<150 lines each). Backend replaces three separate insight calls (`summarize`, `chapters`, `highlights`) during initial transcription with two: one new `big_summary()` (returns `{tldr, key_points, actions, questions}`) plus `chapters`/`highlights` unchanged. Prisma migration drops `summary` and adds `summaryJson` + `actionsState` (Postgres `Json`). Export widens to docx/pdf/zip.

**Tech stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Prisma 6 + PostgreSQL, FastAPI + Python 3, pytest. Existing deps already include `wavesurfer.js`, `zod@^4`, `lucide-react`. New deps in Slice 4: `docx`, `@react-pdf/renderer`, `archiver` (+ `@types/archiver`).

---

## Spec discrepancies — read before starting

1. **Pytest `test_export_docx.py` / `test_export_pdf.py`** (spec: "Cross-cutting: testing"). DOCX/PDF generation in Slice 4 lives in the Next.js server using JS libs (`docx`, `@react-pdf/renderer`). Running those from pytest would require a Node subprocess; brittle and low ROI. **Deviation:** skip the pytest docx/pdf suites; rely on manual `/qa` dogfood per Slice 4 Task 9. `test_big_summary.py` (Slice 3) **is** in pytest and follows the existing pattern.
2. **Prisma provider** — stored auto-memory mentions SQLite/local-first, but `web/prisma/schema.prisma` uses `postgresql`. All migrations assume Postgres and use native `Json` columns.
3. **Old `summary` API surface** — spec says the backend emits `kind: "big_summary"` "in place of" the current `kind: "summary"`. Interpret this end-to-end: drop the `summary` string column, drop the `POST /insights/summary` regenerate path (both backend and Next.js), and replace the SSE event kind. `chapters` / `highlights` kinds stay.

---

## File architecture reference

```
web/components/
  library/
    library-view.tsx            shell: state + view switch
    library-header.tsx          h1, search, view switcher, sort, Select, New
    cards-view.tsx              grid of TranscriptCard
    table-view.tsx              dense table rows
    transcript-card.tsx         single card (status badge, mini-wave, hover)
    transcript-row.tsx          single table row
    action-bar.tsx              floating bar + sub-menus (export/move)
    use-selection.ts            selection set hook
    mini-waveform.tsx           shared deterministic waveform
    status-badge.tsx            lifted out of old library-view.tsx
  detail/
    detail-shell.tsx            header + sticky PlayerBar + tab-rail + tab content
    detail-header.tsx           back, rename, meta chips, Export, overflow
    player-bar.tsx              rewind/play/forward/waveform/time/speed
    tab-rail.tsx                4 tabs with counts
    summary-tab.tsx             Big Summary (TL;DR + Key Points + sub-tabs)
    transcript-tab.tsx          segment list + mode toggles
    chapters-tab.tsx            chapter cards
    highlights-tab.tsx          pull-quote cards
    summary/
      tldr-block.tsx
      key-point-card.tsx
      actions-section.tsx
      questions-section.tsx
      summary-side-rail.tsx
    export-modal/
      export-modal.tsx          shell + sidebar + footer
      export-options.tsx        options grid
      export-preview.tsx        per-format preview
    use-transcription-stream.ts SSE hook (from transcript-runner.tsx)
    use-detail-state.ts         currentTime / playing / activeTab

web/lib/
  waveform.ts                   waveSeed()
  speakers.ts                   hash→color (lifted from segment-list.tsx)
  big-summary.ts                parseBigSummary() (zod)
  exporters.ts                  (extended in Slice 4)
  exporters/
    docx.ts                     Slice 4
    pdf.tsx                     Slice 4
    zip.ts                      Slice 4
```

Retired files (deleted, not stubbed): `web/components/transcript-runner.tsx`, `web/components/insights-panel.tsx`, `web/components/summary-hero.tsx`, `web/components/export-menu.tsx`, `web/components/library-view.tsx` (replaced by `library/library-view.tsx`).

Kept: `web/components/detail-overflow.tsx` (Share item already absent), `web/components/move-to-folder.tsx`, `web/components/rename-title.tsx`, `web/components/segment-list.tsx`, `web/components/waveform-player.tsx`, `web/components/sidebar.tsx`, `web/components/new-folder-button.tsx`, `web/components/delete-transcript.tsx`.

---

## Conventions used across all slices

- Run type-checks from the web workspace: `cd web && npx tsc --noEmit`. Run pytest from repo root: `python -m pytest -q` (conftest.py at `api/tests/conftest.py` makes `api.*` importable).
- Before every commit, run both the relevant type-check and manual dogfood (`/browse` or `/qa`) on `/library` and `/t/<id>` for an existing transcript.
- Match the existing import style: `from "@/lib/…"`, `from "./…"`. All new `.tsx` files start with `"use client";` only when they use hooks or browser APIs; otherwise leave it off so they can be rendered on the server.
- When porting styles from `.design-ref/project/*.jsx`, prefer existing Tailwind arbitrary-value classes (`bg-[var(--overlay-1)]`, `text-accent`) over inline `style={{}}` where both work. The real CSS variables live in `web/app/globals.css` and already match the design pack's names.
- Keep commits as five separate commits — one per slice — all on `main` (no feature branch per spec). Each commit message follows `feat(scope): summary` format matching `705887c`/`ab1b53f`.
- **Before starting any slice**, pull `main` and make sure `git status` is clean. Uncommitted edits to `web/components/{library-view,insights-panel,transcript-runner,summary-hero,detail-overflow}.tsx` exist from the brainstorming session; treat them as the baseline to replace (they are already fully read in the plan).

---

## Slice 1 — Library

**Outcome:** Library page matches `.design-ref/project/library.jsx` as Cards + Table only. Header has search with ⌘K kbd hint, view switcher, sort, Select toggle, New. Rows/cards show status badge + mini-waveform + hover quick-actions. ActionBar has Export (direct-download txt/srt/vtt/json), Move, Copy, Rename, Delete. Old `web/components/library-view.tsx` removed; `web/components/library/` populated.

### Task 1: Port `waveSeed` to `web/lib/waveform.ts`

**Files:**
- Create: `web/lib/waveform.ts`

**Source:** `.design-ref/project/atoms.jsx:110-122`

- [ ] **Step 1: Write `waveform.ts`**

```ts
// Deterministic "waveform" pattern per id so a row always renders the same
// bars. No audio analysis — pure visual filler keyed to the transcript id.
export function waveSeed(id: string, length = 40): number[] {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const bars: number[] = [];
  for (let i = 0; i < length; i++) {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    const v = 0.3 + ((h % 1000) / 1000) * 0.7;
    const env = Math.sin((i / length) * Math.PI) * 0.4 + 0.6;
    bars.push(v * env);
  }
  return bars;
}
```

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 2: Shared library primitives (StatusBadge, MiniWaveform, useSelection)

**Files:**
- Create: `web/components/library/status-badge.tsx`
- Create: `web/components/library/mini-waveform.tsx`
- Create: `web/components/library/use-selection.ts`

**Source:** `.design-ref/project/atoms.jsx:80-133` (StatusBadge + MiniWave). `useSelection` is original.

- [ ] **Step 1: Write `status-badge.tsx`**

Port the three-variant badge (done/processing/failed) plus a `pending` fallback. Keep the `compact` prop from the current `library-view.tsx:437-486` so the table view can use the short form. Signature:

```ts
export function StatusBadge({
  status, progress, compact
}: { status: string; progress: number; compact?: boolean }): JSX.Element | null;
```

Use Tailwind arbitrary values matching the existing classes in `web/components/library-view.tsx:437-486`. No `"use client";` needed (no hooks).

- [ ] **Step 2: Write `mini-waveform.tsx`**

```tsx
import { waveSeed } from "@/lib/waveform";

export function MiniWaveform({
  id,
  width = 80,
  height = 22,
  played = 0,
  bars = 28,
}: {
  id: string;
  width?: number | string;
  height?: number;
  played?: number;  // 0..1, fraction of bars rendered as "played"
  bars?: number;
}) {
  const values = waveSeed(id, bars);
  return (
    <span
      className="wave-bars inline-flex items-center gap-[2px]"
      style={{ width, height }}
      aria-hidden
    >
      {values.map((v, i) => (
        <span
          key={i}
          className={
            "min-w-[2px] flex-1 rounded-[2px] " +
            (i / values.length <= played
              ? "bg-accent"
              : "bg-accent/25")
          }
          style={{ height: `${Math.max(12, v * 100)}%` }}
        />
      ))}
    </span>
  );
}
```

The `.wave-bars` class is defined in `.design-ref/project/styles.css:113-125` but our Tailwind equivalents above cover it. No extra CSS needed.

- [ ] **Step 3: Write `use-selection.ts`**

```ts
"use client";
import { useCallback, useMemo, useState } from "react";

export function useSelection<T extends { id: string }>(items: T[]) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }, []);

  const clear = useCallback(() => setSelected(new Set()), []);
  const selectAll = useCallback(
    () => setSelected(new Set(items.map((i) => i.id))),
    [items],
  );
  const has = useCallback((id: string) => selected.has(id), [selected]);

  const selectedList = useMemo(
    () => items.filter((i) => selected.has(i.id)),
    [items, selected],
  );

  const allSelected = selected.size === items.length && items.length > 0;

  return { selected, selectedList, toggle, clear, selectAll, has, allSelected };
}
```

- [ ] **Step 4: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 3: `TranscriptCard`

**Files:**
- Create: `web/components/library/transcript-card.tsx`

**Source:** `.design-ref/project/library.jsx:138-202` (CardsView's card body).

- [ ] **Step 1: Write the file**

The card:
- Links to `/t/${t.id}` via `next/link` when not in bulk mode; button-toggles selection when in bulk mode.
- Shows status badge top-right, mini-waveform strip, lang/duration chips, relative time.
- Hover (and non-bulk): shows two absolute-positioned QuickAction buttons — Export and More — in top-right over the status badge. Export triggers direct `txt` download via `<a href={`/api/transcriptions/${id}/export?format=txt`}/>`. More enters bulk mode + selects this card (`onToggle`).

Props:

```ts
export type LibraryTranscript = {
  id: string;
  title: string;
  text: string | null;
  status: string;
  progress: number;
  language: string | null;
  durationSec: number | null;
  folderId: string | null;
  createdAt: Date | string;
};

export function TranscriptCard({
  t, bulkMode, isSel, onToggle, onEnterBulk,
}: {
  t: LibraryTranscript;
  bulkMode: boolean;
  isSel: boolean;
  onToggle: () => void;
  onEnterBulk: () => void;  // Called by More: enter bulk + select
}): JSX.Element;
```

Use `formatDuration`/`formatRelative` from `@/lib/format`, `<StatusBadge>` from `./status-badge`, `<MiniWaveform>` from `./mini-waveform`. Copy the existing card colour rules from `web/components/library-view.tsx:219-283` (the current `CardsView` body) and add: mini-waveform below the snippet, language + duration chip row matching design line 192-197. No diarize chip in DB (it's a flag not loaded) — leave that out for now (spec-consistent).

**Checkbox:** a small `<button>` at `absolute left-4 top-4 z-10`, visible when `bulkMode || isSel`, otherwise fades in on hover (`opacity-0 group-hover:opacity-100`). Toggling it calls `onToggle`. Use the existing `<SelectCheckbox>` visual style from `web/components/library-view.tsx:389-433` (keep that component inline inside this file so nothing else needs to know about it — that follows the "focused file" rule).

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 4: `TranscriptRow`

**Files:**
- Create: `web/components/library/transcript-row.tsx`

**Source:** `.design-ref/project/library.jsx:285-328` (TableView row body).

- [ ] **Step 1: Write the file**

Props identical to `TranscriptCard`. Renders a single grid row with the 7-column template from the design: `28px 1fr 80px 80px 120px 120px 40px`. Columns: checkbox, title+status, language, duration, folder, relative time, quick-action (just More in the dense table). Folder column shows the folder name if known — since the Prisma row gives us `folderId`, fetch folder names on the client via the existing `/api/folders` call made by `MoveMenu` in the current `library-view.tsx:728-790`. To keep this file focused, accept `folders: Record<string, string>` via props and map id→name; the parent (`TableView`) is responsible for computing it once.

```ts
export function TranscriptRow({
  t, bulkMode, isSel, onToggle, onEnterBulk, folders, zebra,
}: {
  t: LibraryTranscript;
  bulkMode: boolean;
  isSel: boolean;
  onToggle: () => void;
  onEnterBulk: () => void;
  folders: Record<string, string>;
  zebra: boolean;   // alternating row background
}): JSX.Element;
```

Use `<Link>` for the clickable body when not in bulk. Use `<StatusBadge compact />`.

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 5: `CardsView` + `TableView`

**Files:**
- Create: `web/components/library/cards-view.tsx`
- Create: `web/components/library/table-view.tsx`

- [ ] **Step 1: `cards-view.tsx`**

```tsx
"use client";
import { TranscriptCard, type LibraryTranscript } from "./transcript-card";

export function CardsView({
  items, has, bulkMode, onToggle, onEnterBulk,
}: {
  items: LibraryTranscript[];
  has: (id: string) => boolean;
  bulkMode: boolean;
  onToggle: (id: string) => void;
  onEnterBulk: (id: string) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((t) => (
        <TranscriptCard
          key={t.id}
          t={t}
          bulkMode={bulkMode}
          isSel={has(t.id)}
          onToggle={() => onToggle(t.id)}
          onEnterBulk={() => onEnterBulk(t.id)}
        />
      ))}
    </ul>
  );
}
```

- [ ] **Step 2: `table-view.tsx`**

```tsx
"use client";
import { useEffect, useState } from "react";
import { TranscriptRow } from "./transcript-row";
import type { LibraryTranscript } from "./transcript-card";

export function TableView({
  items, has, bulkMode, onToggle, onEnterBulk,
}: {
  items: LibraryTranscript[];
  has: (id: string) => boolean;
  bulkMode: boolean;
  onToggle: (id: string) => void;
  onEnterBulk: (id: string) => void;
}) {
  const [folders, setFolders] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    fetch("/api/folders")
      .then((r) => r.json())
      .then((d: { folders?: { id: string; name: string }[] }) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const f of d.folders ?? []) map[f.id] = f.name;
        setFolders(map);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div
        className="grid items-center gap-4 border-b border-border bg-[var(--overlay-1)] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted/70"
        style={{ gridTemplateColumns: "28px 1fr 80px 80px 120px 120px 40px" }}
      >
        <span /><span>Title</span><span>Lang</span><span>Dur</span>
        <span>Folder</span><span>Created</span><span />
      </div>
      {items.map((t, i) => (
        <TranscriptRow
          key={t.id}
          t={t}
          bulkMode={bulkMode}
          isSel={has(t.id)}
          onToggle={() => onToggle(t.id)}
          onEnterBulk={() => onEnterBulk(t.id)}
          folders={folders}
          zebra={i % 2 === 1}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 6: `LibraryHeader`

**Files:**
- Create: `web/components/library/library-header.tsx`

**Source:** `.design-ref/project/library.jsx:47-110` (the `<header>` block).

- [ ] **Step 1: Write the file**

Props:

```ts
type View = "cards" | "table";
type Sort = "recent" | "duration";

export function LibraryHeader({
  count, folderName, query, onQueryChange,
  sort, onSortChange,
  view, onViewChange,
  bulkMode, onBulkToggle,
  folderIdHidden,
}: {
  count: number;
  folderName: string | null;
  query: string;
  onQueryChange: (v: string) => void;
  sort: Sort;
  onSortChange: (v: Sort) => void;
  view: View;
  onViewChange: (v: View) => void;
  bulkMode: boolean;
  onBulkToggle: () => void;
  folderIdHidden?: string;
}): JSX.Element;
```

Rendering requirements:
- Sticky `top-0 z-10 h-16` header with backdrop-blur. Keep the existing container classes from `library-view.tsx:107-114`.
- `<h1>` shows folderName ?? "Library" and a muted `{count} transcripts` suffix.
- `<form action="/library">` wraps the search input (GET submit, matches current behaviour). Include `<input type="hidden" name="folderId">` when `folderIdHidden`. Render the `⌘K` kbd hint absolute-right inside the input wrapper using `.design-ref/project/styles.css:140-148` styling; the `.kbd` class is not in globals, so apply the same rules via Tailwind arbitrary values: `font-mono text-[10.5px] px-1.5 py-px rounded-md border border-border bg-[var(--overlay-1)] text-muted`.
- View switcher: two buttons (cards / table) with the inset-shadow active state from design lines 67-84.
- Sort: a native `<select>` styled per design lines 87-92.
- Select (bulk) toggle: per design lines 95-104. Green accent ring when active.
- "New" button: keep the existing accent-gradient `<Link href="/new">` exactly as it is in the current `library-view.tsx:175-183`.

Persist view + sort to localStorage under `scribe.view` and `scribe.sort`. Write on change, but **do not** read from localStorage inside this component — read once in the parent (`LibraryView`) to hydrate initial state.

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 7: `ActionBar`

**Files:**
- Create: `web/components/library/action-bar.tsx`

**Source:** `.design-ref/project/library.jsx:330-466` + current `library-view.tsx:515-722` (delete + move logic lives here today).

- [ ] **Step 1: Write the file**

```ts
export function ActionBar({
  items,
  onClear,
  onSelectAll,
  allSelected,
  folderNames,  // id → display name
}: {
  items: LibraryTranscript[];
  onClear: () => void;
  onSelectAll: () => void;
  allSelected: boolean;
  folderNames: Record<string, string>;
}): JSX.Element;
```

Behaviour:
- Floating, centered, `bottom-6` (24px). Slide/fade via inline `bottom` style + opacity.
- Left summary group: accent square with `items.length`, "N transcripts", `formatDuration(total)` — identical to current `library-view.tsx:631-643` but add "· {folder}" when all items share a folder (`folderNames[items[0].folderId]`), "· mixed folders" otherwise.
- Buttons (only show "Rename" / "Copy text" when count is 1, matching design `library.jsx:420-424`):
  1. Export (opens sub-menu above bar — in Slice 1 this remains the direct-download sub-menu from current `library-view.tsx:590-617`; Slice 4 replaces it with the modal).
  2. Move (opens MoveMenu, reuse current `library-view.tsx:728-790` verbatim — paste `MoveMenu` in this file as an inner component).
  3. Copy text (JS clipboard write, same as current `copyText()` at `library-view.tsx:558-566`).
  4. Rename (only when count=1; same `window.prompt` flow as current `library-view.tsx:665-678`).
  5. Delete (opens the existing `Modal` confirm, reuse the current JSX from `library-view.tsx:709-723`).
- Select all / Deselect all toggle + close X — reuse current JSX.
- Click-outside handler identical to current `library-view.tsx:536-543` (mousedown listener on document, check `barRef.current?.contains`).

`folderNames` comes from `LibraryView`, which already has the `fetch("/api/folders")` logic from Slice 1 Task 5's `TableView`. Lift that fetch into the parent so both `TableView` and `ActionBar` share it.

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 8: `LibraryView` shell

**Files:**
- Create: `web/components/library/library-view.tsx`

- [ ] **Step 1: Write the shell**

```tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { LibraryHeader } from "./library-header";
import { CardsView } from "./cards-view";
import { TableView } from "./table-view";
import { ActionBar } from "./action-bar";
import { useSelection } from "./use-selection";
import type { LibraryTranscript } from "./transcript-card";

type View = "cards" | "table";
type Sort = "recent" | "duration";

const VIEW_KEY = "scribe.view";
const SORT_KEY = "scribe.sort";

export function LibraryView({
  transcripts,
  q,
  folderId,
  folderName,
}: {
  transcripts: LibraryTranscript[];
  q: string | undefined;
  folderId: string | undefined;
  folderName: string | null;
}) {
  const [view, setView] = useState<View>("cards");
  const [sort, setSort] = useState<Sort>("recent");
  const [query, setQuery] = useState(q ?? "");
  const [bulkMode, setBulkMode] = useState(false);
  const [folderNames, setFolderNames] = useState<Record<string, string>>({});

  // Hydrate from localStorage once on mount.
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(VIEW_KEY);
      if (v === "cards" || v === "table") setView(v);
      const s = window.localStorage.getItem(SORT_KEY);
      if (s === "recent" || s === "duration") setSort(s);
    } catch {}
  }, []);

  // Persist on change.
  const changeView = (v: View) => {
    setView(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch {}
  };
  const changeSort = (s: Sort) => {
    setSort(s);
    try { window.localStorage.setItem(SORT_KEY, s); } catch {}
  };

  // Folder names (shared by ActionBar + TableView).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/folders")
      .then((r) => r.json())
      .then((d: { folders?: { id: string; name: string }[] }) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const f of d.folders ?? []) map[f.id] = f.name;
        setFolderNames(map);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const sorted = useMemo(() => {
    const arr = [...transcripts];
    if (sort === "duration") {
      arr.sort((a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0));
    }
    // "recent" == server-side default (createdAt desc) → no re-sort needed.
    return arr;
  }, [transcripts, sort]);

  const sel = useSelection(sorted);

  const toggleBulk = () => {
    setBulkMode((v) => !v);
    sel.clear();
  };
  const enterBulkAndSelect = (id: string) => {
    setBulkMode(true);
    if (!sel.has(id)) sel.toggle(id);
  };

  return (
    <div className="flex flex-1 flex-col">
      <LibraryHeader
        count={sorted.length}
        folderName={folderName}
        query={query}
        onQueryChange={setQuery}
        sort={sort}
        onSortChange={changeSort}
        view={view}
        onViewChange={changeView}
        bulkMode={bulkMode}
        onBulkToggle={toggleBulk}
        folderIdHidden={folderId}
      />

      <section className="flex-1 p-6 pb-32 lg:p-8">
        {sorted.length === 0 ? (
          <EmptyState />
        ) : view === "cards" ? (
          <CardsView
            items={sorted}
            has={sel.has}
            bulkMode={bulkMode}
            onToggle={sel.toggle}
            onEnterBulk={enterBulkAndSelect}
          />
        ) : (
          <TableView
            items={sorted}
            has={sel.has}
            bulkMode={bulkMode}
            onToggle={sel.toggle}
            onEnterBulk={enterBulkAndSelect}
          />
        )}
      </section>

      {sel.selectedList.length > 0 ? (
        <ActionBar
          items={sel.selectedList}
          onClear={sel.clear}
          onSelectAll={sel.selectAll}
          allSelected={sel.allSelected}
          folderNames={folderNames}
        />
      ) : null}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="glass-panel relative mx-auto mt-20 flex max-w-lg flex-col items-center overflow-hidden rounded-3xl p-12 text-center shadow-2xl">
      <div className="absolute -right-24 -top-24 h-48 w-48 rounded-full bg-accent/20 blur-3xl" />
      <div className="absolute -bottom-24 -left-24 h-48 w-48 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="relative mb-6 flex h-20 w-20 items-center justify-center rounded-2xl border border-[var(--overlay-2)] bg-gradient-to-br from-surface to-white/5 shadow-xl">
        <AudioLines className="h-10 w-10 animate-pulse text-accent" />
      </div>
      <h2 className="relative text-2xl font-bold tracking-tight text-foreground">
        No transcripts yet
      </h2>
      <p className="relative mt-3 max-w-[280px] text-base text-muted/80">
        Upload your first audio file or paste a YouTube URL to get started.
      </p>
      <Link
        href="/new"
        className="relative mt-8 inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-accent to-[#00c97e] px-6 py-3 text-sm font-bold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_10px_24px_-6px_rgba(0,226,142,0.5)] transition-all hover:scale-105 active:scale-95"
      >
        <Plus className="h-5 w-5" />
        New transcription
      </Link>
    </div>
  );
}
```

Import `AudioLines`, `Plus` from `lucide-react` and `Link` from `next/link` at the top of the file.

- [ ] **Step 2: Remove `TableView`'s inline folder fetch**

In `table-view.tsx` (from Task 5), drop the `useEffect` fetching `/api/folders` and accept `folders: Record<string, string>` as a prop passed from `LibraryView`.

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 9: Wire server page, delete old file, commit Slice 1

**Files:**
- Modify: `web/app/(app)/library/page.tsx`
- Delete: `web/components/library-view.tsx`

- [ ] **Step 1: Update the server page**

Replace the import and pass `folderName`:

```tsx
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LibraryView } from "@/components/library/library-view";

type SearchParams = Promise<{ q?: string; folderId?: string }>;

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { q, folderId } = await searchParams;
  const user = await getCurrentUser();

  const [transcripts, folder] = await Promise.all([
    prisma.transcript.findMany({
      where: {
        userId: user.id,
        ...(folderId ? { folderId } : {}),
        ...(q
          ? { OR: [{ title: { contains: q } }, { text: { contains: q } }] }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true, title: true, text: true, status: true, progress: true,
        language: true, durationSec: true, folderId: true, createdAt: true,
      },
    }),
    folderId
      ? prisma.folder.findFirst({ where: { id: folderId, userId: user.id } })
      : Promise.resolve(null),
  ]);

  return (
    <LibraryView
      transcripts={transcripts}
      q={q}
      folderId={folderId}
      folderName={folder?.name ?? null}
    />
  );
}
```

- [ ] **Step 2: Delete the old file**

Run: `rm web/components/library-view.tsx`
Expected: the file is removed. `git status` shows the deletion alongside the new `web/components/library/*` files.

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

- [ ] **Step 4: Manual dogfood**

Start the dev server (`cd web && npm run dev`) and open `/library`:
- Verify the header, search, view switcher, sort, Select toggle, New button all render.
- Toggle between Cards and Table views; confirm localStorage keeps the choice across refresh.
- Hover a card in Cards view and confirm the two quick-action buttons appear top-right.
- Click "Select" to enter bulk mode, select 2 cards, confirm ActionBar appears with Export / Move / Copy / Delete. Click Export and confirm the txt download works.
- In the existing db there should be at least one transcript created from prior testing; if not, upload a short mp3 via `/new` first.

- [ ] **Step 5: Commit Slice 1**

```bash
git add web/app/\(app\)/library/page.tsx web/components/library/ web/lib/waveform.ts
git rm web/components/library-view.tsx
git commit -m "$(cat <<'EOF'
feat(library): cards + table redesign with floating action bar

Match .design-ref/project/library.jsx: split the oversized
library-view.tsx into focused files under web/components/library/
(card, row, views, header, action bar, selection hook), add
mini-waveform + status badge primitives, persist view+sort to
localStorage, and drop the design pack's List view per spec.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Slice 2 — Detail shell

**Outcome:** `/t/[id]` rendered by a new `<DetailShell>`. Header has rename, meta chips, Export button + ⋯ overflow. Below header is a sticky PlayerBar with waveform click-to-seek, rewind/play/forward, times, speed pill. Below that, a TabRail with four tabs (Summary / Transcript / Chapters / Highlights). Summary tab is a placeholder stub; Transcript wraps `<SegmentList>` with mode toggles; Chapters/Highlights are the design's card layouts. ExportModal is a shell-only version that still offers txt/srt/vtt/json direct downloads (the full modal ships in Slice 4). Right-side InsightsPanel is removed.

### Task 1: `use-transcription-stream.ts`

**Files:**
- Create: `web/components/detail/use-transcription-stream.ts`

**Source:** `web/components/transcript-runner.tsx:22-243` + `265-323`.

- [ ] **Step 1: Extract the hook**

Lift every part of `transcript-runner.tsx` that talks to the network or holds SSE state into this hook. The result is a pure-side-effect hook with no JSX.

```ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";

// See transcript-runner.tsx original comment block: AbortController + marker is
// required for React 19 Strict Mode dev double-mount. Slice 3 extends the
// `InsightKind` union to include "big_summary".
const TR_ABORT_MARKER = "__transcript_runner_abort__";

if (typeof window !== "undefined") {
  const w = window as unknown as { __trAbortHandlerInstalled?: boolean };
  if (!w.__trAbortHandlerInstalled) {
    w.__trAbortHandlerInstalled = true;
    window.addEventListener("unhandledrejection", (event) => {
      const reason = event.reason;
      if (
        reason &&
        typeof reason === "object" &&
        (reason as Record<string, unknown>)[TR_ABORT_MARKER] === true
      ) {
        event.preventDefault();
      }
    });
  }
}

export type InsightKind = "summary" | "chapters" | "highlights";

export type PipelineEvent =
  | { type: "progress"; stage: string; pct: number; chunk?: number; chunks?: number }
  | {
      type: "result";
      language: string | null;
      duration_sec: number;
      segments: Segment[];
      text: string;
      diarization_available: boolean | null;
      asr_model: string;
    }
  | { type: "asr_fallback"; from: string; to: string; reason: string; detail?: string }
  | { type: "insight"; kind: InsightKind; status: "start" }
  | { type: "insight"; kind: InsightKind; status: "done"; data: unknown }
  | { type: "insight"; kind: InsightKind; status: "error"; message: string }
  | { type: "done" }
  | { type: "error"; message: string };

export type StreamState = {
  status: string;
  progress: number;
  stage: string | null;
  error: string | null;
  segments: Segment[];
  summary: string | null;
  chapters: Chapter[];
  highlights: Highlight[];
  summaryState: "idle" | "loading" | "error";
  chaptersState: "idle" | "loading" | "error";
  highlightsState: "idle" | "loading" | "error";
  asrModel: string;
  asrFallback: boolean;
  fallbackReason: string | null;
};

export function useTranscriptionStream({
  id,
  initial,
  requestedAsrModel,
}: {
  id: string;
  initial: StreamState;
  requestedAsrModel: string;
}): StreamState & {
  setSegments: (segs: Segment[]) => void;
  retry: () => void;
  regenerate: (kind: InsightKind) => Promise<void>;
  saveSegment: (index: number, nextText: string) => Promise<void>;
} {
  // Copy the body from transcript-runner.tsx:90-323 exactly, replacing
  // individual setState calls with setters on a merged state object.
  // Key properties to preserve:
  //   - useRef statusRef.current
  //   - AbortController + TR_ABORT_MARKER handling
  //   - `streamNonce` retry trigger
  //   - router.refresh() on done event
  //   - regenerate() reads SSE to update one insight in place
}
```

**Implementation note:** the original uses one `useState` per field. Keep that shape in the hook internals — it's more readable than a reducer. Expose them all through the return object.

- [ ] **Step 2: Add explicit `saveSegment` helper**

In the hook, lift the `saveSegment` callback from `transcript-runner.tsx:253-265` so the shell can hand it to `<TranscriptTab>` / `<SegmentList>`.

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 2: `use-detail-state.ts`

**Files:**
- Create: `web/components/detail/use-detail-state.ts`

- [ ] **Step 1: Write the hook**

```ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WaveformHandle } from "@/components/waveform-player";

export type DetailTab = "summary" | "transcript" | "chapters" | "highlights";

const TAB_KEY = "scribe.detail.tab";

export function useDetailState() {
  const [activeTab, setActiveTab] = useState<DetailTab>("summary");
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const waveRef = useRef<WaveformHandle | null>(null);

  useEffect(() => {
    try {
      const t = window.localStorage.getItem(TAB_KEY);
      if (t === "summary" || t === "transcript" || t === "chapters" || t === "highlights") {
        setActiveTab(t);
      }
    } catch {}
  }, []);

  const changeTab = useCallback((t: DetailTab) => {
    setActiveTab(t);
    try { window.localStorage.setItem(TAB_KEY, t); } catch {}
  }, []);

  const seekAndPlay = useCallback((sec: number) => {
    waveRef.current?.seekTo(sec);
    waveRef.current?.play();
    setCurrentTime(sec);
    setPlaying(true);
  }, []);

  const jumpToTab = useCallback((t: DetailTab, sec: number) => {
    changeTab(t);
    seekAndPlay(sec);
  }, [changeTab, seekAndPlay]);

  return {
    activeTab, setActiveTab: changeTab,
    currentTime, setCurrentTime,
    playing, setPlaying,
    waveRef,
    seekAndPlay, jumpToTab,
  };
}
```

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 3: `PlayerBar`

**Files:**
- Create: `web/components/detail/player-bar.tsx`

**Source:** `.design-ref/project/detail.jsx:126-180`.

- [ ] **Step 1: Write the PlayerBar**

This is the sticky bar rendered directly below the 64px-tall header. We wrap the existing `<WaveformPlayer>` (from `web/components/waveform-player.tsx`) for the real audio element + wavesurfer analyzer — the design's custom bar pattern is purely visual, and we already own a working audio stack. Replace the default bars in `WaveformPlayer` with a styled layout that matches the design:

Structure (from design lines 137-179):
- -15s button (left)
- Play/Pause accent circle (center-left)
- +15s button
- Waveform strip with played/remaining styling + click-to-seek — handled by `WaveformPlayer` itself, we add the time readout
- Time rows: elapsed / remaining center / total
- `1.0×` speed pill cycling 0.75 / 1 / 1.25 / 1.5

Contract:

```ts
export function PlayerBar({
  src, durationSec, currentTime, playing, speed,
  onSeek, onSkip, onTogglePlay, onSpeedChange,
  waveRef,
}: {
  src: string;
  durationSec: number | null;
  currentTime: number;
  playing: boolean;
  speed: number;
  onSeek: (sec: number) => void;
  onSkip: (deltaSec: number) => void;
  onTogglePlay: () => void;
  onSpeedChange: () => void;    // Cycles through 0.75 → 1 → 1.25 → 1.5 → 0.75
  waveRef: React.Ref<WaveformHandle>;
}): JSX.Element;
```

**Important:** the existing `WaveformPlayer` already handles play/pause visually with its own button. For the redesign we want the three controls (rewind, play, forward) laid out horizontally to the left of the waveform. To keep `WaveformPlayer` reusable, introduce a `hideDefaultControls?: boolean` prop on it (Task 3 Step 2 below) and render our own three buttons around it.

Persist `speed` under `scribe.detail.speed` in localStorage. On mount read it, on change write it.

- [ ] **Step 2: Extend `WaveformPlayer` with `hideDefaultControls`**

Modify `web/components/waveform-player.tsx`:
- Accept `hideDefaultControls?: boolean`. When true, the component renders only the waveform + time readout.
- Expose two new imperative methods on the handle: `skip(deltaSec)` and `setSpeed(rate: number)` (rate sets `audioContext.playbackRate` via wavesurfer's `setPlaybackRate`).

Keep the old behaviour when the prop is absent — nothing else in the codebase uses this component yet.

- [ ] **Step 3: Style-match the design**

Use Tailwind arbitrary values and `var(--overlay-1)` / `var(--accent)` references so we don't drift from the token palette. The sticky wrapper lives in `<DetailShell>` (Task 10); here just render a flex row.

- [ ] **Step 4: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 4: `TabRail` and `DetailHeader`

**Files:**
- Create: `web/components/detail/tab-rail.tsx`
- Create: `web/components/detail/detail-header.tsx`

**Source:** `.design-ref/project/detail.jsx:99-113` (tab rail) + `19-90` (header).

- [ ] **Step 1: `tab-rail.tsx`**

```tsx
"use client";
import type { DetailTab } from "./use-detail-state";

export function TabRail({
  active, counts, onChange,
}: {
  active: DetailTab;
  counts: { transcript: number; chapters: number; highlights: number };
  onChange: (t: DetailTab) => void;
}) {
  const tabs: { id: DetailTab; label: string; count?: number }[] = [
    { id: "summary", label: "Summary" },
    { id: "transcript", label: "Transcript", count: counts.transcript },
    { id: "chapters", label: "Chapters", count: counts.chapters },
    { id: "highlights", label: "Highlights", count: counts.highlights },
  ];
  return (
    <div className="border-b border-[var(--overlay-1)] px-6 pt-6">
      <div className="flex items-center gap-7 text-[13px] font-semibold">
        {tabs.map((o) => {
          const isActive = active === o.id;
          return (
            <button
              key={o.id}
              onClick={() => onChange(o.id)}
              className={
                "relative pb-2.5 transition-colors " +
                (isActive
                  ? "text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-sm after:bg-accent"
                  : "text-muted hover:text-foreground")
              }
            >
              {o.label}
              {o.count != null ? (
                <span className="ml-1.5 text-[11px] font-medium text-muted/70">
                  {o.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: `detail-header.tsx`**

Contract:

```ts
export function DetailHeader({
  transcript, onExportClick,
}: {
  transcript: {
    id: string;
    title: string;
    language: string | null;
    durationSec: number | null;
    translate: boolean;
    diarize: boolean;
    asrModel: string;
    folderId: string | null;
  };
  onExportClick: () => void;
}): JSX.Element;
```

Render the current header from `web/app/(app)/t/[id]/page.tsx:30-64` but:
- Replace `<ExportMenu>` with a prominent Export button that calls `onExportClick()`. Style from `.design-ref/project/detail.jsx:49-57` (ghost pill with `Download` icon and chevron-down).
- Keep `<MoveToFolder>` rendered next to Export (the design uses ⋯-menu for Move; we keep an explicit control because it already exists and works). Put it between Export and the overflow button.
- Add meta chips for `{speakers}` and `asrModel` to match design line 35-44. Speakers count isn't stored; derive from the **current** transcript's `segments` only inside DetailShell and pass via a `speakerCount` prop — so keep this header display purely from props without reaching for segments directly.

Extend the props:

```ts
  speakerCount: number;  // 0 when unknown
```

And render the chip `{speakerCount} speakers` only when `> 0`.

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 5: `TranscriptTab`

**Files:**
- Create: `web/components/detail/transcript-tab.tsx`

**Source:** `.design-ref/project/detail.jsx:399-441` (mode toggle + segment list).

- [ ] **Step 1: Write the component**

```ts
export function TranscriptTab({
  segments, chapters, currentTime, editable,
  onSeek, onEditSegment,
}: {
  segments: Segment[];
  chapters: Chapter[];
  currentTime: number;
  editable: boolean;
  onSeek: (sec: number) => void;
  onEditSegment: (index: number, nextText: string) => void;
}): JSX.Element;
```

Render a top bar with:
- Mode pill-toggle `With speakers | Paragraphs` (persist under `scribe.detail.transcript-mode`).
- Timestamps checkbox (persist under `scribe.detail.timestamps`, default true).
- Auto-scroll checkbox (persist under `scribe.detail.autoscroll`, default false).

Then render `<SegmentList>` (import from `@/components/segment-list`) passing `segments, chapters, activeTime: currentTime, onSeek, onEditSegment, editable`.

Auto-scroll: wire a ref `segmentListRef` forwarded to `<SegmentList>` — the existing handle exposes `scrollToTime`. When `autoscroll` is true, call `segmentListRef.current?.scrollToTime(currentTime)` in a `useEffect([currentTime, autoscroll])`.

Paragraphs mode: when selected, render segments without the speaker label and collapse consecutive segments from the same speaker into one paragraph. A simple implementation is to compute a derived `collapsed` array once when mode === "paragraphs" and pass that to `SegmentList`. Out of scope for this slice: making the segment list itself aware of the mode.

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 6: `ChaptersTab` and `HighlightsTab`

**Files:**
- Create: `web/components/detail/chapters-tab.tsx`
- Create: `web/components/detail/highlights-tab.tsx`

**Source:** `.design-ref/project/detail.jsx:444-502`.

- [ ] **Step 1: `chapters-tab.tsx`**

Contract:

```ts
export function ChaptersTab({
  chapters, currentTime, onJump, onRegenerate, state,
}: {
  chapters: Chapter[];
  currentTime: number;
  onJump: (sec: number) => void;        // DetailShell's jumpToTab("transcript", sec)
  onRegenerate: () => void;
  state: "idle" | "loading" | "error";
}): JSX.Element;
```

Render the numbered card list from design lines 444-476. Include a small `Regenerate` button top-right, wired to `onRegenerate`. Show a loading spinner when `state === "loading"`, an inline error box when `state === "error"`, and an empty state with a `Generate chapters` button when `chapters.length === 0 && state !== "loading"`.

- [ ] **Step 2: `highlights-tab.tsx`**

Mirror the above for the design's large pull-quote cards (`detail.jsx:479-502`). Props:

```ts
export function HighlightsTab({
  highlights, onJump, onRegenerate, state,
}: {
  highlights: Highlight[];
  onJump: (sec: number) => void;
  onRegenerate: () => void;
  state: "idle" | "loading" | "error";
}): JSX.Element;
```

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 7: `SummaryTab` placeholder

**Files:**
- Create: `web/components/detail/summary-tab.tsx`

- [ ] **Step 1: Minimal placeholder**

This slice keeps the summary tab simple so the whole detail shell works end-to-end. Render the current plain-string `summary` from `transcript.summary` (still in DB until Slice 3's migration) if present; otherwise a "No summary yet — Generate" button that calls `onRegenerate`. The full Big Summary UI ships in Slice 3 Task 8.

```tsx
"use client";
import { Loader2, Sparkles } from "lucide-react";

export function SummaryTab({
  summary, state, onRegenerate,
}: {
  summary: string | null;
  state: "idle" | "loading" | "error";
  onRegenerate: () => void;
}) {
  if (state === "loading") {
    return (
      <div className="mx-auto max-w-[70ch] px-6 py-12 text-sm text-muted">
        <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
        Generating summary…
      </div>
    );
  }
  if (!summary) {
    return (
      <div className="mx-auto flex max-w-[70ch] items-center justify-between gap-3 px-6 py-12 text-sm text-muted">
        <span>No summary yet.</span>
        <button
          type="button"
          onClick={onRegenerate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent/10 px-3 py-1.5 text-[12px] font-semibold text-accent hover:bg-accent/15"
        >
          <Sparkles className="h-3 w-3" /> Generate summary
        </button>
      </div>
    );
  }
  return (
    <p className="mx-auto max-w-[70ch] whitespace-pre-wrap px-6 py-8 text-[15px] leading-[1.75] text-foreground/90">
      {summary}
    </p>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 8: Minimal `ExportModal` shell

**Files:**
- Create: `web/components/detail/export-modal/export-modal.tsx`

- [ ] **Step 1: Write a shell-only modal**

This modal ships in Slice 2 as a thin wrapper so the header Export button works. The full design (sidebar + options + preview + docx/pdf/zip) lands in Slice 4 Task 8; the open/close contract below must stay identical.

```tsx
"use client";
import { Download, X } from "lucide-react";

const FORMATS = [
  { f: "txt", label: "Plain text" },
  { f: "srt", label: "SubRip subtitles" },
  { f: "vtt", label: "Web VTT" },
  { f: "json", label: "Structured data" },
] as const;

export function ExportModal({
  open, onClose, transcript,
}: {
  open: boolean;
  onClose: () => void;
  transcript: { id: string; title: string };
}) {
  if (!open) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-start justify-center p-8 backdrop-blur-sm"
      style={{ background: "rgba(0,0,0,0.5)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-16 w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-10px_rgba(0,0,0,0.8)]"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-base font-bold">Export transcript</h2>
            <p className="mt-0.5 text-xs text-muted/70">{transcript.title}</p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-[var(--overlay-1)] hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4">
          <div className="grid gap-2">
            {FORMATS.map((o) => (
              <a
                key={o.f}
                href={`/api/transcriptions/${transcript.id}/export?format=${o.f}`}
                onClick={onClose}
                className="flex items-center gap-3 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-3 py-2 text-sm hover:border-accent/30 hover:bg-[var(--overlay-2)]"
              >
                <span className="rounded bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-accent">
                  .{o.f}
                </span>
                <span className="font-medium">{o.label}</span>
                <Download className="ml-auto h-4 w-4 text-muted" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 9: `DetailShell`

**Files:**
- Create: `web/components/detail/detail-shell.tsx`

- [ ] **Step 1: Write the shell**

```tsx
"use client";

import { useCallback, useMemo, useState } from "react";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import { useTranscriptionStream } from "./use-transcription-stream";
import { useDetailState } from "./use-detail-state";
import { DetailHeader } from "./detail-header";
import { PlayerBar } from "./player-bar";
import { TabRail } from "./tab-rail";
import { TranscriptTab } from "./transcript-tab";
import { ChaptersTab } from "./chapters-tab";
import { HighlightsTab } from "./highlights-tab";
import { SummaryTab } from "./summary-tab";
import { ExportModal } from "./export-modal/export-modal";

export function DetailShell({
  transcript,
  initial,
  requestedAsrModel,
}: {
  transcript: {
    id: string;
    title: string;
    language: string | null;
    durationSec: number | null;
    translate: boolean;
    diarize: boolean;
    asrModel: string;
    folderId: string | null;
  };
  initial: Parameters<typeof useTranscriptionStream>[0]["initial"];
  requestedAsrModel: string;
}) {
  const stream = useTranscriptionStream({ id: transcript.id, initial, requestedAsrModel });
  const state = useDetailState();
  const [speed, setSpeed] = useState(1);
  const [exportOpen, setExportOpen] = useState(false);

  const speakerCount = useMemo(() => {
    const set = new Set<string>();
    for (const s of stream.segments) if (s.speaker) set.add(s.speaker);
    return set.size;
  }, [stream.segments]);

  const isReady = stream.segments.length > 0;

  const cycleSpeed = useCallback(() => {
    const rates = [0.75, 1, 1.25, 1.5];
    const next = rates[(rates.indexOf(speed) + 1) % rates.length];
    setSpeed(next);
    try { window.localStorage.setItem("scribe.detail.speed", String(next)); } catch {}
    // wavesurfer adapter: waveRef.current?.setSpeed(next)
    // (added in Slice 2 Task 3 Step 2)
  }, [speed, state.waveRef]);

  // jumpToTab for Chapter/Highlight/KeyPoint play buttons.
  const onJumpToTranscript = (sec: number) => state.jumpToTab("transcript", sec);

  return (
    <div className="flex flex-1 flex-col">
      <DetailHeader
        transcript={transcript}
        onExportClick={() => setExportOpen(true)}
        speakerCount={speakerCount}
      />

      {isReady ? (
        <div
          className="sticky z-10 border-b border-[var(--overlay-1)] px-6 py-3 backdrop-blur-xl"
          style={{ top: 64, background: "color-mix(in srgb, var(--background) 85%, transparent)" }}
        >
          <PlayerBar
            src={`/api/transcriptions/${transcript.id}/audio`}
            durationSec={transcript.durationSec}
            currentTime={state.currentTime}
            playing={state.playing}
            speed={speed}
            onSeek={state.seekAndPlay}
            onSkip={(delta) => state.seekAndPlay(Math.max(0, state.currentTime + delta))}
            onTogglePlay={() => {
              const ref = state.waveRef.current;
              if (!ref) return;
              if (state.playing) ref.pause(); else ref.play();
            }}
            onSpeedChange={cycleSpeed}
            waveRef={state.waveRef}
          />
        </div>
      ) : null}

      {stream.asrFallback ? (
        <FallbackBanner
          requested={requestedAsrModel}
          used={stream.asrModel}
          reason={stream.fallbackReason}
        />
      ) : null}

      {stream.status === "failed" ? (
        <div className="mx-6 mt-6 flex items-start justify-between gap-4 rounded-xl border border-danger/40 bg-danger/10 p-5 text-sm text-danger">
          <div className="min-w-0">
            <div className="font-medium">Transcription failed</div>
            {stream.error ? (
              <div className="mt-1 break-words font-mono text-xs">{stream.error}</div>
            ) : null}
          </div>
          <button
            onClick={stream.retry}
            className="shrink-0 rounded-md border border-danger px-3 py-1.5 text-xs font-medium transition hover:bg-danger hover:text-background"
          >
            Retry
          </button>
        </div>
      ) : null}

      {(stream.status === "processing" || stream.status === "pending") && !isReady ? (
        <ProgressPanel stage={stream.stage} progress={stream.progress} />
      ) : null}

      <TabRail
        active={state.activeTab}
        counts={{
          transcript: stream.segments.length,
          chapters: stream.chapters.length,
          highlights: stream.highlights.length,
        }}
        onChange={state.setActiveTab}
      />

      <section className="flex-1 px-6 py-8 pb-24">
        {state.activeTab === "summary" ? (
          <SummaryTab
            summary={stream.summary}
            state={stream.summaryState}
            onRegenerate={() => stream.regenerate("summary")}
          />
        ) : state.activeTab === "transcript" ? (
          isReady ? (
            <TranscriptTab
              segments={stream.segments}
              chapters={stream.chapters}
              currentTime={state.currentTime}
              editable={stream.status === "done"}
              onSeek={state.seekAndPlay}
              onEditSegment={stream.saveSegment}
            />
          ) : null
        ) : state.activeTab === "chapters" ? (
          <ChaptersTab
            chapters={stream.chapters}
            currentTime={state.currentTime}
            onJump={onJumpToTranscript}
            onRegenerate={() => stream.regenerate("chapters")}
            state={stream.chaptersState}
          />
        ) : (
          <HighlightsTab
            highlights={stream.highlights}
            onJump={onJumpToTranscript}
            onRegenerate={() => stream.regenerate("highlights")}
            state={stream.highlightsState}
          />
        )}
      </section>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        transcript={{ id: transcript.id, title: transcript.title }}
      />
    </div>
  );
}

function ProgressPanel({ stage, progress }: { stage: string | null; progress: number }) {
  return (
    <div className="mx-6 mt-6 rounded-xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium capitalize">{stage ?? "starting"}…</span>
        <span className="font-mono text-muted">{progress}%</span>
      </div>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-background">
        <div className="h-full bg-accent transition-all duration-300" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

function FallbackBanner({
  requested, used, reason,
}: { requested: string; used: string; reason: string | null }) {
  const reqLabel = getModel(requested).label;
  const usedLabel = getModel(used).label;
  const reasonText =
    reason === "unsupported_language" ? "unsupported language" :
    reason === "grpc_error" ? "backend error" :
    reason === "transcribe_error" ? "transcription error" : null;
  return (
    <div className="mx-6 mt-6 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
      <div className="font-medium">
        Ran with {usedLabel}{" "}
        <span className="text-muted">
          (requested {reqLabel}{reasonText ? ` — ${reasonText}` : ""})
        </span>
      </div>
    </div>
  );
}
```

Add `import { getModel } from "@/lib/asr-catalog";` to the top of the file.

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 10: Rewire `/t/[id]` page, delete retired files, dogfood, commit Slice 2

**Files:**
- Modify: `web/app/(app)/t/[id]/page.tsx`
- Delete: `web/components/transcript-runner.tsx`
- Delete: `web/components/insights-panel.tsx`
- Delete: `web/components/summary-hero.tsx`
- Delete: `web/components/export-menu.tsx`

- [ ] **Step 1: Update the server page**

```tsx
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseSegments } from "@/lib/segments";
import { parseChapters, parseHighlights } from "@/lib/insights";
import { DetailShell } from "@/components/detail/detail-shell";

type Params = { params: Promise<{ id: string }> };

export default async function TranscriptPage({ params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser();
  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
  });
  if (!t) notFound();

  const initial = {
    status: t.status,
    progress: t.progress,
    stage: t.stage,
    error: t.error,
    segments: parseSegments(t.segments),
    summary: t.summary,
    chapters: parseChapters(t.chapters),
    highlights: parseHighlights(t.highlights),
    summaryState: "idle" as const,
    chaptersState: "idle" as const,
    highlightsState: "idle" as const,
    asrModel: t.asrModel,
    asrFallback: t.asrFallback,
    fallbackReason: null,
  };

  return (
    <DetailShell
      transcript={{
        id: t.id,
        title: t.title,
        language: t.language,
        durationSec: t.durationSec,
        translate: t.translate,
        diarize: t.diarize,
        asrModel: t.asrModel,
        folderId: t.folderId,
      }}
      initial={initial}
      requestedAsrModel={t.requestedAsrModel}
    />
  );
}
```

- [ ] **Step 2: Delete the old client components**

```bash
rm web/components/transcript-runner.tsx
rm web/components/insights-panel.tsx
rm web/components/summary-hero.tsx
rm web/components/export-menu.tsx
```

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0. If any imports still point at the retired files, remove them.

- [ ] **Step 4: Manual dogfood**

Start dev (`cd web && npm run dev`). Open an existing transcript's detail page:
- Header Export opens the modal; txt download works.
- PlayerBar is sticky, shows the waveform, play/pause and skip buttons work, speed pill cycles.
- Each tab renders; Chapters and Highlights play-buttons jump to Transcript tab and start playback at the right time.
- Overflow menu's delete still works.
- Rename (inline) still works.
- If no finished transcript exists, upload a short mp3 via `/new` and wait for processing before clicking through.

- [ ] **Step 5: Commit Slice 2**

```bash
git add web/app/\(app\)/t/\[id\]/page.tsx web/components/detail/ web/components/waveform-player.tsx
git rm web/components/transcript-runner.tsx web/components/insights-panel.tsx web/components/summary-hero.tsx web/components/export-menu.tsx
git commit -m "$(cat <<'EOF'
feat(detail): tabbed shell with sticky player bar

Match .design-ref/project/detail.jsx: replace transcript-runner.tsx
with a focused DetailShell, extract SSE logic into
use-transcription-stream, lift currentTime/tab into
use-detail-state, and ship TranscriptTab / ChaptersTab /
HighlightsTab / placeholder SummaryTab + a minimal ExportModal
shell (full modal lands in Slice 4). Removes the right-side
InsightsPanel and the old ExportMenu + SummaryHero.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Slice 3 — Big Summary backend + UI

**Outcome:** A single `big_summary()` LLM call replaces the old per-kind summarise in the initial pipeline. Prisma drops `summary` and gains `summaryJson` + `actionsState`. The detail `SummaryTab` renders TL;DR + Key Points + sub-tabs (Actions / Q&A) with a side rail. Key-point play chips jump to Transcript tab at the aligned segment. Action-item checkboxes persist to `actionsState` via PATCH.

### Task 1: Pydantic models in `api/insights.py`

**Files:**
- Modify: `api/insights.py`

- [ ] **Step 1: Add models**

Append to `api/insights.py` (keep existing `SummaryResult`, `ChaptersResult`, `HighlightsResult` code unchanged for now — it's still used by the per-kind regenerate route for chapters/highlights; the `summarize()` function becomes unused after Slice 3 Task 3 but leaving it in place avoids a second edit pass):

```py
class KeyPoint(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    detail: str = Field(min_length=1)
    time: float                                  # seconds


class ActionItem(BaseModel):
    text: str = Field(min_length=1)


class BigSummary(BaseModel):
    tldr: str = Field(min_length=1)              # 3–6 sentences
    key_points: list[KeyPoint] = Field(min_length=3, max_length=7)
    actions: list[ActionItem] = Field(max_length=10)
    questions: list[str] = Field(max_length=8)
```

- [ ] **Step 2: Verify import**

Run: `python -c "from api.insights import BigSummary, KeyPoint, ActionItem"`
Expected: no error.

---

### Task 2: `big_summary()` and test

**Files:**
- Modify: `api/insights.py`
- Create: `api/tests/test_big_summary.py`

**Source for test pattern:** `api/tests/test_chapter_snapping.py` (plain pytest, no fixtures).

- [ ] **Step 1: Write the failing test**

```py
# api/tests/test_big_summary.py
import json
from unittest.mock import patch

import pytest

from api.asr import Segment
from api import insights


def _segments() -> list[Segment]:
    return [
        Segment(start=0.0, end=60.0, text="Intro chitchat about REM sleep."),
        Segment(start=60.0, end=120.0, text="Dr Shah outlines the three-pass model."),
        Segment(start=120.0, end=180.0, text="Caffeine quarter-life discussion."),
        Segment(start=180.0, end=240.0, text="Practical schedule recommendations."),
    ]


VALID_JSON = json.dumps({
    "tldr": "Sleep researcher Dr Shah explains REM is about memory integration, not dreams. "
            "She proposes a three-pass consolidation model and discusses applied caffeine timing "
            "and why polyphasic sleep fails.",
    "key_points": [
        {"title": "REM is integration", "detail": "Dreams are a byproduct.", "time": 0.0},
        {"title": "Three-pass model", "detail": "Stabilize, integrate, prune.", "time": 60.0},
        {"title": "Caffeine quarter-life", "detail": "Not half-life.", "time": 120.0},
    ],
    "actions": [{"text": "Follow up on fMRI paper"}],
    "questions": ["How did we get REM wrong for forty years?"],
})

INVALID_JSON = json.dumps({"tldr": "", "key_points": []})


def test_big_summary_parses_valid_response():
    with patch.object(insights, "_chat", return_value=VALID_JSON):
        result = insights.big_summary(_segments())
    assert result is not None
    assert len(result.key_points) == 3
    # time is snapped to one of the segment starts
    boundaries = {0.0, 60.0, 120.0, 180.0}
    assert all(kp.time in boundaries for kp in result.key_points)


def test_big_summary_retries_then_succeeds():
    calls = {"n": 0}
    def fake(_prompt, *, strict=False):
        calls["n"] += 1
        return INVALID_JSON if calls["n"] == 1 else VALID_JSON
    with patch.object(insights, "_chat", side_effect=fake):
        result = insights.big_summary(_segments())
    assert result is not None
    assert calls["n"] == 2


def test_big_summary_falls_back_after_two_failures():
    # Two invalid responses → return value None so the pipeline can write a
    # tldr-only fallback.
    with patch.object(insights, "_chat", return_value=INVALID_JSON):
        result = insights.big_summary(_segments())
    assert result is None
```

- [ ] **Step 2: Run the test**

Run: `python -m pytest api/tests/test_big_summary.py -v`
Expected: FAIL with `AttributeError` or `ImportError` because `big_summary` isn't defined yet.

- [ ] **Step 3: Implement `big_summary()`**

Append to `api/insights.py`:

```py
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
        "key_points: 3–7 items. Each has title (<=120 chars), detail (1–3 sentences), "
        "and time (seconds) that MUST equal one of the listed segment starts. "
        "Order chronologically.\n"
        "actions: up to 10 commitments inferred from speakers. Empty list OK.\n"
        "questions: up to 8 core questions the discussion addressed. "
        "Empty list for monologues.\n\n"
        'Respond as JSON: {"tldr":"...", "key_points":[{"title":"...","detail":"...","time":N}], '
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
        # Snap each key-point time to a segment start. Drop points we can't
        # align — they add noise without a play target.
        snapped: list[KeyPoint] = []
        for kp in parsed.key_points:
            s = _snap_to_boundary(kp.time, boundaries, tol=0.5)
            if s is None:
                continue
            snapped.append(KeyPoint(title=kp.title, detail=kp.detail, time=s))
        if 3 <= len(snapped) <= 7:
            return BigSummary(
                tldr=parsed.tldr,
                key_points=snapped,
                actions=parsed.actions,
                questions=parsed.questions,
            )
    return None
```

- [ ] **Step 4: Re-run the test**

Run: `python -m pytest api/tests/test_big_summary.py -v`
Expected: all three tests pass.

---

### Task 3: Backend pipeline + regenerate route

**Files:**
- Modify: `api/main.py`

- [ ] **Step 1: Replace summary in `_emit_insights()`**

Replace the `summary` block (currently lines 209-217) with a `big_summary` block:

```py
def _emit_insights(result: "TranscriptionResult"):
    try:
        yield _sse({"type": "insight", "kind": "big_summary", "status": "start"})
        bs = insights_mod.big_summary(result.segments)
        if bs is None:
            # Fallback: tldr-only from the older summarize().
            fb = insights_mod.summarize(result.text)
            data = None
            if fb is not None:
                data = {
                    "tldr": fb.summary,
                    "key_points": [],
                    "actions": [],
                    "questions": [],
                }
            yield _sse({"type": "insight", "kind": "big_summary",
                        "status": "done", "data": data})
        else:
            yield _sse({"type": "insight", "kind": "big_summary",
                        "status": "done", "data": bs.model_dump()})
    except Exception as exc:  # noqa: BLE001
        yield _sse({"type": "insight", "kind": "big_summary",
                    "status": "error", "message": str(exc)})

    # ...keep the existing chapters and highlights blocks unchanged below...
```

- [ ] **Step 2: Add the regenerate route handling**

Extend `regenerate_insight` in `api/main.py` to accept `big_summary`. Replace lines 386-422:

```py
@app.post("/insights/{kind}")
def regenerate_insight(kind: str, body: InsightBody) -> StreamingResponse:
    if kind not in {"big_summary", "chapters", "highlights"}:
        raise HTTPException(status_code=400, detail="unknown insight kind")

    def gen():
        try:
            yield _sse({"type": "insight", "kind": kind, "status": "start"})
            segs = [
                Segment(
                    start=float(s["start"]),
                    end=float(s["end"]),
                    text=s["text"],
                )
                for s in body.segments
            ]
            if kind == "big_summary":
                bs = insights_mod.big_summary(segs)
                data = bs.model_dump() if bs else None
            elif kind == "chapters":
                c = insights_mod.chapters(segs)
                data = [ch.model_dump() for ch in c.chapters] if c else None
            else:
                h = insights_mod.highlights(segs)
                data = [x.model_dump() for x in h.highlights] if h else None
            yield _sse({"type": "insight", "kind": kind, "status": "done", "data": data})
        except Exception as exc:  # noqa: BLE001
            yield _sse({"type": "insight", "kind": kind, "status": "error", "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")
```

Note: the old `kind == "summary"` path is gone. The old `summarize()` remains in `insights.py` as the fallback used by `_emit_insights`, but is never invoked via this endpoint.

- [ ] **Step 3: Smoke-run the backend**

Run: `cd api && python -c "from api.main import app; print(list(r.path for r in app.routes))"`
Expected: route list includes `/insights/{kind}`; no import error.

---

### Task 4: Prisma migration — `summary` → `summaryJson` + `actionsState`

**Files:**
- Modify: `web/prisma/schema.prisma`

- [ ] **Step 1: Edit the schema**

Change the `Transcript` model:
- **Remove** `summary String?`.
- **Add** `summaryJson Json?`
- **Add** `actionsState Json?`

Final relevant block:

```prisma
  durationSec   Float?
  segments      String?  // JSON-encoded segments
  text          String?
  summaryJson   Json?    // {tldr, keyPoints[], actions[], questions[]}
  actionsState  Json?    // {"0": true, "2": true, ...}
  chapters      String?  // JSON-encoded
  highlights    String?  // JSON-encoded
```

- [ ] **Step 2: Generate and apply the migration**

Per spec: no production users, so we run a destructive reset in dev. From `web/`:

```bash
cd web
npx prisma migrate dev --name big_summary
# If the CLI asks whether to reset, answer yes.
```

Expected: a new folder `web/prisma/migrations/<timestamp>_big_summary/` with `migration.sql` containing `ALTER TABLE "Transcript" DROP COLUMN "summary", ADD COLUMN "summaryJson" JSONB, ADD COLUMN "actionsState" JSONB;`.

- [ ] **Step 3: Regenerate Prisma client**

Run: `cd web && npx prisma generate`
Expected: success.

---

### Task 5: `big-summary.ts` parser and `speakers.ts` helper

**Files:**
- Create: `web/lib/big-summary.ts`
- Create: `web/lib/speakers.ts`

- [ ] **Step 1: `web/lib/big-summary.ts`**

```ts
import { z } from "zod";
import type { Prisma } from "@prisma/client";

const KeyPointSchema = z.object({
  title: z.string().min(1),
  detail: z.string().min(1),
  time: z.number(),
});

const ActionItemSchema = z.object({ text: z.string().min(1) });

const BigSummarySchema = z.object({
  tldr: z.string().min(1),
  key_points: z.array(KeyPointSchema).default([]),
  actions: z.array(ActionItemSchema).default([]),
  questions: z.array(z.string()).default([]),
});

export type KeyPoint = z.infer<typeof KeyPointSchema>;
export type ActionItem = z.infer<typeof ActionItemSchema>;

export type BigSummary = {
  tldr: string;
  keyPoints: KeyPoint[];
  actions: ActionItem[];
  questions: string[];
};

export function parseBigSummary(json: Prisma.JsonValue | null | undefined): BigSummary | null {
  if (json == null) return null;
  const parsed = BigSummarySchema.safeParse(json);
  if (!parsed.success) return null;
  const { tldr, key_points, actions, questions } = parsed.data;
  return { tldr, keyPoints: key_points, actions, questions };
}

export type ActionsState = Record<string, boolean>;

export function parseActionsState(json: Prisma.JsonValue | null | undefined): ActionsState {
  if (!json || typeof json !== "object" || Array.isArray(json)) return {};
  const out: ActionsState = {};
  for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
    if (/^\d+$/.test(k) && typeof v === "boolean") out[k] = v;
  }
  return out;
}
```

- [ ] **Step 2: `web/lib/speakers.ts`**

Lift the hash-to-color mapping out of `web/components/segment-list.tsx:12-26`:

```ts
const SPEAKER_HEX = [
  "#00e28e", "#60a5fa", "#f472b6", "#fbbf24", "#a78bfa", "#34d399",
] as const;

export function speakerColor(speaker: string | null | undefined): string {
  if (!speaker) return "#a1a1aa";
  let hash = 0;
  for (const ch of speaker) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return SPEAKER_HEX[Math.abs(hash) % SPEAKER_HEX.length];
}

export function speakingPercentByTotal(
  segments: { start: number; end: number; speaker?: string | null }[],
  total: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (total <= 0) return out;
  for (const s of segments) {
    if (!s.speaker) continue;
    out[s.speaker] = (out[s.speaker] ?? 0) + Math.max(0, s.end - s.start);
  }
  for (const k of Object.keys(out)) out[k] = Math.round((out[k] / total) * 100);
  return out;
}

export function speakerLabel(id: string): string {
  // Placeholder: Slice 3 leaves rename as decorative, so just titleCase the id.
  const t = id.toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
```

Also update `segment-list.tsx` to import `speakerColor` from `@/lib/speakers` (replace local `SPEAKER_COLORS` and `speakerColor` with the import). Keep the existing Tailwind class-based style in `segment-list.tsx` by adapting: `speakerColor()` now returns a hex string, so update the className template to use an inline style or an adapter. Simplest: keep the old class-based helper in `segment-list.tsx` but rename it locally, and use `speakers.ts` only for the new SummaryTab + DetailHeader usage where we want the hex for inline styles.

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 6: Update SSE handlers (web stream + insights routes)

**Files:**
- Modify: `web/app/api/transcriptions/[id]/stream/route.ts`
- Modify: `web/app/api/transcriptions/[id]/insights/route.ts`
- Modify: `web/components/detail/use-transcription-stream.ts`

- [ ] **Step 1: Update `stream/route.ts` persist function**

Replace the `event.type === "insight"` branch in `persist()` (currently lines 240-254) with:

```ts
  if (event.type === "insight" && event.status === "done") {
    if (event.kind === "big_summary") {
      // event.data is already the shape big-summary.ts expects (snake_case
      // from Python). Write raw JSON — the parser on read normalizes casing.
      await prisma.transcript.update({
        where: { id },
        data: { summaryJson: (event.data ?? null) as Prisma.InputJsonValue | null },
      });
    } else if (event.kind === "chapters") {
      const payload = event.data == null ? null : JSON.stringify(event.data);
      await prisma.transcript.update({ where: { id }, data: { chapters: payload } });
    } else if (event.kind === "highlights") {
      const payload = event.data == null ? null : JSON.stringify(event.data);
      await prisma.transcript.update({ where: { id }, data: { highlights: payload } });
    }
    return;
  }
```

Also widen `InsightKind` at the top of the file to `"big_summary" | "chapters" | "highlights"`, and import `Prisma` from `@prisma/client`.

- [ ] **Step 2: Update `insights/route.ts`**

Replace the body type and persistence logic. The full relevant shape:

```ts
type Body = { kind: "big_summary" | "chapters" | "highlights" };

// ...inside POST, after reading body:
if (!body?.kind || !["big_summary", "chapters", "highlights"].includes(body.kind)) {
  return new Response("bad kind", { status: 400 });
}

// Inside the SSE forwarder, on status === "done":
if (body.kind === "big_summary") {
  await prisma.transcript.update({
    where: { id },
    data: { summaryJson: (ev.data ?? null) as Prisma.InputJsonValue | null },
  });
} else if (body.kind === "chapters") {
  await prisma.transcript.update({
    where: { id },
    data: { chapters: ev.data ? JSON.stringify(ev.data) : null },
  });
} else {
  await prisma.transcript.update({
    where: { id },
    data: { highlights: ev.data ? JSON.stringify(ev.data) : null },
  });
}
```

- [ ] **Step 3: Update `use-transcription-stream.ts`**

Two changes:
1. Widen `InsightKind` to `"big_summary" | "chapters" | "highlights"`, and update the state field names: `summary → bigSummary`, `summaryState → bigSummaryState`. Type `bigSummary: BigSummary | null`.
2. When an `insight` event with `kind: "big_summary"` and `status: "done"` arrives, call `parseBigSummary(event.data)` and set `bigSummary` to the parsed value (or `null`).

Update the function signature of `regenerate` to accept `"big_summary" | "chapters" | "highlights"`. The existing chapters/highlights branches keep working because `event.data` matches their JSON shape.

The `StreamState` type export widens accordingly. Adjust `DetailShell` and `SummaryTab` props (Task 8) to use `bigSummary` + `bigSummaryState`.

- [ ] **Step 4: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 7: Extend `PATCH /api/transcriptions/[id]` for `actionsState`

**Files:**
- Modify: `web/app/api/transcriptions/[id]/route.ts`

- [ ] **Step 1: Widen the PATCH body and persistence**

```ts
type PatchBody = {
  title?: string;
  folderId?: string | null;
  segments?: unknown;
  text?: string;
  status?: string;
  actionsState?: Record<string, boolean>;
};

// ... inside PATCH, after reading body:
if (body.actionsState !== undefined) {
  if (!isValidActionsState(body.actionsState)) {
    return NextResponse.json({ error: "invalid actionsState" }, { status: 400 });
  }
  data.actionsState = body.actionsState;
}
```

Add at the bottom of the file:

```ts
function isValidActionsState(v: unknown): v is Record<string, boolean> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (!/^\d+$/.test(k)) return false;
    if (typeof val !== "boolean") return false;
  }
  return true;
}
```

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 8: Build `SummaryTab` + subcomponents

**Files:**
- Rewrite: `web/components/detail/summary-tab.tsx`
- Create: `web/components/detail/summary/tldr-block.tsx`
- Create: `web/components/detail/summary/key-point-card.tsx`
- Create: `web/components/detail/summary/actions-section.tsx`
- Create: `web/components/detail/summary/questions-section.tsx`
- Create: `web/components/detail/summary/summary-side-rail.tsx`

**Source:** `.design-ref/project/detail.jsx:182-396`.

- [ ] **Step 1: `tldr-block.tsx`**

Port lines 230-236 of the design. Props: `{ tldr: string; wordCount: number; readingMin: number }`. Section label shows `~{readingMin} min read`.

- [ ] **Step 2: `key-point-card.tsx`**

Port lines 323-348. Props:

```ts
export function KeyPointCard({
  point, index, onJump,
}: {
  point: { title: string; detail: string; time: number };
  index: number;
  onJump: (sec: number) => void;  // DetailShell.jumpToTab("transcript", sec)
}): JSX.Element;
```

Default `open=true`; clicking card body toggles collapse; play-button chip stops propagation and calls `onJump`.

- [ ] **Step 3: `actions-section.tsx`**

Props:

```ts
export function ActionsSection({
  actions, actionsState, onToggle,
}: {
  actions: { text: string }[];
  actionsState: Record<string, boolean>;
  onToggle: (index: number) => void;
}): JSX.Element;
```

Port lines 350-369 of the design. Optimistic UI: the shell passes `onToggle` that flips the key locally and POSTs `PATCH /api/transcriptions/[id]` with the new `actionsState`. Rendered list shows `line-through` + `opacity-50` when `actionsState[i] === true`.

- [ ] **Step 4: `questions-section.tsx`**

Port lines 371-389. Props: `{ questions: string[] }`.

- [ ] **Step 5: `summary-side-rail.tsx`**

Port lines 249-299. Three glass cards in a sticky column:

```ts
export function SummarySideRail({
  durationSec, segments, chapters, highlights, speakers, language, onJumpHighlight,
}: {
  durationSec: number | null;
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  speakers: { id: string; pct: number }[];
  language: string | null;
  onJumpHighlight: (sec: number) => void;
}): JSX.Element;
```

- **At a glance**: duration (mono), words (sum of whitespace-split across segments), speaker count, language, chapter count, reading time (`Math.max(1, round(words/220))` min).
- **Pull quotes**: top 3 `highlights` — click to jump.
- **Speakers**: dot + label + `pct%`. Rename button is decorative (no onClick, greyed text).

- [ ] **Step 6: Rewrite `summary-tab.tsx`**

```tsx
"use client";

import { useMemo, useState } from "react";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary, ActionsState } from "@/lib/big-summary";
import { speakingPercentByTotal, speakerLabel } from "@/lib/speakers";
import { TldrBlock } from "./summary/tldr-block";
import { KeyPointCard } from "./summary/key-point-card";
import { ActionsSection } from "./summary/actions-section";
import { QuestionsSection } from "./summary/questions-section";
import { SummarySideRail } from "./summary/summary-side-rail";

type Sub = "overview" | "actions" | "questions";

export function SummaryTab({
  transcriptId, summary, actionsState, state,
  segments, chapters, highlights, language, durationSec,
  onJump, onRegenerate,
}: {
  transcriptId: string;
  summary: BigSummary | null;
  actionsState: ActionsState;
  state: "idle" | "loading" | "error";
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  language: string | null;
  durationSec: number | null;
  onJump: (sec: number) => void;
  onRegenerate: () => void;
}) {
  const [sub, setSub] = useState<Sub>("overview");
  const [local, setLocal] = useState(actionsState);

  const words = useMemo(() => {
    let n = 0;
    for (const s of segments)
      n += s.text.trim().split(/\s+/).filter(Boolean).length;
    return n;
  }, [segments]);
  const readingMin = Math.max(1, Math.round(words / 220));

  const speakers = useMemo(() => {
    const pct = speakingPercentByTotal(segments, durationSec ?? 0);
    return Object.entries(pct)
      .sort(([, a], [, b]) => b - a)
      .map(([id, p]) => ({ id, pct: p }));
  }, [segments, durationSec]);

  const openActions =
    summary?.actions.filter((_, i) => !local[String(i)]).length ?? 0;

  const toggleAction = (idx: number) => {
    const key = String(idx);
    const next = { ...local, [key]: !local[key] };
    setLocal(next);
    void fetch(`/api/transcriptions/${transcriptId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionsState: next }),
    }).catch(() => {
      // Rollback on failure.
      setLocal(actionsState);
    });
  };

  if (state === "loading" && !summary) {
    return <div className="px-6 py-12 text-sm text-muted">Generating summary…</div>;
  }
  if (!summary) {
    return (
      <div className="flex items-center justify-between px-6 py-12 text-sm text-muted">
        <span>No summary yet.</span>
        <button
          type="button"
          onClick={onRegenerate}
          className="rounded-lg bg-accent/10 px-3 py-1.5 text-[12px] font-semibold text-accent hover:bg-accent/15"
        >
          Generate summary
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      {/* Toolbar: sub-tab pills + Regenerate + Copy summary */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <SubTabs
          sub={sub}
          onChange={setSub}
          openActions={openActions}
          questionsCount={summary.questions.length}
        />
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onRegenerate}
            disabled={state === "loading"}
            className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-foreground disabled:opacity-40"
          >
            Regenerate
          </button>
        </div>
      </div>

      {sub === "overview" ? (
        <div className="grid gap-8" style={{ gridTemplateColumns: "minmax(0,1fr) 300px" }}>
          <div className="min-w-0">
            <TldrBlock tldr={summary.tldr} wordCount={words} readingMin={readingMin} />
            <div className="mt-10">
              <div className="mb-3 text-[12px] font-bold uppercase tracking-[0.15em]">
                Key points · {summary.keyPoints.length}
              </div>
              <div className="flex flex-col gap-3">
                {summary.keyPoints.map((p, i) => (
                  <KeyPointCard key={i} point={p} index={i} onJump={onJump} />
                ))}
              </div>
            </div>
          </div>
          <SummarySideRail
            durationSec={durationSec}
            segments={segments}
            chapters={chapters}
            highlights={highlights}
            speakers={speakers}
            language={language}
            onJumpHighlight={onJump}
          />
        </div>
      ) : sub === "actions" ? (
        <ActionsSection
          actions={summary.actions}
          actionsState={local}
          onToggle={toggleAction}
        />
      ) : (
        <QuestionsSection questions={summary.questions} />
      )}
    </div>
  );
}

function SubTabs({
  sub, onChange, openActions, questionsCount,
}: {
  sub: Sub;
  onChange: (s: Sub) => void;
  openActions: number;
  questionsCount: number;
}) {
  const pills: { v: Sub; label: string; count?: number }[] = [
    { v: "overview", label: "Overview" },
    { v: "actions", label: "Actions", count: openActions },
    { v: "questions", label: "Q&A", count: questionsCount },
  ];
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-0.5">
      {pills.map((p) => {
        const active = sub === p.v;
        return (
          <button
            key={p.v}
            type="button"
            onClick={() => onChange(p.v)}
            className={
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium transition " +
              (active
                ? "bg-surface text-foreground shadow-[0_1px_0_rgba(255,255,255,0.05)_inset,0_2px_8px_rgba(0,0,0,0.3)]"
                : "text-muted hover:text-foreground")
            }
          >
            {p.label}
            {p.count != null && p.count > 0 ? (
              <span className="rounded bg-[var(--overlay-1)] px-1 font-mono text-[10px] font-bold text-muted/70">
                {p.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 7: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 9: Wire new SummaryTab into DetailShell, dogfood, commit Slice 3

**Files:**
- Modify: `web/components/detail/detail-shell.tsx`
- Modify: `web/app/(app)/t/[id]/page.tsx`

- [ ] **Step 1: Plumb BigSummary through**

In `DetailShell`, replace the SummaryTab call with:

```tsx
<SummaryTab
  transcriptId={transcript.id}
  summary={stream.bigSummary}
  actionsState={initial.actionsState}
  state={stream.bigSummaryState}
  segments={stream.segments}
  chapters={stream.chapters}
  highlights={stream.highlights}
  language={transcript.language}
  durationSec={transcript.durationSec}
  onJump={(sec) => state.jumpToTab("transcript", sec)}
  onRegenerate={() => stream.regenerate("big_summary")}
/>
```

Update `DetailShell` props to accept `initial.actionsState: ActionsState` (add to the shell's prop type).

- [ ] **Step 2: Update the page to pass big summary + actions state**

In `web/app/(app)/t/[id]/page.tsx`:

```tsx
import { parseBigSummary, parseActionsState } from "@/lib/big-summary";
// ...
const initial = {
  // ...existing fields, remove summary
  bigSummary: parseBigSummary(t.summaryJson),
  actionsState: parseActionsState(t.actionsState),
  bigSummaryState: "idle" as const,
  // ...
};
```

Drop the `summary` field. Adjust `useTranscriptionStream`'s `initial` type accordingly.

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

- [ ] **Step 4: Manual dogfood**

Start dev. Create a fresh transcript from a short mp3 (10–60s) and wait for it to finish. Verify:
- The Summary tab shows TL;DR + Key Points.
- Each Key Point card's play button jumps to the Transcript tab and starts playback at the aligned second.
- Actions sub-tab: toggling a checkbox persists (refresh page, state restored).
- Q&A sub-tab: renders numbered questions.
- Side rail shows reasonable numbers for duration/words/speakers/chapters/reading time and pull quotes.
- Regenerate button re-runs big_summary and re-populates the UI without a full page reload.

- [ ] **Step 5: Commit Slice 3**

```bash
git add api/insights.py api/main.py api/tests/test_big_summary.py \
  web/prisma/schema.prisma web/prisma/migrations/*_big_summary \
  web/lib/big-summary.ts web/lib/speakers.ts \
  web/components/segment-list.tsx \
  web/components/detail/summary-tab.tsx \
  web/components/detail/summary/ \
  web/components/detail/use-transcription-stream.ts \
  web/components/detail/detail-shell.tsx \
  web/app/\(app\)/t/\[id\]/page.tsx \
  web/app/api/transcriptions/\[id\]/route.ts \
  web/app/api/transcriptions/\[id\]/stream/route.ts \
  web/app/api/transcriptions/\[id\]/insights/route.ts
git commit -m "$(cat <<'EOF'
feat(insights): big summary backend + tabbed summary UI

Replace the plain-string summary with a single big_summary() LLM
call that returns {tldr, key_points, actions, questions}. Drop
the old summary column; add summaryJson + actionsState Json
columns. Web now renders TL;DR + Key Points + Actions + Q&A with
a sticky side rail, wires action-item checkboxes to PATCH, and
makes each key point's play chip jump to the transcript tab.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Slice 4 — Rich Export modal

**Outcome:** Export from the detail header, the library ActionBar, and card-hover opens a full modal with a format sidebar (txt/srt/vtt/json/docx/pdf), options grid, live preview pane, and a download footer. Library multi-select bundles the selected transcripts as a `.zip` via a new `POST /api/transcriptions/export-bundle`. DOCX via `docx`, PDF via `@react-pdf/renderer`, ZIP via `archiver`.

### Task 1: Install dependencies

**Files:**
- Modify: `web/package.json`, `web/package-lock.json`

- [ ] **Step 1: Install**

Run from `web/`:

```bash
cd web
npm install docx @react-pdf/renderer archiver
npm install -D @types/archiver
```

Expected: `package.json` updated, lockfile updated.

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 2: Extend exporter types and server route

**Files:**
- Modify: `web/lib/exporters.ts`
- Modify: `web/app/api/transcriptions/[id]/export/route.ts`

- [ ] **Step 1: Widen `ExportFormat` and add options shape**

In `web/lib/exporters.ts`:

```ts
export type ExportFormat = "txt" | "srt" | "vtt" | "json" | "docx" | "pdf";

export type ExportOptions = {
  timestamps: boolean;
  speakers: boolean;
  chapters: boolean;
  summary: boolean;
  highlights: boolean;
};

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  timestamps: true,
  speakers: true,
  chapters: true,
  summary: false,
  highlights: false,
};

export function parseExportOptions(opts: string | null): ExportOptions {
  if (!opts) return DEFAULT_EXPORT_OPTIONS;
  try {
    const decoded = JSON.parse(Buffer.from(opts, "base64").toString("utf-8"));
    return {
      timestamps: Boolean(decoded.timestamps ?? true),
      speakers:   Boolean(decoded.speakers   ?? true),
      chapters:   Boolean(decoded.chapters   ?? true),
      summary:    Boolean(decoded.summary    ?? false),
      highlights: Boolean(decoded.highlights ?? false),
    };
  } catch {
    return DEFAULT_EXPORT_OPTIONS;
  }
}
```

Extend `contentTypeFor` + `fileExtFor` for docx (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`, ext `docx`) and pdf (`application/pdf`, ext `pdf`).

- [ ] **Step 2: Update the GET route**

```ts
// web/app/api/transcriptions/[id]/export/route.ts
import { exportToDocx } from "@/lib/exporters/docx";
import { exportToPdf } from "@/lib/exporters/pdf";
import { parseExportOptions } from "@/lib/exporters";

const FORMATS: ReadonlySet<ExportFormat> = new Set([
  "txt", "srt", "vtt", "json", "docx", "pdf",
]);

export async function GET(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const fmt = (url.searchParams.get("format") ?? "txt") as ExportFormat;
  if (!FORMATS.has(fmt)) {
    return NextResponse.json({ error: "unsupported format" }, { status: 400 });
  }
  const opts = parseExportOptions(url.searchParams.get("opts"));

  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });

  const segments = parseSegments(t.segments);
  const chapters = parseChapters(t.chapters);
  const highlights = parseHighlights(t.highlights);
  const summary = parseBigSummary(t.summaryJson);

  const safeName = t.title.replace(/[^a-z0-9\-_.]+/gi, "_").slice(0, 80) || "transcript";
  const headers = {
    "Content-Type": contentTypeFor(fmt),
    "Content-Disposition": `attachment; filename="${safeName}.${fileExtFor(fmt)}"`,
    "Cache-Control": "no-store",
  };

  if (fmt === "docx") {
    const buf = await exportToDocx({ transcript: t, segments, chapters, highlights, summary, opts });
    return new Response(buf, { headers });
  }
  if (fmt === "pdf") {
    const buf = await exportToPdf({ transcript: t, segments, chapters, highlights, summary, opts });
    return new Response(buf, { headers });
  }

  const body = exportSegments(segments, fmt, {
    title: t.title, language: t.language, opts, chapters, highlights, summary,
  });
  return new Response(body, { headers });
}
```

Extend `exportSegments` in `web/lib/exporters.ts` to accept `opts`, `chapters`, `highlights`, `summary`. For txt: when `opts.speakers === false`, omit the leading `SPEAKER:` prefix; when `opts.timestamps`, prefix each segment with `[MM:SS]`; when `opts.chapters`, insert `== CHAPTER: Title ==` at the chapter boundaries (nearest segment); when `opts.summary`, prepend the TL;DR; when `opts.highlights`, append a `HIGHLIGHTS` section. For srt/vtt/json: `opts.timestamps` is always on (inherent), `opts.speakers` controls speaker prefixes, `opts.chapters/summary/highlights` attach extra fields in json or append comments/notes in srt/vtt. Keep it pragmatic — exact format shapes match the existing output where an option doesn't apply.

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 3: DOCX exporter

**Files:**
- Create: `web/lib/exporters/docx.ts`

- [ ] **Step 1: Write the exporter**

```ts
import {
  Document, Paragraph, TextRun, HeadingLevel, Packer,
} from "docx";
import type { Transcript } from "@prisma/client";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary } from "@/lib/big-summary";
import type { ExportOptions } from "@/lib/exporters";
import { formatDuration } from "@/lib/format";

export async function exportToDocx(args: {
  transcript: Transcript;
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  summary: BigSummary | null;
  opts: ExportOptions;
}): Promise<Buffer> {
  const { transcript, segments, chapters, summary, opts, highlights } = args;
  const children: Paragraph[] = [];

  children.push(new Paragraph({
    text: transcript.title,
    heading: HeadingLevel.HEADING_1,
  }));

  if (opts.summary && summary) {
    children.push(new Paragraph({ text: "TL;DR", heading: HeadingLevel.HEADING_2 }));
    children.push(new Paragraph({ text: summary.tldr }));
  }

  if (opts.chapters && chapters.length > 0) {
    children.push(new Paragraph({ text: "Transcript", heading: HeadingLevel.HEADING_2 }));
  }

  const chapterBySegment = mapChaptersToSegments(chapters, segments);

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const chTitle = chapterBySegment.get(i);
    if (opts.chapters && chTitle) {
      children.push(new Paragraph({
        text: chTitle, heading: HeadingLevel.HEADING_3,
      }));
    }
    const runs: TextRun[] = [];
    if (opts.timestamps) {
      runs.push(new TextRun({
        text: `[${formatDuration(seg.start)}] `, bold: true,
      }));
    }
    if (opts.speakers && seg.speaker) {
      runs.push(new TextRun({ text: `${seg.speaker}: `, bold: true }));
    }
    runs.push(new TextRun({ text: seg.text }));
    children.push(new Paragraph({ children: runs }));
  }

  if (opts.highlights && highlights.length > 0) {
    children.push(new Paragraph({ text: "Highlights", heading: HeadingLevel.HEADING_2 }));
    for (const h of highlights) {
      children.push(new Paragraph({
        children: [
          new TextRun({ text: `"${h.text}" `, italics: true }),
          new TextRun({ text: `(${formatDuration(h.start)})` }),
        ],
      }));
    }
  }

  const doc = new Document({ sections: [{ properties: {}, children }] });
  return await Packer.toBuffer(doc);
}

function mapChaptersToSegments(chapters: Chapter[], segments: Segment[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const ch of chapters) {
    let best = -1;
    let delta = Infinity;
    for (let i = 0; i < segments.length; i++) {
      const d = Math.abs(segments[i].start - ch.start);
      if (d < delta) { delta = d; best = i; }
    }
    if (best >= 0 && delta <= 0.5) out.set(best, ch.title);
  }
  return out;
}
```

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 4: PDF exporter

**Files:**
- Create: `web/lib/exporters/pdf.tsx`

- [ ] **Step 1: Write the exporter**

`@react-pdf/renderer` renders JSX to a PDF on the server. Use Node `renderToBuffer` from the library.

```tsx
import React from "react";
import {
  Document, Page, Text, View, StyleSheet, renderToBuffer,
} from "@react-pdf/renderer";
import type { Transcript } from "@prisma/client";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary } from "@/lib/big-summary";
import type { ExportOptions } from "@/lib/exporters";
import { formatDuration } from "@/lib/format";

const styles = StyleSheet.create({
  page: { padding: 48, fontSize: 10.5, fontFamily: "Helvetica" },
  h1: { fontSize: 18, fontWeight: 700, marginBottom: 12 },
  h2: { fontSize: 13, fontWeight: 700, marginTop: 14, marginBottom: 6 },
  h3: { fontSize: 11, fontWeight: 700, marginTop: 10, marginBottom: 4 },
  body: { lineHeight: 1.5, marginBottom: 6 },
  speaker: { fontWeight: 700 },
  time: { fontFamily: "Courier", color: "#555" },
  quote: { fontStyle: "italic", marginBottom: 4 },
});

export async function exportToPdf(args: {
  transcript: Transcript;
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  summary: BigSummary | null;
  opts: ExportOptions;
}): Promise<Buffer> {
  const { transcript, segments, chapters, summary, highlights, opts } = args;
  const chapterByIdx = mapChaptersToSegments(chapters, segments);

  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{transcript.title}</Text>
        {opts.summary && summary ? (
          <>
            <Text style={styles.h2}>TL;DR</Text>
            <Text style={styles.body}>{summary.tldr}</Text>
          </>
        ) : null}
        {opts.chapters && chapters.length > 0 ? (
          <Text style={styles.h2}>Transcript</Text>
        ) : null}
        {segments.map((seg, i) => (
          <View key={i} wrap>
            {opts.chapters && chapterByIdx.get(i) ? (
              <Text style={styles.h3}>{chapterByIdx.get(i)}</Text>
            ) : null}
            <Text style={styles.body}>
              {opts.timestamps ? (
                <Text style={styles.time}>[{formatDuration(seg.start)}] </Text>
              ) : null}
              {opts.speakers && seg.speaker ? (
                <Text style={styles.speaker}>{seg.speaker}: </Text>
              ) : null}
              {seg.text}
            </Text>
          </View>
        ))}
        {opts.highlights && highlights.length > 0 ? (
          <>
            <Text style={styles.h2}>Highlights</Text>
            {highlights.map((h, i) => (
              <Text key={i} style={styles.quote}>
                &quot;{h.text}&quot; ({formatDuration(h.start)})
              </Text>
            ))}
          </>
        ) : null}
      </Page>
    </Document>
  );
  return await renderToBuffer(doc);
}

function mapChaptersToSegments(chapters: Chapter[], segments: Segment[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const ch of chapters) {
    let best = -1;
    let delta = Infinity;
    for (let i = 0; i < segments.length; i++) {
      const d = Math.abs(segments[i].start - ch.start);
      if (d < delta) { delta = d; best = i; }
    }
    if (best >= 0 && delta <= 0.5) out.set(best, ch.title);
  }
  return out;
}
```

- [ ] **Step 2: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 5: ZIP bundler + new bundle route

**Files:**
- Create: `web/lib/exporters/zip.ts`
- Create: `web/app/api/transcriptions/export-bundle/route.ts`

- [ ] **Step 1: `zip.ts` streaming helper**

```ts
import archiver from "archiver";
import { Readable } from "node:stream";

export function zipStream(
  entries: AsyncIterable<{ name: string; body: Buffer | string }>,
): ReadableStream<Uint8Array> {
  const archive = archiver("zip", { zlib: { level: 6 } });
  const nodeStream = archive as unknown as Readable;

  // Kick off entry ingestion without awaiting.
  (async () => {
    try {
      for await (const e of entries) archive.append(e.body, { name: e.name });
      await archive.finalize();
    } catch (err) {
      archive.abort();
    }
  })();

  return Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
}
```

- [ ] **Step 2: `export-bundle/route.ts`**

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  contentTypeFor, exportSegments, fileExtFor, parseExportOptions,
  type ExportFormat,
} from "@/lib/exporters";
import { exportToDocx } from "@/lib/exporters/docx";
import { exportToPdf } from "@/lib/exporters/pdf";
import { parseSegments } from "@/lib/segments";
import { parseChapters, parseHighlights } from "@/lib/insights";
import { parseBigSummary } from "@/lib/big-summary";
import { zipStream } from "@/lib/exporters/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  ids: string[];
  format: ExportFormat;
  opts?: Record<string, boolean>;
};

const FORMATS: ReadonlySet<ExportFormat> = new Set([
  "txt", "srt", "vtt", "json", "docx", "pdf",
]);

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const body = (await req.json()) as Body;
  if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > 50) {
    return NextResponse.json({ error: "ids invalid (1..50)" }, { status: 400 });
  }
  if (!FORMATS.has(body.format)) {
    return NextResponse.json({ error: "unsupported format" }, { status: 400 });
  }

  const opts = parseExportOptions(
    body.opts ? Buffer.from(JSON.stringify(body.opts)).toString("base64") : null,
  );

  const rows = await prisma.transcript.findMany({
    where: { id: { in: body.ids }, userId: user.id },
  });
  if (rows.length === 0) {
    return NextResponse.json({ error: "no transcripts" }, { status: 404 });
  }

  const fmt = body.format;
  async function* entries() {
    for (const t of rows) {
      const safeName =
        t.title.replace(/[^a-z0-9\-_.]+/gi, "_").slice(0, 80) || t.id;
      const segments = parseSegments(t.segments);
      const chapters = parseChapters(t.chapters);
      const highlights = parseHighlights(t.highlights);
      const summary = parseBigSummary(t.summaryJson);

      let body: Buffer | string;
      if (fmt === "docx") {
        body = await exportToDocx({ transcript: t, segments, chapters, highlights, summary, opts });
      } else if (fmt === "pdf") {
        body = await exportToPdf({ transcript: t, segments, chapters, highlights, summary, opts });
      } else {
        body = exportSegments(segments, fmt, {
          title: t.title, language: t.language,
          opts, chapters, highlights, summary,
        });
      }
      yield { name: `${safeName}.${fileExtFor(fmt)}`, body };
    }
  }

  const stream = zipStream(entries());
  return new Response(stream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="scribe-export.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
```

- [ ] **Step 3: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 6: Full `ExportModal` UI

**Files:**
- Rewrite: `web/components/detail/export-modal/export-modal.tsx`
- Create: `web/components/detail/export-modal/export-format-sidebar.tsx`
- Create: `web/components/detail/export-modal/export-options.tsx`
- Create: `web/components/detail/export-modal/export-preview.tsx`

**Source:** `.design-ref/project/detail.jsx:505-655`.

- [ ] **Step 1: `export-format-sidebar.tsx`**

Renders six pill-style buttons (txt/srt/vtt/json/docx/pdf) per design lines 516-565. Props:

```ts
export const EXPORT_FORMATS = [
  { f: "txt", label: "Plain text", desc: "Flowing prose, optional speakers", ext: "TXT" },
  { f: "srt", label: "SubRip", desc: "Subtitles for video editors", ext: "SRT" },
  { f: "vtt", label: "Web VTT", desc: "HTML5 <track> captions", ext: "VTT" },
  { f: "json", label: "JSON", desc: "Full structured data", ext: "JSON" },
  { f: "docx", label: "Word", desc: "Transcript + summary", ext: "DOCX" },
  { f: "pdf", label: "PDF", desc: "Print-ready report", ext: "PDF" },
] as const;

export function ExportFormatSidebar({
  value, onChange,
}: {
  value: ExportFormat;
  onChange: (f: ExportFormat) => void;
}): JSX.Element;
```

- [ ] **Step 2: `export-options.tsx`**

Six checkboxes per design lines 569-584: timestamps, speakers, chapters, summary, highlights. For formats where an option doesn't apply (e.g. srt always has timestamps), render the checkbox disabled with a muted tooltip ("Always included for SRT").

```ts
export function ExportOptions({
  format, opts, onChange,
}: {
  format: ExportFormat;
  opts: ExportOptions;
  onChange: (o: ExportOptions) => void;
}): JSX.Element;
```

- [ ] **Step 3: `export-preview.tsx`**

Renders a ~120-line client preview for each format. Reuse the same text-format logic from `web/lib/exporters.ts` — call `exportSegments(segments.slice(0, 10), format, {opts, ...})` for the text formats. For docx/pdf, render a static JSX block that mimics the design's schematic preview (lines 624-637 in detail.jsx). Show a loading placeholder if segments are empty.

- [ ] **Step 4: Rewrite `export-modal.tsx`**

```tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, X } from "lucide-react";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary } from "@/lib/big-summary";
import {
  DEFAULT_EXPORT_OPTIONS, fileExtFor,
  type ExportFormat, type ExportOptions,
} from "@/lib/exporters";
import { ExportFormatSidebar } from "./export-format-sidebar";
import { ExportOptionsComp } from "./export-options";
import { ExportPreview } from "./export-preview";

type Mode =
  | { kind: "single"; transcript: { id: string; title: string; segments: Segment[]; chapters: Chapter[]; highlights: Highlight[]; summary: BigSummary | null } }
  | { kind: "bundle"; ids: string[] };

export function ExportModal({
  open, onClose, mode,
}: {
  open: boolean;
  onClose: () => void;
  mode: Mode;
}) {
  const [format, setFormat] = useState<ExportFormat>("srt");
  const [opts, setOpts] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (!open) setError(null); }, [open]);

  const filename = useMemo(() => {
    if (mode.kind === "bundle") return "scribe-export.zip";
    const safe = mode.transcript.title.replace(/[^a-z0-9\-_.]+/gi, "_").slice(0, 80);
    return `${safe || "transcript"}.${fileExtFor(format)}`;
  }, [mode, format]);

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode.kind === "single") {
        const params = new URLSearchParams({
          format,
          opts: Buffer.from(JSON.stringify(opts)).toString("base64"),
        });
        window.location.href =
          `/api/transcriptions/${mode.transcript.id}/export?${params.toString()}`;
        // Download navigates via browser; close shortly.
        setTimeout(() => { setBusy(false); onClose(); }, 250);
      } else {
        const res = await fetch("/api/transcriptions/export-bundle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: mode.ids, format, opts }),
        });
        if (!res.ok) throw new Error(await res.text());
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = filename; a.click();
        URL.revokeObjectURL(url);
        setBusy(false); onClose();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
      setBusy(false);
    }
  };

  if (!open) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-start justify-center p-8 backdrop-blur-sm"
      style={{ background: "rgba(0,0,0,0.5)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-16 w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-10px_rgba(0,0,0,0.8)]"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-base font-bold">Export transcript</h2>
            <p className="mt-0.5 text-xs text-muted/70">
              {mode.kind === "single" ? mode.transcript.title : `${mode.ids.length} transcripts`}
            </p>
          </div>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-[var(--overlay-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid" style={{ gridTemplateColumns: "220px 1fr" }}>
          <div className="border-r border-border bg-[var(--overlay-3)] p-3">
            <ExportFormatSidebar value={format} onChange={setFormat} />
          </div>
          <div className="p-5">
            <ExportOptionsComp format={format} opts={opts} onChange={setOpts} />
            <div className="mt-5">
              {mode.kind === "single" ? (
                <ExportPreview
                  format={format}
                  opts={opts}
                  segments={mode.transcript.segments.slice(0, 12)}
                  chapters={mode.transcript.chapters}
                  highlights={mode.transcript.highlights}
                  summary={mode.transcript.summary}
                  title={mode.transcript.title}
                />
              ) : (
                <p className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-4 text-xs text-muted">
                  Bundle of {mode.ids.length} {format.toUpperCase()} files delivered as a single .zip.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-border px-6 py-4">
          {error ? (
            <span className="text-xs text-danger">{error}</span>
          ) : (
            <span className="font-mono text-[11px] text-muted/70">{filename}</span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button onClick={onClose} className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-4 py-2 text-[12.5px] font-semibold">
              Cancel
            </button>
            <button
              onClick={download}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-b from-accent to-[#00c97e] px-5 py-2 text-[13px] font-bold text-accent-foreground disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {busy ? "Preparing…" : `Download .${format}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

---

### Task 7: Wire-ups and Slice 4 commit

**Files:**
- Modify: `web/components/detail/detail-shell.tsx`
- Modify: `web/components/library/action-bar.tsx`
- Modify: `web/components/library/transcript-card.tsx`

- [ ] **Step 1: Swap the detail ExportModal call**

In `DetailShell`, change:

```tsx
<ExportModal
  open={exportOpen}
  onClose={() => setExportOpen(false)}
  mode={{
    kind: "single",
    transcript: {
      id: transcript.id,
      title: transcript.title,
      segments: stream.segments,
      chapters: stream.chapters,
      highlights: stream.highlights,
      summary: stream.bigSummary,
    },
  }}
/>
```

- [ ] **Step 2: Swap the library ActionBar Export**

Replace the direct-download sub-menu in `action-bar.tsx` with a button that opens `<ExportModal mode={{ kind: "bundle", ids: items.map(i => i.id) }} />`. Keep the sub-menu import only for the Move action; remove the Export sub-menu code and `downloadAll` helper.

- [ ] **Step 3: Swap the card hover Export**

In `transcript-card.tsx`, replace the hover `<a href="…export?format=txt">` quick-action with a button that sets local modal open state and mounts `<ExportModal mode={{ kind: "single", transcript: {...} }}/>`. To avoid mounting one modal per card, lift it to `LibraryView` via a callback (`onExport(id)`) and render a single `<ExportModal>` at the library level.

- [ ] **Step 4: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

- [ ] **Step 5: Manual dogfood**

Start dev. Verify each entry point:
- Detail Export button → modal opens with sidebar, options, live preview for txt/srt/vtt/json. Download works for each format; docx/pdf downloads produce valid files (open in Word / a PDF viewer to sanity-check headings + timestamps).
- Library card hover Export → opens single-mode modal → txt download works.
- Library select 2+ rows → ActionBar Export → bundle-mode modal → download produces `scribe-export.zip` that unzips to the expected files.

- [ ] **Step 6: Commit Slice 4**

```bash
git add web/package.json web/package-lock.json \
  web/lib/exporters.ts web/lib/exporters/ \
  web/app/api/transcriptions/\[id\]/export/route.ts \
  web/app/api/transcriptions/export-bundle/ \
  web/components/detail/export-modal/ \
  web/components/detail/detail-shell.tsx \
  web/components/library/action-bar.tsx \
  web/components/library/transcript-card.tsx \
  web/components/library/library-view.tsx
git commit -m "$(cat <<'EOF'
feat(export): rich modal with docx/pdf/zip + format sidebar

Replaces direct-download menus with a single ExportModal that has
a six-format sidebar, checkable options (timestamps/speakers/
chapters/summary/highlights), live preview pane, and a download
footer. DOCX via docx, PDF via @react-pdf/renderer, ZIP bundles
via archiver (POST /api/transcriptions/export-bundle, max 50
ids). Detail header, library ActionBar, and card-hover all share
the same modal.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Slice 5 — Settings + New polish

**Outcome:** Settings and New pages adopt the same visual language — sticky 64px header, glass-panel cards, pill toggles, accent-gradient primary button — without any structural or copy changes.

### Task 1: Settings page polish

**Files:**
- Modify: `web/app/(app)/settings/page.tsx` (and any client subcomponents it renders)

- [ ] **Step 1: Read the current file**

Before editing, read `web/app/(app)/settings/page.tsx` and any children. If the existing file currently has an inline sticky header, extend it to match the Library/Detail header pattern (`h-16 border-b border-[var(--overlay-1)] bg-background/60 backdrop-blur-xl`). If no header exists, add one with just an `<h1>Settings</h1>`.

- [ ] **Step 2: Wrap each logical section in a glass-panel card**

Every visible section (e.g. "Insights", "ASR config", "Account" — whichever sections exist) gets wrapped in:

```tsx
<section className="glass-panel rounded-2xl border border-[var(--overlay-1)] p-5">
  <h2 className="text-[13px] font-bold uppercase tracking-[0.15em] text-muted/80">
    {label}
  </h2>
  <div className="mt-4 flex flex-col gap-3">{children}</div>
</section>
```

The `glass-panel` class is already defined globally (seen in `ui/modal.tsx`). Do not rename existing fields, do not rewrite copy.

- [ ] **Step 3: Swap toggles + selects to pill style**

Any existing toggle or select that looks like a native control should adopt the same pill style as the Library view switcher (`bg-[var(--overlay-1)] border border-[var(--overlay-2)] rounded-lg px-3 py-1.5 text-[12px]`). Keep the underlying semantics — a `<select>` stays a `<select>`.

- [ ] **Step 4: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

- [ ] **Step 5: Manual dogfood**

Open `/settings`. Confirm the header, cards, and form controls match the Library/Detail visual language. No behaviour has changed.

---

### Task 2: New page polish + Slice 5 commit

**Files:**
- Modify: `web/components/new-form.tsx`
- Modify: `web/app/(app)/new/page.tsx` (only if it owns the page chrome)

- [ ] **Step 1: Sticky header**

Add or adjust the header on `/new` to match the same pattern as Library/Settings (`h-16 border-b border-[var(--overlay-1)] bg-background/60 backdrop-blur-xl`, showing `<h1>New transcription</h1>`).

- [ ] **Step 2: Form chrome**

Wrap the entire form in a `glass-panel` card with `rounded-2xl border border-[var(--overlay-1)] p-6`. The two segmented Upload / YouTube modes should use the same pill toggle pattern as the Detail tab rail (`tab-underline.is-active` underline or the view-switcher pill — pick whichever renders closer to today's implementation to minimise diff).

- [ ] **Step 3: Upload dropzone accent**

The dashed-border dropzone should have `border-[var(--overlay-2)] bg-[var(--overlay-1)]` in its idle state and `border-accent bg-accent/5` on drag-over / active. Keep the existing upload semantics.

- [ ] **Step 4: ASR model + language + diarize/translate**

Match them to the Library pill-toggle pattern used in Slice 1 `library-header.tsx` (view switcher). Keep all field values, validations, labels, and form actions unchanged.

- [ ] **Step 5: Submit button**

Use the accent-gradient pill style already used by the Sidebar's "New transcription" button and the Library "New" button — ideally extract it into a small `<AccentPillButton>` component if the inline styles appear in three or more places. If they only appear twice, leave it inline.

- [ ] **Step 6: Type-check**

Run: `cd web && npx tsc --noEmit`
Expected: exits 0.

- [ ] **Step 7: Manual dogfood**

Open `/new`. Upload a short mp3 and confirm the full flow still works (redirect to `/t/[id]`, stream kicks off, transcript finishes).

- [ ] **Step 8: Commit Slice 5**

```bash
git add web/app/\(app\)/settings/ web/app/\(app\)/new/ web/components/new-form.tsx
git commit -m "$(cat <<'EOF'
feat(polish): match Settings + New to redesigned visual language

Class-only updates: sticky 64px headers, glass-panel cards,
pill toggles for selects and segmented controls, accent-gradient
primary buttons. No field, copy, or IA changes.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

## Cross-slice QA before opening the PR

After all five commits land:

1. `cd web && npx tsc --noEmit` — clean.
2. `python -m pytest -q` — all pytest suites pass (existing three + new `test_big_summary.py`).
3. `cd web && npm run build` — Next.js production build succeeds.
4. Full dogfood: upload mp3 → watch library card progress bar → open detail → click through every tab → regenerate each insight → toggle an action → export to each of the six formats → select 2 rows in library → bundle export.
5. Open one PR titled `feat: scribe redesign — 5 vertical slices` with a brief description pointing at the 5 commits and the spec.

---

## Spec coverage self-check

| Spec requirement | Task | Status |
|---|---|---|
| 1 — Big Summary extension | Slice 3 Task 1–8 | covered |
| 2 — All six export formats | Slice 4 Task 1–6 | covered |
| 3 — Detail tabs + sticky PlayerBar | Slice 2 Task 1–10 | covered |
| 4 — Library Cards + Table only | Slice 1 Task 5 (List view not built) | covered |
| 5 — Share hidden | `detail-overflow.tsx` already has no Share; library `ActionBar` code in the old file has no Share; carry that forward | covered |
| 6 — Wipe migration | Slice 3 Task 4 | covered |
| 7 — Settings + New polish | Slice 5 Task 1–2 | covered |
| Error handling matrix | Slice 2 Task 1 preserves abort/error paths; Slice 3 Task 2 covers fallback; Slice 4 Task 6 surfaces modal error | covered |
| Testing backend pytest | `test_big_summary.py` in Slice 3 Task 2 | covered |
| Testing frontend (`tsc` + manual `/qa`) | Every slice ends in type-check + dogfood | covered |
| Rollout (5 commits, one PR) | Every slice ends in its own commit | covered |

Open follow-ups from the spec (not in this plan):
- Vitest + RTL setup
- Speaker rename UX
- Global cmd-K palette
- Email/share-link flow
- Server-side sort/pagination
