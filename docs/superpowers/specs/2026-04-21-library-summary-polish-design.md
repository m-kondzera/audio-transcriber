# Library selection + summary readability + hydration fix

**Date:** 2026-04-21
**Scope:** Three independent, small UI/DX fixes bundled as one spec because they ship together.

## Problems

### 1. Selection UX (library)

The library's bulk-selection system has three issues:

- The `Select` toolbar button's active state switches from `var(--surface)` to `var(--surface-2)`. The two surface tokens are nearly indistinguishable; users can't tell that bulk mode is on.
- Every checkbox in the app is a native `<input type="checkbox">` styled only with `accent-[var(--accent)]`. This renders as the OS-default checkbox, which clashes with the app's rounded, token-based visual language.
- In the **Table** view, clicking anywhere on a row in bulk mode does nothing — only the checkbox toggles selection. The **Cards** view already toggles on row click (via the `Link`'s `onClick` preventing navigation).

### 2. Summary readability

The TL;DR body paragraph in `tldr-card.tsx:83` uses `font-serif leading-[1.5]` at 17/19 px. Two problems compound:

- `font-serif` is correct typography choice for display/titles everywhere else in the app but is inappropriate for a multi-line body paragraph — reading 34+ words in a serif display face is harder than in the body sans.
- The actual render of `font-serif` in the running app does not match the design handoff's reference rendering. Both use Instrument Serif via identical CSS class wiring, but Next.js's `next/font/google` loader is called with `style: ["normal", "italic"]` as an array in `web/app/layout.tsx:16–21`. In this form the @font-face cascade can cause the italic face to serve when no explicit style is requested, so `.font-serif` in the app renders with an italic-leaning look instead of upright. The design prototype loads the same font via a plain Google Fonts `<link>` and renders upright, which is the intended look.

### 3. `/library` hydration mismatch

`web/components/library/library-view.tsx:38–45` reads `window.localStorage` inside a `useState` initializer:

```ts
const [view, setViewState] = useState<View>(() => {
  if (viewParam === "cards" || viewParam === "table") return viewParam;
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    if (v === "cards" || v === "table") return v;
  } catch {}
  return "table";
});
```

On the server, `window` is undefined, the `try` throws, and the initializer returns `"table"`. On the client's first render, `localStorage` returns whatever the user last chose (typically `"cards"`). React hydrates, finds mismatched `className` on the section wrapper and mismatched element types on rows (`<div>` row vs `<a>` card), and blows away the whole subtree. The result is a visible full re-render of the library on every page entry and a pile of hydration-error console noise.

## Design

### B — Library selection polish

#### B1. Active `Select` button treatment

`web/components/library/library-toolbar.tsx:47–59`. When `bulkMode === true`, apply the accent-tint pattern already used by the summary translation toggle in `web/components/detail/summary/tab.tsx:77–83`:

```ts
background: bulkMode
  ? "color-mix(in srgb, var(--accent) 14%, transparent)"
  : "var(--surface)",
border: bulkMode
  ? "1px solid color-mix(in srgb, var(--accent) 30%, var(--border))"
  : "1px solid var(--border)",
color: bulkMode ? "var(--accent)" : "var(--fg)",
```

The `CheckSquare` icon inherits `color: currentColor` so it picks up the accent tint automatically; drop the explicit `style={{ color: "var(--muted)" }}` on the icon. Idle state is unchanged.

#### B2. Shared `Checkbox` component

Create `web/components/ui/checkbox.tsx`:

- Visual: 16×16 box, `rounded-[4px]`, `1px solid var(--border)` idle. Checked: `background: var(--accent)`, border same as background, `Check` icon at `var(--accent-fg)` size 12.
- Keyboard + a11y: internally render a visually-hidden (`sr-only`) `<input type="checkbox">` so native Space-to-toggle, focus, and screen-reader semantics are preserved. The visible box is a `<span>` styled via sibling selectors or a `peer` class so it reflects `:checked` and `:focus-visible`.
- Focus ring: `2px` ring in `color-mix(in srgb, var(--accent) 35%, transparent)` on `:focus-visible` of the hidden input.
- Props: `{ checked: boolean, onChange: (next: boolean) => void, 'aria-label': string, disabled?: boolean, className?: string }`.
- No label rendered by the component itself — callers wrap as needed.

Replace the native checkbox in all four call sites, keeping existing behavior (event handlers, `stopPropagation`):

- `web/components/library/transcript-card.tsx:84–93`
- `web/components/library/table-view.tsx:58–66`
- `web/components/detail/export/export-popover.tsx`
- `web/components/detail/export-modal/export-options.tsx`

Deliberately not altered: any `role="checkbox"` custom toggles elsewhere (none exist today — confirmed via grep).

#### B3. Row-click selection in Table view

`web/components/library/table-view.tsx`. When `bulkMode === true`:

- The row `<div>` gets `onClick={() => onToggle(r.id)}` and `cursor-pointer`.
- The title becomes a plain `<span>` instead of a `<Link>` (so the row click is the only click target for the title area).
- The checkbox and the chevron-at-end `<Link>` both call `e.stopPropagation()` in their `onClick` so they don't double-fire the row handler or navigate unintentionally.
- Text-selection guard, same as `TranscriptSegment`: if `window.getSelection()?.toString()` is non-empty, the row click is ignored.

When `bulkMode === false`, the row stays non-clickable and the title stays a `<Link>` — same as today.

### C — Summary font readability

#### C1. Correct Instrument Serif loading

`web/app/layout.tsx:16–21`. Replace the single-call array-style loading with two separate calls:

```ts
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: "normal",
});

const instrumentSerifItalic = Instrument_Serif({
  variable: "--font-instrument-serif-italic",
  subsets: ["latin"],
  weight: "400",
  style: "italic",
});
```

Add `instrumentSerifItalic.variable` to the `<html className>` alongside the existing three variables.

`web/app/globals.css:84–86`: keep `.font-serif` pointing at the upright variable. Add a new utility:

```css
.font-serif-italic {
  font-family: var(--font-instrument-serif-italic), Georgia, serif;
  font-style: italic;
}
```

Migrate the two existing `font-serif italic` call sites to `font-serif-italic`:

- `web/components/detail/summary/quotes.tsx:39`
- `web/components/detail/summary/side-rail.tsx:74`

(These are the only two `font-serif italic` usages in the app; confirmed via grep.)

After this change, `font-serif` with no extra modifier renders upright Instrument Serif as intended — titles like the player bar's `YouTube transcript` render as in the design handoff's reference.

#### C2. Drop serif from TL;DR body

`web/components/detail/summary/tldr-card.tsx:83`: remove `font-serif` from the body paragraph's className. Keep `leading-[1.5] whitespace-pre-wrap`, keep the inline `fontSize: mode === "full" ? 17 : 19`, keep `color: var(--fg)`. Body now inherits Geist Sans, matching the design reference for the summary card.

Not changed: the "Summary" label (already mono), the TL;DR/Brief/Full tabs (already mono), the word-count meter (already mono), the "Read full summary" button (already sans via default). Also not changed: the empty-state heading in `summary/tab.tsx:153`, the chapters/highlights empty-state headings, the player bar title, the library header, the sidebar brand — all stay serif because they are display text, not body copy.

### D — Library hydration fix

`web/components/library/library-view.tsx:38–45`. Split the localStorage read out of the `useState` initializer:

```ts
const [view, setViewState] = useState<View>(() => {
  if (viewParam === "cards" || viewParam === "table") return viewParam;
  return "table";
});

useEffect(() => {
  if (viewParam === "cards" || viewParam === "table") return;
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    if (v === "cards" || v === "table") setViewState(v);
  } catch {}
}, [viewParam]);
```

- Server render: `viewParam` is used if present in the URL; otherwise `"table"`.
- First client render: same logic — produces the same markup as the server.
- After hydration: the `useEffect` runs; if the user has a stored preference and no URL param, state updates to `"cards"` and React transitions to the Cards view normally (no hydration error, no full subtree re-render).
- Trade-off: users who prefer `"cards"` see one paint of `"table"` before the effect runs. Acceptable — the alternative (blank skeleton until mount) hurts perceived speed more.

No other behavior changes. `changeView` still writes to both URL and localStorage. `SORT_KEY` in `useEffect` on line 54 is already correct — leave it alone.

## Out of scope

- Any change to the player/waveform — already shipped in commit `0885475`.
- `mini-waveform.tsx`, `waveform-player.tsx` — not implicated.
- API routes (`/api/transcriptions/*`, `/api/folders`) — untouched.
- Prisma schema, auth, proxy.ts — untouched.
- New test infrastructure. `web/` has none and we're not adding any in this spec.
- Any typography changes outside the scope listed in C2 (no mass serif-to-sans migration).
- Dark/light theme tokens — Checkbox uses existing tokens and inherits both themes automatically.

## Testing (manual)

### Selection (B)

1. `/library` with at least 2 transcripts. Click **Select**. Button visibly switches to accent-tint treatment; can tell at a glance bulk mode is on.
2. In Cards view: click the checkbox on a card — selection toggles. Click elsewhere on the card — selection toggles (existing behavior). Checkbox renders as a square with accent fill + white check when checked.
3. Click Table view. Checkbox on a row renders the same styled square. Click the checkbox — toggles. Click anywhere else on the row — toggles. Click the chevron-at-end — navigates. Drag-highlight row text — row click does NOT toggle selection.
4. Click **Select** again to exit bulk mode. Row is no longer clickable; title becomes a Link again; navigation works.
5. Open the single-transcript export modal (`…` → Export / the Export quick popover). Any checkbox in those flows (format selection etc.) renders the new component and toggles correctly.

### Typography (C)

1. Navigate to any transcript detail page. Player-bar title (`font-serif text-[19px]`) renders as upright Instrument Serif, not italic-leaning. Matches design handoff image.
2. Summary tab, Overview. TL;DR body paragraph renders in Geist Sans (the app body font), same weight and color as the surrounding text. Reads cleanly at both 17 and 19 px.
3. Summary tab, Quotes sub-tab. Pull quotes render in italic Instrument Serif — unchanged.
4. Library page. 34 px title renders in upright Instrument Serif — unchanged rendering, no italic drift.

### Hydration (D)

1. Set `localStorage.scribe.view = "cards"` manually in DevTools. Full-reload `/library`. Console shows **no** `Hydration failed` errors. **No** flash of the entire library re-rendering from scratch. The table view briefly shows, then the page transitions to cards (one paint, not a full tree teardown).
2. Clear the storage key. Full-reload `/library`. Default is table view, no errors.
3. Visit `/library?view=cards`. URL param wins; no localStorage read on initial state. No hydration errors.

## Files touched

- **Create:** `web/components/ui/checkbox.tsx`.
- **Modify:** `web/app/layout.tsx`, `web/app/globals.css`, `web/components/library/library-view.tsx`, `web/components/library/library-toolbar.tsx`, `web/components/library/transcript-card.tsx`, `web/components/library/table-view.tsx`, `web/components/detail/summary/tldr-card.tsx`, `web/components/detail/summary/quotes.tsx`, `web/components/detail/summary/side-rail.tsx`, `web/components/detail/export/export-popover.tsx`, `web/components/detail/export-modal/export-options.tsx`.

Twelve files total — one new, eleven modified.
