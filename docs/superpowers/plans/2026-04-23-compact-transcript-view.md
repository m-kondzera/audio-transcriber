# Compact Transcript View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Compact (prose-reader) layout for the transcript tab as the default, while preserving today's row-per-segment layout as a Rows option behind a toggle. All existing behaviors (autoscroll, search, click-to-seek, copy, translation modes) continue to work unchanged.

**Architecture:** Refactor the inline segment-rendering block out of `tab.tsx` into a `RowsView` component (no behavior change), then add a new `CompactView` that groups segments into speaker paragraphs with inline `SegmentSpan` children (chip + text). A `LayoutToggle` in the transcript toolbar flips between the two, persisted in `localStorage`. Side-by-side view always renders Rows. Autoscroll's smooth-scroll is gated on `prefers-reduced-motion` via a small shared hook.

**Tech Stack:** Next.js 16 App Router / React 19 / Tailwind v4 / TypeScript — client-only. No frontend test harness in this project; each task is verified with `npm run lint` + `npx tsc --noEmit` + targeted manual browser checks listed per task.

**Prerequisite context (read before Task 1):** `docs/superpowers/specs/2026-04-23-compact-transcript-view-design.md`.

---

## Task 1: Extract `renderWithMatches` into `segment-helpers.tsx`

Pure refactor — no behavior change. Lifts a helper out of `segment.tsx` so both the new `SegmentSpan` (compact view) and the existing `TranscriptSegment` (rows view) can share it.

**Files:**
- Create: `web/components/detail/transcript/segment-helpers.tsx`
- Modify: `web/components/detail/transcript/segment.tsx`

- [ ] **Step 1: Create the helpers module**

Create `web/components/detail/transcript/segment-helpers.tsx`:

```tsx
import type { ReactNode } from "react";

export function renderWithMatches(
  text: string,
  matches: Array<{ start: number; length: number; isActiveMatch: boolean }>,
): ReactNode {
  if (matches.length === 0) return text;
  const sorted = [...matches].sort((a, b) => a.start - b.start);
  const out: Array<string | ReactNode> = [];
  let cursor = 0;
  sorted.forEach((m, i) => {
    if (m.start > cursor) out.push(text.slice(cursor, m.start));
    const slice = text.slice(m.start, m.start + m.length);
    out.push(
      <mark
        key={i}
        style={{
          background: "rgba(0,226,142,0.25)",
          color: "inherit",
          borderRadius: "2px",
          padding: "0 1px",
          outline: m.isActiveMatch ? "1.5px solid var(--accent)" : "none",
          outlineOffset: "0px",
        }}
      >
        {slice}
      </mark>
    );
    cursor = m.start + m.length;
  });
  if (cursor < text.length) out.push(text.slice(cursor));
  return <>{out}</>;
}
```

- [ ] **Step 2: Remove the local copy from `segment.tsx` and import it**

In `web/components/detail/transcript/segment.tsx`, delete the inline `renderWithMatches` function (currently lines 9–39) and add an import near the top, next to the existing imports:

```tsx
import { renderWithMatches } from "./segment-helpers";
```

- [ ] **Step 3: Verify lint and types**

Run: `cd web && npm run lint && npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add web/components/detail/transcript/segment-helpers.tsx web/components/detail/transcript/segment.tsx
git commit -m "refactor(transcript): lift renderWithMatches into segment-helpers"
```

---

## Task 2: Add `usePrefersReducedMotion` hook and apply to existing `scrollTo` calls

Independent a11y fix. Introduces a tiny hook and updates the two existing `scrollTo` calls in `tab.tsx` so smooth-scrolling respects `prefers-reduced-motion`. Ships before any compact-view work.

**Files:**
- Create: `web/components/detail/transcript/use-prefers-reduced-motion.ts`
- Modify: `web/components/detail/transcript/tab.tsx`

- [ ] **Step 1: Create the hook**

Create `web/components/detail/transcript/use-prefers-reduced-motion.ts`:

```ts
"use client";

import { useEffect, useState } from "react";

export function usePrefersReducedMotion(): boolean {
  const [prefers, setPrefers] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefers(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefers(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return prefers;
}
```

- [ ] **Step 2: Use the hook in `tab.tsx`**

In `web/components/detail/transcript/tab.tsx`, add this import near the other local imports:

```tsx
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";
```

Inside the `TranscriptTab` component body, near the other `useState`/`useRef` declarations (right after the `autoscroll` state on line 35), add:

```tsx
const prefersReducedMotion = usePrefersReducedMotion();
```

- [ ] **Step 3: Apply to the search-match `scrollTo` call**

In `scrollMatchIntoView` (currently lines 91–100 in `tab.tsx`), change:

```tsx
    container.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
```

to:

```tsx
    container.scrollTo({
      top: Math.max(0, target),
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
```

- [ ] **Step 4: Apply to the autoscroll-on-active effect**

In the effect that scrolls when `activeIndex` changes (currently lines 146–154), change:

```tsx
    container.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
```

to:

```tsx
    container.scrollTo({
      top: Math.max(0, target),
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
```

Also extend that effect's dependency array (currently `[activeIndex, autoscroll, userScrollPaused, scrollContainerRef]`) to include `prefersReducedMotion`:

```tsx
  }, [activeIndex, autoscroll, userScrollPaused, scrollContainerRef, prefersReducedMotion]);
```

Do the same for `scrollMatchIntoView` (it's a plain function, not an effect — so `prefersReducedMotion` is captured from closure naturally; no dependency array to update).

- [ ] **Step 5: Verify lint and types**

Run: `cd web && npm run lint && npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Manual smoke check**

Open any transcript in the browser (`npm run dev` from `web/`), turn Autoscroll on, let audio play — confirm scroll still animates smoothly when reduced-motion is **not** set. Then enable "Reduce motion" in your OS (macOS: System Settings → Accessibility → Display → Reduce motion; Windows: Settings → Accessibility → Visual effects → Animation effects off) — reload the page and confirm the autoscroll jumps instantly instead of animating.

- [ ] **Step 7: Commit**

```bash
git add web/components/detail/transcript/use-prefers-reduced-motion.ts web/components/detail/transcript/tab.tsx
git commit -m "feat(transcript): respect prefers-reduced-motion for autoscroll"
```

---

## Task 3: Extract `RowsView` (pure refactor)

Move the existing segments-map block out of `tab.tsx` into a dedicated `RowsView` component. No behavior change; this sets up the layout-branching point for Task 6.

**Files:**
- Create: `web/components/detail/transcript/rows-view.tsx`
- Modify: `web/components/detail/transcript/tab.tsx`

- [ ] **Step 1: Create `rows-view.tsx`**

Create `web/components/detail/transcript/rows-view.tsx`:

```tsx
"use client";

import type { Segment } from "@/lib/segments";
import type { TranslatedSegment } from "@/lib/translation";
import { TranscriptSegment } from "./segment";

type View = "original" | "translated" | "sidebyside";

export function RowsView({
  segments,
  translatedByIndex,
  view,
  onSeek,
  activeIndex,
  matchesBySegment,
  activeMatchIndex,
  allMatches,
  registerSegmentRef,
}: {
  segments: Segment[];
  translatedByIndex: Map<number, TranslatedSegment>;
  view: View;
  onSeek: (sec: number) => void;
  activeIndex: number;
  matchesBySegment: Map<number, Array<{ start: number; length: number }>>;
  activeMatchIndex: number;
  allMatches: Array<{ segmentIndex: number; start: number; length: number }>;
  registerSegmentRef: (index: number, el: HTMLElement | null) => void;
}) {
  return (
    <div className="space-y-1">
      {segments.map((s, originalIndex) => {
        const t = translatedByIndex.get(originalIndex);
        const segMatches = matchesBySegment.get(originalIndex) ?? [];
        return (
          <div
            key={`${originalIndex}-${s.start}`}
            ref={(el) => { registerSegmentRef(originalIndex, el); }}
          >
            <TranscriptSegment
              index={originalIndex}
              original={s.text}
              translated={t?.text ?? null}
              translatedFailed={!!t?.failed}
              speaker={s.speaker ?? null}
              start={s.start}
              view={view}
              onSeek={onSeek}
              isActive={originalIndex === activeIndex}
              matches={segMatches.map((m) => {
                const isActive =
                  activeMatchIndex >= 0 &&
                  allMatches[activeMatchIndex]?.segmentIndex === originalIndex &&
                  allMatches[activeMatchIndex]?.start === m.start;
                return { ...m, isActiveMatch: isActive };
              })}
            />
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Widen `segmentRefs` type in `tab.tsx`**

In `web/components/detail/transcript/tab.tsx`, change:

```tsx
  const segmentRefs = useRef<Array<HTMLDivElement | null>>([]);
```

to:

```tsx
  const segmentRefs = useRef<Array<HTMLElement | null>>([]);
```

- [ ] **Step 3: Add a shared `registerSegmentRef` callback**

In `tab.tsx`, add this just above the `return` statement of `TranscriptTab` (near the other helpers):

```tsx
  const registerSegmentRef = (index: number, el: HTMLElement | null) => {
    segmentRefs.current[index] = el;
  };
```

- [ ] **Step 4: Replace the inline `segments.map` with `<RowsView>`**

In `tab.tsx`, add the import near the other local imports:

```tsx
import { RowsView } from "./rows-view";
```

Then replace the existing block (currently the `<div className="space-y-1">…</div>` at lines 209–239) with:

```tsx
      <RowsView
        segments={segments}
        translatedByIndex={translatedByIndex}
        view={view}
        onSeek={onSeek}
        activeIndex={activeIndex}
        matchesBySegment={matchesBySegment}
        activeMatchIndex={activeMatchIndex}
        allMatches={allMatches}
        registerSegmentRef={registerSegmentRef}
      />
```

- [ ] **Step 5: Verify lint and types**

Run: `cd web && npm run lint && npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 6: Manual smoke check**

Open a transcript. Confirm the transcript tab looks identical to before (rows, timestamps, hover copy, active highlight, autoscroll, search). This task is a refactor — any visual regression means the extraction is wrong.

- [ ] **Step 7: Commit**

```bash
git add web/components/detail/transcript/rows-view.tsx web/components/detail/transcript/tab.tsx
git commit -m "refactor(transcript): extract RowsView from tab.tsx"
```

---

## Task 4: Create `LayoutToggle` component

Stand-alone component that will be wired into `tab.tsx` in Task 5. Visually mirrors the library view toggle in `web/components/library/library-toolbar.tsx:72-78`.

**Files:**
- Create: `web/components/detail/transcript/layout-toggle.tsx`

- [ ] **Step 1: Write the component**

Create `web/components/detail/transcript/layout-toggle.tsx`:

```tsx
"use client";

import type { ReactNode } from "react";
import { AlignJustify, Rows3 } from "lucide-react";

export type Layout = "compact" | "rows";

export function LayoutToggle({
  layout,
  onChange,
  forcedRows = false,
}: {
  layout: Layout;
  onChange: (next: Layout) => void;
  forcedRows?: boolean;
}) {
  const effective: Layout = forcedRows ? "rows" : layout;
  return (
    <div
      className="flex p-0.5 rounded-lg"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
      title={forcedRows ? "Side-by-side always uses rows" : undefined}
    >
      <Seg
        active={effective === "compact"}
        onClick={() => onChange("compact")}
        icon={<AlignJustify size={13} />}
        label="Compact"
      />
      <Seg
        active={effective === "rows"}
        onClick={() => onChange("rows")}
        icon={<Rows3 size={13} />}
        label="Rows"
      />
    </div>
  );
}

function Seg({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 h-7 px-2 rounded-md text-[11.5px] font-medium transition-all ${active ? "" : "hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"}`}
      style={
        active
          ? { background: "var(--surface-2)", color: "var(--fg)" }
          : { color: "var(--muted)" }
      }
    >
      {icon}
      {label}
    </button>
  );
}
```

- [ ] **Step 2: Verify lint and types**

Run: `cd web && npm run lint && npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add web/components/detail/transcript/layout-toggle.tsx
git commit -m "feat(transcript): add LayoutToggle component"
```

---

## Task 5: Wire layout state and toggle into `tab.tsx`

Introduce the `layout` state, its `localStorage` persistence, and render `LayoutToggle` in the toolbar. The compact branch is not built yet — effective rendering stays on `RowsView` until Task 6. The toggle still writes/reads the preference so when Task 6 lands, user preferences work.

**Files:**
- Modify: `web/components/detail/transcript/tab.tsx`

- [ ] **Step 1: Import the toggle and its Layout type**

In `web/components/detail/transcript/tab.tsx`, add these imports near the other local imports:

```tsx
import { LayoutToggle, type Layout } from "./layout-toggle";
```

- [ ] **Step 2: Add layout state + persistence**

Inside `TranscriptTab`, right after the `autoscroll` / `setAutoscroll` block (ending at line 49 today), add:

```tsx
  const [layout, setLayout] = useState<Layout>("compact");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("scribe.detail.transcriptLayout");
      if (raw === "compact" || raw === "rows") setLayout(raw);
    } catch {}
  }, []);

  const handleLayoutChange = (next: Layout) => {
    setLayout(next);
    try {
      window.localStorage.setItem("scribe.detail.transcriptLayout", next);
    } catch {}
  };
```

- [ ] **Step 3: Render the toggle in the toolbar**

In `tab.tsx`, update the toolbar row. Currently:

```tsx
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <Tabs items={items} active={view} onChange={ensureIfNeeded} variant="segment-sub" />
        <div className="flex-1" />
        <AutoscrollToggle enabled={autoscroll} onChange={handleAutoscrollChange} />
        <SearchBar … />
      </div>
```

Change it to:

```tsx
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <Tabs items={items} active={view} onChange={ensureIfNeeded} variant="segment-sub" />
        <div className="flex-1" />
        <LayoutToggle
          layout={layout}
          onChange={handleLayoutChange}
          forcedRows={view === "sidebyside"}
        />
        <AutoscrollToggle enabled={autoscroll} onChange={handleAutoscrollChange} />
        <SearchBar
          query={query}
          onQueryChange={setQuery}
          matchCount={allMatches.length}
          activeMatchIndex={activeMatchIndex}
          onPrev={prevMatch}
          onNext={nextMatch}
        />
      </div>
```

(The `SearchBar` props are unchanged — just keep them; shown here to preserve the existing structure in the replacement.)

- [ ] **Step 4: Verify lint and types**

Run: `cd web && npm run lint && npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 5: Manual smoke check**

Open a transcript. Confirm a new Compact/Rows segmented control appears between the view tabs and Autoscroll. Click Compact and then Rows — the view still renders rows in both (Compact not wired yet), but clicking does not throw. Reload the page: the last choice persists (check `localStorage` key `scribe.detail.transcriptLayout` in devtools). Switch the view tab to Side-by-side: the toggle's "Rows" segment should show active regardless of the saved preference, and the tooltip should read "Side-by-side always uses rows".

- [ ] **Step 6: Commit**

```bash
git add web/components/detail/transcript/tab.tsx
git commit -m "feat(transcript): wire layout state and LayoutToggle (no-op rendering)"
```

---

## Task 6: Create `CompactView` + `SegmentSpan`; branch the layout

Adds the compact view with speaker-paragraph grouping, inline chip buttons, and text rendering (incl. search `<mark>`s). Active/hover styling is intentionally deferred to Task 7 so this commit stays focused. Click-to-seek and chip click work. Copy button is **not** added yet (Task 8).

**Files:**
- Create: `web/components/detail/transcript/segment-span.tsx`
- Create: `web/components/detail/transcript/compact-view.tsx`
- Modify: `web/components/detail/transcript/tab.tsx`

- [ ] **Step 1: Create `segment-span.tsx`**

Create `web/components/detail/transcript/segment-span.tsx`:

```tsx
"use client";

import { Play } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { formatDuration } from "@/lib/format";
import { renderWithMatches } from "./segment-helpers";

export function SegmentSpan({
  index,
  start,
  text,
  matches,
  translatedFailed,
  isActive,
  onSeek,
  registerRef,
}: {
  index: number;
  start: number;
  text: string;
  matches: Array<{ start: number; length: number; isActiveMatch: boolean }>;
  translatedFailed: boolean;
  isActive: boolean;
  onSeek: (sec: number) => void;
  registerRef: (index: number, el: HTMLElement | null) => void;
}) {
  const handleSpanClick = () => {
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) return;
    onSeek(start);
  };
  const handleChipClick = (e: MouseEvent) => {
    e.stopPropagation();
    onSeek(start);
  };

  return (
    <span
      ref={(el) => { registerRef(index, el); }}
      onClick={handleSpanClick}
      data-segment-index={index}
      className="seg-span group/seg cursor-pointer rounded-md transition-colors"
      style={{
        padding: "1px 4px",
        WebkitBoxDecorationBreak: "clone",
        boxDecorationBreak: "clone",
      } as React.CSSProperties}
    >
      <span className="relative inline-block align-baseline mr-1">
        <button
          type="button"
          onClick={handleChipClick}
          aria-label={`Jump to ${formatDuration(start)}`}
          className="font-mono text-[10.5px] tabular-nums h-5 px-1.5 inline-flex items-center gap-1 rounded transition-colors"
          style={{
            background: "var(--surface-2)",
            color: isActive ? "var(--accent)" : "var(--muted)",
          }}
        >
          <Play
            size={8}
            className="opacity-0 group-hover/seg:opacity-100 transition-opacity"
            style={isActive ? { opacity: 1 } : undefined}
          />
          {formatDuration(start)}
        </button>
      </span>
      {"​"}
      <span
        style={{
          color: translatedFailed ? "var(--muted)" : "inherit",
          fontStyle: translatedFailed ? "italic" : "normal",
        }}
      >
        {renderWithMatches(text, matches) as ReactNode}
      </span>
      {" "}
    </span>
  );
}
```

- [ ] **Step 2: Create `compact-view.tsx`**

Create `web/components/detail/transcript/compact-view.tsx`:

```tsx
"use client";

import { useMemo } from "react";
import type { Segment } from "@/lib/segments";
import type { TranslatedSegment } from "@/lib/translation";
import { SegmentSpan } from "./segment-span";

type View = "original" | "translated" | "sidebyside";

type SpeakerRun = {
  speaker: string | null;
  items: Array<{ segment: Segment; index: number }>;
};

function groupBySpeaker(segments: Segment[]): SpeakerRun[] {
  const groups: SpeakerRun[] = [];
  segments.forEach((segment, index) => {
    const speaker = segment.speaker ?? null;
    const last = groups[groups.length - 1];
    if (last && last.speaker === speaker) {
      last.items.push({ segment, index });
    } else {
      groups.push({ speaker, items: [{ segment, index }] });
    }
  });
  return groups;
}

export function CompactView({
  segments,
  translatedByIndex,
  view,
  onSeek,
  activeIndex,
  matchesBySegment,
  activeMatchIndex,
  allMatches,
  registerSegmentRef,
}: {
  segments: Segment[];
  translatedByIndex: Map<number, TranslatedSegment>;
  view: View;
  onSeek: (sec: number) => void;
  activeIndex: number;
  matchesBySegment: Map<number, Array<{ start: number; length: number }>>;
  activeMatchIndex: number;
  allMatches: Array<{ segmentIndex: number; start: number; length: number }>;
  registerSegmentRef: (index: number, el: HTMLElement | null) => void;
}) {
  const groups = useMemo(() => groupBySpeaker(segments), [segments]);

  return (
    <article
      className="max-w-[72ch] text-[15px] leading-[1.7]"
      style={{ color: "var(--fg)" }}
    >
      {groups.map((group, gi) => (
        <p key={gi} className="mb-5">
          {group.speaker ? (
            <span
              className="block mb-1 text-[10.5px] font-mono font-semibold uppercase tracking-wide"
              style={{ color: "var(--muted)" }}
            >
              {group.speaker}
            </span>
          ) : null}
          {group.items.map(({ segment, index }) => {
            const t = translatedByIndex.get(index);
            const segMatches = matchesBySegment.get(index) ?? [];
            const matches = segMatches.map((m) => {
              const isActiveMatch =
                activeMatchIndex >= 0 &&
                allMatches[activeMatchIndex]?.segmentIndex === index &&
                allMatches[activeMatchIndex]?.start === m.start;
              return { ...m, isActiveMatch };
            });
            const text =
              view === "translated" ? (t?.text ?? segment.text) : segment.text;
            const translatedFailed = view === "translated" && !!t?.failed;
            return (
              <SegmentSpan
                key={`${index}-${segment.start}`}
                index={index}
                start={segment.start}
                text={text}
                matches={matches}
                translatedFailed={translatedFailed}
                isActive={index === activeIndex}
                onSeek={onSeek}
                registerRef={registerSegmentRef}
              />
            );
          })}
        </p>
      ))}
    </article>
  );
}
```

- [ ] **Step 3: Branch layout in `tab.tsx`**

In `web/components/detail/transcript/tab.tsx`, add the import:

```tsx
import { CompactView } from "./compact-view";
```

Compute the effective layout just above the `return` statement (next to `registerSegmentRef`):

```tsx
  const effectiveLayout: Layout = view === "sidebyside" ? "rows" : layout;
```

Replace the single `<RowsView …/>` render block (added in Task 3 step 4) with a branch:

```tsx
      {effectiveLayout === "rows" ? (
        <RowsView
          segments={segments}
          translatedByIndex={translatedByIndex}
          view={view}
          onSeek={onSeek}
          activeIndex={activeIndex}
          matchesBySegment={matchesBySegment}
          activeMatchIndex={activeMatchIndex}
          allMatches={allMatches}
          registerSegmentRef={registerSegmentRef}
        />
      ) : (
        <CompactView
          segments={segments}
          translatedByIndex={translatedByIndex}
          view={view}
          onSeek={onSeek}
          activeIndex={activeIndex}
          matchesBySegment={matchesBySegment}
          activeMatchIndex={activeMatchIndex}
          allMatches={allMatches}
          registerSegmentRef={registerSegmentRef}
        />
      )}
```

- [ ] **Step 4: Verify lint and types**

Run: `cd web && npm run lint && npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 5: Manual smoke check**

Open a transcript (with empty `localStorage` for `scribe.detail.transcriptLayout`, or explicitly set it to `compact` via devtools, then reload).

Confirm:
- Compact view renders segments inline within paragraphs, one paragraph per speaker run (or one paragraph if no speakers).
- Each segment has its chip to the left of its text, and the next segment's chip appears immediately after the previous segment's text (flowing inline).
- Clicking a chip seeks. Clicking the text (with no text selected) seeks to that segment's start.
- Translation mode still shows translated text per segment; failed translations render muted/italic inline.
- Switching to Side-by-side forces Rows regardless of the toggle.
- Switching back to Original restores Compact.
- Search still highlights `<mark>`s inline; Next/Prev scrolls to matches.
- Autoscroll still works against the compact layout (scroll-to-segment moves to the paragraph containing the active segment).

Active highlight and hover tint are not expected yet — they come in Task 7.

- [ ] **Step 6: Commit**

```bash
git add web/components/detail/transcript/segment-span.tsx web/components/detail/transcript/compact-view.tsx web/components/detail/transcript/tab.tsx
git commit -m "feat(transcript): add CompactView prose layout"
```

---

## Task 7: Add active-segment inline tint + pulsing dot; add hover inline tint

Applies the reader-style active and hover backgrounds to `SegmentSpan` using `box-decoration-break: clone` so multi-line wrapped backgrounds get rounded corners on each line. The active chip shows an accent-colored pulsing dot so active state is not conveyed by color alone.

**Files:**
- Modify: `web/components/detail/transcript/segment-span.tsx`

- [ ] **Step 1: Add the active class logic and hover variants**

In `web/components/detail/transcript/segment-span.tsx`, replace the outer `<span>` opening tag (the one with `className="seg-span group/seg cursor-pointer rounded-md transition-colors"` from Task 6) with:

```tsx
    <span
      ref={(el) => { registerRef(index, el); }}
      onClick={handleSpanClick}
      data-segment-index={index}
      className={[
        "seg-span group/seg cursor-pointer rounded-md transition-colors",
        isActive
          ? "bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_16%,transparent)]"
          : "hover:bg-[color-mix(in_srgb,var(--surface-2)_60%,transparent)]",
      ].join(" ")}
      style={{
        padding: "1px 4px",
        WebkitBoxDecorationBreak: "clone",
        boxDecorationBreak: "clone",
      } as React.CSSProperties}
    >
```

- [ ] **Step 2: Add the active pulsing dot inside the chip**

In the same file, inside the `<button>` chip (right after the `{formatDuration(start)}` expression, before the closing `</button>`), append:

```tsx
          {isActive ? (
            <span
              aria-hidden
              className="ml-0.5 inline-block h-1.5 w-1.5 rounded-full motion-safe:animate-pulse"
              style={{ background: "var(--accent)" }}
            />
          ) : null}
```

- [ ] **Step 3: Verify lint and types**

Run: `cd web && npm run lint && npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Manual smoke check**

Open a transcript, keep Compact layout, play audio.

Confirm:
- The active segment's text gets a soft accent-tinted inline background; when the segment wraps across lines, the background is rounded on each line (no single long rounded rectangle, no square line-ends).
- The active chip has a small pulsing accent-colored dot next to the timestamp.
- Hovering any segment shows a neutral (muted) inline tint; hovering the active segment deepens the accent tint slightly rather than switching to the neutral one.
- With "Reduce motion" on (OS-level), the pulsing dot stops pulsing (it still appears, just doesn't animate).

- [ ] **Step 5: Commit**

```bash
git add web/components/detail/transcript/segment-span.tsx
git commit -m "feat(transcript): active and hover inline tints in compact view"
```

---

## Task 8: Add hover-reveal Copy button (no layout shift)

Adds the per-segment copy action, anchored to the chip via absolute positioning so revealing it does not push adjacent text or chips.

**Files:**
- Modify: `web/components/detail/transcript/segment-span.tsx`

- [ ] **Step 1: Import Copy**

In `web/components/detail/transcript/segment-span.tsx`, update the `lucide-react` import to include `Copy`:

```tsx
import { Copy, Play } from "lucide-react";
```

(The `group/seg` class was already placed on the outer span in Task 6 Step 1, so the hover chain is in place.)

- [ ] **Step 2: Add the copy handler**

Add this to the component body near `handleChipClick`:

```tsx
  const handleCopyClick = async (e: MouseEvent) => {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(text); } catch {}
  };
```

- [ ] **Step 3: Render the absolute-positioned Copy button**

In the same file, inside the chip wrapper (`<span className="relative inline-block align-baseline mr-1">`), append a new button after the chip `<button>` and before the wrapper's closing `</span>`:

```tsx
        <button
          type="button"
          onClick={handleCopyClick}
          aria-label="Copy segment text"
          title="Copy"
          className="absolute left-full top-1/2 -translate-y-1/2 ml-1 h-5 w-5 flex items-center justify-center rounded opacity-0 pointer-events-none transition-opacity group-hover/seg:opacity-100 group-hover/seg:pointer-events-auto"
          style={{ background: "var(--surface-2)", color: "var(--muted)" }}
        >
          <Copy size={10} />
        </button>
```

- [ ] **Step 4: Verify lint and types**

Run: `cd web && npm run lint && npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 5: Manual smoke check**

Open a transcript in Compact layout.

Confirm:
- Hovering a segment reveals a small Copy button sitting immediately to the right of that segment's chip.
- The Copy button does **not** push the next segment's chip or text to the right when it appears or disappears (no horizontal jitter — watch the segment that starts right after the hovered one).
- Clicking the Copy button copies that segment's text (and does **not** seek — verify the audio position doesn't jump).
- Clicking the chip still seeks.
- Clicking text still seeks. Text selection still suppresses seek.

- [ ] **Step 6: Commit**

```bash
git add web/components/detail/transcript/segment-span.tsx
git commit -m "feat(transcript): per-segment copy button with no layout shift"
```

---

## Task 9: Full manual QA pass

Work through the spec's full QA checklist end-to-end on a real transcript. This is the ship gate.

**Files:**
- None modified. If issues are found, fix them in a follow-up commit scoped to the specific bug.

- [ ] **Step 1: Run the spec's QA checklist**

From `docs/superpowers/specs/2026-04-23-compact-transcript-view-design.md` (Testing section), walk through each item and mark pass/fail:

1. Fresh load with empty `localStorage` → Compact view shown.
2. Switch to Rows, reload → Rows persists.
3. Multi-speaker transcript → paragraph break at every speaker change.
4. Active segment gets inline tint and chip dot; smoothly moves as audio plays.
5. Autoscroll on + long scroll → resume-autoscroll pill works.
6. Autoscroll with `prefers-reduced-motion: reduce` enabled → jump scrolls, no smooth animation, no pulse on chip.
7. Search → matches highlight inline; Next/Prev scrolls to each match correctly.
8. Hover a segment → chip reveals Copy icon. No horizontal shift of adjacent chips / text.
9. Click text → seeks to that segment. Selecting text and clicking a different chip → seeks to chip's segment without dropping selection intent.
10. `view === "sidebyside"` → always renders Rows regardless of toggle state; toggle remains interactive and its state is remembered for Original/Translation.
11. `view === "translated"` → compact still works; translated text replaces original text; failed translations render with muted italic styling inline.
12. Long paragraph wrapping across many lines → active and hover backgrounds get rounded corners on each wrapped line (box-decoration-break).
13. Keyboard: Tab cycles chips in reading order; visible focus ring on each.

For items 10 and 11, use a transcript that has a generated translation. If one isn't available, seed one via the Translation tab in the UI before testing.

- [ ] **Step 2: Run production build to catch any issues outside `tsc --noEmit`**

Run: `cd web && npm run build`
Expected: build succeeds with no new errors or warnings introduced by these changes.

- [ ] **Step 3: Final commit (if any fixes were applied during Step 1)**

If no fixes were needed, skip. Otherwise:

```bash
git add <fixed files>
git commit -m "fix(transcript): <specific issue found during QA>"
```
