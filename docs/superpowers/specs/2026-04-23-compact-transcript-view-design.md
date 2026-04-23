# Compact Transcript View

**Date:** 2026-04-23
**Branch context:** `feat/background-transcription` (feature is independent; can ship on its own branch)

## Problem

The transcript tab renders every segment as its own full-width row (`TranscriptSegment` in `web/components/detail/transcript/segment.tsx`). On wide screens with many short segments this wastes vertical space: 100 short sentences consume 100 rows instead of reading as a handful of paragraphs. Users scroll a lot and lose the sense of a continuous utterance.

## Goal

Add a **Compact** (prose-reader) layout for the transcript tab and make it the default. Keep the current row-per-segment layout available as a **Rows** alternative. Add a toggle next to the existing autoscroll control.

Success looks like: on a wide screen, a transcript reads like a well-typeset conversation — paragraphs per speaker, inline timestamp chips between segments — while all existing behaviors (autoscroll, search, click-to-seek, copy, translation modes) continue to work.

## Non-goals

- Paragraph-level "Copy paragraph" or global "Copy all" actions
- Repurposing the right-hand margin (bookmarks/heatmap) — reserved whitespace only
- Changing Side-by-side layout — it always uses Rows
- Per-transcript preference persistence (schema/API unchanged)

## User-facing design

### Layout toggle

A 2-way segmented control in the transcript toolbar, sitting between the view tabs and the autoscroll toggle:

```
[Original / Translation / Side-by-side]   …flex-1…   [Compact | Rows]  [Autoscroll]  [Search]
```

- Icons: `AlignJustify` (Compact), `Rows3` (Rows) from `lucide-react`.
- Styling mirrors the library view toggle (`p-0.5 rounded-lg` container, same active-state surface).
- Tooltip on the toggle when `view === "sidebyside"`: "Side-by-side always uses rows".

### Compact view

- **Column**: `max-w-[72ch]`, left-aligned inside the existing `px-6 py-8` scroll section. The right gutter is intentional reading whitespace.
- **Paragraphs**: one `<p>` per contiguous run of same-speaker segments. A `null`/missing speaker is its own grouping identity; contiguous null-speaker segments form one paragraph.
- **Speaker tag**: rendered as a block element above the paragraph, mirroring today's styling — `block mb-1 text-[10.5px] font-mono font-semibold uppercase tracking-wide text-[var(--muted)]`.
- **Body**: `text-[15px] leading-[1.7] text-[var(--fg)]`, margin-bottom `mb-5` between paragraphs.

### Segment span

Each segment inside a paragraph is a `<span>` containing:

1. An inline-block `<ChipButton>` — compact mono/tabular-nums timestamp, muted by default, accent-tinted when active.
   - Play icon (`Play` from lucide) is opacity-0 by default, opacity-1 when the parent span is hovered or the segment is active.
   - Hover on the parent span reveals an **absolutely-positioned** `<CopyButton>` to the right of the chip (inside the chip's `relative` wrapper). Absolute positioning prevents layout shift when copy appears/disappears.
2. A zero-width space between chip and text so the browser has a natural break opportunity.
3. An inline text `<span>` rendered via `renderWithMatches` (existing helper) so search `<mark>` highlighting is unchanged.

### Active segment

Applied to the outer span when `index === activeIndex`:

```css
background: color-mix(in srgb, var(--accent) 10%, transparent);
box-decoration-break: clone;
-webkit-box-decoration-break: clone;
padding: 1px 4px;
border-radius: 6px;
```

The active chip gets an accent-colored icon and a small pulsing dot (`motion-safe:animate-pulse`) so active state isn't conveyed by color alone. `box-decoration-break: clone` keeps the tinted background rounded on each wrapped line.

### Hover

Applied to the outer span via `:hover`:

```css
background: color-mix(in srgb, var(--surface-2) 60%, transparent);
/* same box-decoration-break: clone */
```

When a segment is both active and hovered, the active tint deepens slightly (accent 16% instead of 10%).

### Click-to-seek

`onClick` on the outer span calls `onSeek(segment.start)`, with the existing text-selection guard (`sel.toString().length > 0` → no-op). The chip's own `onClick` calls `onSeek` with `e.stopPropagation()`. The copy button's `onClick` copies and stops propagation.

### Reduced motion

The two `container.scrollTo({ behavior: "smooth" })` calls in `tab.tsx` (autoscroll-on-active and search-match navigation) switch to `behavior: "auto"` when `window.matchMedia("(prefers-reduced-motion: reduce)").matches`. This applies to both views and fixes an existing a11y gap.

## Side-by-side view

Side-by-side (`view === "sidebyside"`) always uses the Rows layout, regardless of the saved layout preference. The toggle stays interactive so users keep their preference for when they switch back to Original or Translation; only the effective rendering is forced to rows.

## Translation view

Compact view supports Original and Translation modes. In Translation mode, the text rendered inside each segment span is `translatedByIndex.get(index)?.text ?? original`. The failed-translation italic/muted styling from the current `TranscriptSegment` is preserved on the inline text span.

## Persistence

- `localStorage` key: `scribe.detail.transcriptLayout`
- Values: `"compact"` | `"rows"`
- Default when absent or invalid: `"compact"`
- Read once on mount inside `tab.tsx` (same pattern as the existing autoscroll read at `tab.tsx:37–42`).
- Write on every change (same pattern as `handleAutoscrollChange` at `tab.tsx:44–49`).

## Architecture

### New files

- `web/components/detail/transcript/layout-toggle.tsx` — 2-way segmented control, same visual language as the library `Seg` pattern.
- `web/components/detail/transcript/compact-view.tsx` — renders speaker-paragraphs with inline `SegmentSpan` children.
- `web/components/detail/transcript/rows-view.tsx` — moves today's segment-map out of `tab.tsx` (pure extraction, no behavior change).
- `web/components/detail/transcript/segment-helpers.ts` — `renderWithMatches` lifted out of `segment.tsx` so both views share it without importing a whole React component.

### Modified files

- `web/components/detail/transcript/tab.tsx` — owns the `layout` state + persistence, renders `LayoutToggle`, picks between `CompactView` and `RowsView`, widens `segmentRefs` element type from `HTMLDivElement` to `HTMLElement`, threads a stable `registerSegmentRef` callback into both views. Adds `prefers-reduced-motion` awareness to the two `scrollTo` calls.
- `web/components/detail/transcript/segment.tsx` — unchanged in behavior; imports `renderWithMatches` from `segment-helpers.ts` instead of defining it locally.

### Data flow

`tab.tsx` continues to own:

- View mode (`view`: Original / Translation / Side-by-side)
- Search state (`query`, `allMatches`, `matchesBySegment`, `activeMatchIndex`)
- Autoscroll (`autoscroll`, `userScrollPaused`, `suppressScrollUntilRef`, `scrollMatchIntoView`, prefers-reduced-motion handling)
- Active index (binary search over `segments`, unchanged)
- Translation hook and `translatedByIndex`
- Segment refs (type widened to `HTMLElement`)

Shared props passed to both `CompactView` and `RowsView`:

```
segments, translatedByIndex, view, sourceLang, targetLang, onSeek,
activeIndex, matchesBySegment, activeMatchIndex, allMatches,
registerSegmentRef: (index: number, el: HTMLElement | null) => void
```

`CompactView` additionally computes its speaker-grouped structure via `useMemo` over `segments` (one pass, O(n)).

### Effective layout

```ts
const effectiveLayout = view === "sidebyside" ? "rows" : layout;
```

## Accessibility

- **Focus**: each chip remains a `<button>`; visible focus ring preserved. Tab order follows reading order.
- **Keyboard**: chips are keyboard-activatable (Enter/Space triggers seek). Text spans themselves are not in the tab order — the chip is the keyboard affordance for each segment.
- **Screen readers**: each paragraph is a real `<p>`; each chip has `aria-label="Jump to MM:SS"` (same as today).
- **Color-only**: active state uses background tint + pulsing dot + chip icon color, so it's not conveyed by color alone.
- **Motion**: `prefers-reduced-motion` respected for both autoscroll and the active-chip pulse (Tailwind `motion-safe:animate-pulse`).

## Performance

- Speaker grouping is memoized against `segments`; recomputes only when segments change (transcription finishes or a new transcript loads). O(n) pass.
- `CompactView` renders one `<p>` per speaker run and one `<span>` per segment — same node budget order as today's row-per-segment layout. No virtualization added; long transcripts already scroll fine in the current rows layout at the same DOM count.
- No CLS: hover reveals absolutely-positioned elements; background tints don't change layout.

## Testing

No automated tests added (no existing test coverage for `tab.tsx` / `segment.tsx`; matching project convention).

Manual QA checklist:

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

## Risk / rollback

Pure frontend change, gated by a `localStorage` key. No schema, no API, no background work. Rollback = revert the commit. Users who saved `"compact"` and revert to pre-change code just see the old row view again (the saved key is ignored).

## Out of scope (for later, explicit)

- "Copy paragraph" action on speaker-paragraph hover
- Global "Copy all" / "Copy from cursor" toolbar button
- Right-margin annotations (bookmark markers, sentiment heatmap, chapter markers)
- Re-designing Side-by-side
- Per-transcript layout preference (DB-backed)
