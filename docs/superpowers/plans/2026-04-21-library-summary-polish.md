# Library + summary polish implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship three bundled UI fixes: (B) a shared styled `Checkbox` component used in the library bulk-mode cards/table and the two export flows, a clearer active state for the library's `Select` button, and row-click selection in the Table view; (C) corrected Instrument Serif loading so `.font-serif` renders upright and the TL;DR body paragraph renders in the body sans; (D) an SSR-safe library-view initial state so `/library` stops throwing hydration errors.

**Architecture:** Each fix is a localized, single-concern change. The checkbox migration introduces one new presentational component (`components/ui/checkbox.tsx`) and swaps it into four call sites. The typography fix splits one `next/font/google` call into two and adds one CSS utility. The hydration fix moves a `localStorage` read from `useState` initializer to `useEffect`. No shared data model, router, or API shape changes.

**Tech Stack:** Next.js 16 (React 19), `next/font/google`, Tailwind 4, TypeScript, `lucide-react`.

**Spec:** `docs/superpowers/specs/2026-04-21-library-summary-polish-design.md`

**Testing note:** The `web/` workspace has no unit-test framework. Verification is manual (browser) + `npm --prefix web run lint` after each change. Do not add a test framework; that is out of scope.

---

## File Structure

- **Create:** `web/components/ui/checkbox.tsx` — shared styled checkbox. Wraps a visually-hidden `<input type="checkbox">` for native keyboard/ARIA semantics. Renders a 16×16 rounded square that fills with `var(--accent)` and shows a white checkmark when checked.
- **Modify:** `web/app/layout.tsx` — split `Instrument_Serif` loading into two calls (normal + italic).
- **Modify:** `web/app/globals.css` — add `.font-serif-italic` utility pointing at the italic variable.
- **Modify:** `web/components/library/library-toolbar.tsx` — accent-tint the `Select` button in bulk mode.
- **Modify:** `web/components/library/library-view.tsx` — move localStorage read to `useEffect`.
- **Modify:** `web/components/library/transcript-card.tsx` — use new `Checkbox`.
- **Modify:** `web/components/library/table-view.tsx` — use new `Checkbox`, add row-click toggle in bulk mode, swap title `<Link>`↔`<span>`, add stopPropagation on chevron and checkbox.
- **Modify:** `web/components/detail/summary/tldr-card.tsx` — drop `font-serif` from body paragraph.
- **Modify:** `web/components/detail/summary/quotes.tsx` — `font-serif italic` → `font-serif-italic`.
- **Modify:** `web/components/detail/summary/side-rail.tsx` — `font-serif italic` → `font-serif-italic`.
- **Modify:** `web/components/detail/export/export-popover.tsx` — use new `Checkbox` for the two options toggles.
- **Modify:** `web/components/detail/export-modal/export-options.tsx` — use new `Checkbox`, preserve disabled state.

Twelve files — one created, eleven modified.

All lint commands below are run from the **repository root** (`D:\projects\audio-transcriber`). `npm --prefix web run lint` invokes ESLint inside the `web/` workspace. Exit code 1 on unrelated pre-existing warnings is acceptable as long as the files you just touched are clean — always check the output for the specific paths you modified.

---

## Task 1: Create the shared `Checkbox` component

**Files:**
- Create: `web/components/ui/checkbox.tsx`

- [ ] **Step 1: Create the file**

Write exactly this content to `web/components/ui/checkbox.tsx`:

```tsx
"use client";

import { Check } from "lucide-react";
import type { CSSProperties, MouseEvent } from "react";

export function Checkbox({
  checked,
  onChange,
  onClick,
  disabled,
  className,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  onClick?: (e: MouseEvent<HTMLLabelElement>) => void;
  disabled?: boolean;
  className?: string;
  ariaLabel: string;
}) {
  return (
    <label
      onClick={onClick}
      className={[
        "relative inline-flex h-4 w-4 shrink-0 items-center justify-center align-middle",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className ?? "",
      ].join(" ")}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
        aria-label={ariaLabel}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none flex h-4 w-4 items-center justify-center rounded-[4px] border transition-colors peer-focus-visible:ring-2"
        style={{
          background: checked ? "var(--accent)" : "transparent",
          borderColor: checked ? "var(--accent)" : "var(--border)",
          ["--tw-ring-color" as string]:
            "color-mix(in srgb, var(--accent) 35%, transparent)",
        } as CSSProperties}
      >
        {checked ? (
          <Check size={12} strokeWidth={3} style={{ color: "var(--accent-fg)" }} />
        ) : null}
      </span>
    </label>
  );
}
```

Key points to verify against what you wrote:
- The outer element is a `<label>`. Clicking anywhere on the label forwards the click to the nested `<input>` natively, triggering `onChange`.
- The `<input>` has `className="peer sr-only"` — visually hidden but still in the DOM so keyboard focus and Space-to-toggle work. Do not add `tabIndex={-1}`; that would break keyboard nav.
- The visible `<span>` uses the sibling `peer-focus-visible:ring-2` pattern to show a ring when the input has keyboard focus. The ring color comes from `--tw-ring-color` set inline.
- `onClick` is a pass-through for callers who need to `stopPropagation` because the checkbox sits inside a clickable parent (cards, table rows).
- `onChange` is called with the NEW boolean value. Callers that don't care (just toggling a `Set`) can ignore the argument.

- [ ] **Step 2: Lint**

```bash
npm --prefix web run lint
```

Expected: `web/components/ui/checkbox.tsx` clean (no errors, no warnings). Pre-existing warnings on other files are fine. If the new file is flagged, fix and re-run.

- [ ] **Step 3: Commit**

```bash
git add web/components/ui/checkbox.tsx
git commit -m "feat(ui): add shared Checkbox component"
```

---

## Task 2: Update the `Select` toolbar button's active state (B1)

**Files:**
- Modify: `web/components/library/library-toolbar.tsx:46–59`

- [ ] **Step 1: Read the file and locate the button**

Run the Read tool on `web/components/library/library-toolbar.tsx`. Confirm lines 47–59 are the `Select` button with `onClick={onBulkToggle}` and the `style={{ background: bulkMode ? "var(--surface-2)" : "var(--surface)", ... }}` block.

- [ ] **Step 2: Replace the Select button's style block**

Find in `web/components/library/library-toolbar.tsx`:

```tsx
      <button
        type="button"
        onClick={onBulkToggle}
        className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12.5px] font-medium transition-colors"
        style={{
          background: bulkMode ? "var(--surface-2)" : "var(--surface)",
          border: "1px solid var(--border)",
          color: "var(--fg)",
        }}
      >
        <CheckSquare size={13} style={{ color: "var(--muted)" }} />
        Select
      </button>
```

Replace with:

```tsx
      <button
        type="button"
        onClick={onBulkToggle}
        className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12.5px] font-medium transition-colors"
        style={{
          background: bulkMode
            ? "color-mix(in srgb, var(--accent) 14%, transparent)"
            : "var(--surface)",
          border: bulkMode
            ? "1px solid color-mix(in srgb, var(--accent) 30%, var(--border))"
            : "1px solid var(--border)",
          color: bulkMode ? "var(--accent)" : "var(--fg)",
        }}
      >
        <CheckSquare size={13} />
        Select
      </button>
```

Note: the `CheckSquare` icon no longer has an explicit `style={{ color: "var(--muted)" }}`. It inherits `color: currentColor`, which picks up the button's accent color in bulk mode and the `fg` color in idle mode. Do NOT add a `color: "currentColor"` style — `currentColor` is already the default for SVG `stroke` when no stroke is set on the element, and lucide icons use `stroke`.

- [ ] **Step 3: Lint**

```bash
npm --prefix web run lint
```

Expected: `library-toolbar.tsx` clean.

- [ ] **Step 4: Commit**

```bash
git add web/components/library/library-toolbar.tsx
git commit -m "feat(library): accent-tint Select button when bulk mode is active"
```

---

## Task 3: Migrate `TranscriptCard` to the new `Checkbox` (B2)

**Files:**
- Modify: `web/components/library/transcript-card.tsx:1–20, 84–93`

- [ ] **Step 1: Add the import**

In `web/components/library/transcript-card.tsx`, find the existing imports at the top:

```tsx
"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { StatusBadge } from "./status-badge";
import { MiniWaveform, seedFromId } from "./mini-waveform";
import { formatDuration } from "@/lib/format";
```

Add after the `Play` import line:

```tsx
import { Checkbox } from "@/components/ui/checkbox";
```

- [ ] **Step 2: Replace the native checkbox**

Find in `web/components/library/transcript-card.tsx` (around lines 84–93):

```tsx
        {bulkMode ? (
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggle(item.id)}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-2 right-2 accent-[var(--accent)]"
            aria-label={`Select ${item.title}`}
          />
        ) : null}
```

Replace with:

```tsx
        {bulkMode ? (
          <Checkbox
            checked={selected}
            onChange={() => onToggle(item.id)}
            onClick={(e) => e.stopPropagation()}
            ariaLabel={`Select ${item.title}`}
            className="absolute top-2 right-2"
          />
        ) : null}
```

Rationale: `onClick={(e) => e.stopPropagation()}` is preserved because the card's outer element is a `<Link>`; without stopPropagation the checkbox click would navigate to the transcript. `onChange` ignores its boolean argument and calls `onToggle(item.id)` — the selection state lives in the parent `useSelection` set, so we just fire a toggle regardless of the new value.

- [ ] **Step 3: Lint**

```bash
npm --prefix web run lint
```

Expected: `transcript-card.tsx` clean.

- [ ] **Step 4: Commit**

```bash
git add web/components/library/transcript-card.tsx
git commit -m "feat(library): use shared Checkbox on transcript cards"
```

---

## Task 4: Migrate `TableView` to `Checkbox` + add row-click selection (B2 + B3)

**Files:**
- Modify: `web/components/library/table-view.tsx` (imports, row wrapper, checkbox swap, title element swap, chevron link)

- [ ] **Step 1: Add the import**

In `web/components/library/table-view.tsx`, find the existing imports:

```tsx
"use client";

import Link from "next/link";
import { ChevronRight, Folder } from "lucide-react";
import { StatusBadge } from "./status-badge";
import { MiniWaveform, seedFromId } from "./mini-waveform";
import type { LibraryTranscript } from "./transcript-card";
import { formatDuration } from "@/lib/format";
import { relativeTime } from "@/lib/format";
```

Add after the lucide import:

```tsx
import { Checkbox } from "@/components/ui/checkbox";
```

- [ ] **Step 2: Replace the row body**

Find the row-rendering block in `web/components/library/table-view.tsx` — the `items.map((r, i) => { ... })` body. The current structure is:

```tsx
      {items.map((r, i) => {
        const isLast = i === items.length - 1;
        return (
          <div
            key={r.id}
            className="w-full grid items-center gap-4 px-5 py-3 text-[13px] transition-colors hover:bg-[var(--surface-2)] group"
            style={{
              gridTemplateColumns: "1fr 80px 80px 140px 100px 40px",
              borderBottom: isLast ? "none" : "1px solid var(--border)",
              color: "var(--fg)",
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              {bulkMode ? (
                <input
                  type="checkbox"
                  checked={has(r.id)}
                  onChange={() => onToggle(r.id)}
                  className="accent-[var(--accent)]"
                  aria-label={`Select ${r.title}`}
                />
              ) : null}
              <MiniWaveform seed={seedFromId(r.id)} />
              <Link
                href={`/t/${r.id}`}
                className="truncate font-medium hover:underline"
              >
                {r.title}
              </Link>
              <StatusBadge status={r.status} />
            </div>
            <div
              className="text-right font-mono text-[11px]"
              style={{ color: "var(--muted)" }}
            >
              {r.language?.toUpperCase() ?? "—"}
            </div>
            <div
              className="text-right font-mono text-[11.5px] tabular-nums"
              style={{ color: "var(--muted)" }}
            >
              {r.durationSec ? formatDuration(r.durationSec) : "—"}
            </div>
            <div
              className="truncate"
              style={{ color: r.folderId ? "var(--fg)" : "var(--muted)" }}
            >
              {r.folderId ? (
                <Link
                  href={`/library?folderId=${r.folderId}`}
                  className="inline-flex items-center gap-1.5 hover:underline"
                >
                  <Folder size={12} style={{ color: "var(--muted)" }} />
                  {folders[r.folderId] ?? "Folder"}
                </Link>
              ) : "—"}
            </div>
            <div
              className="text-right text-[12px]"
              style={{ color: "var(--muted)" }}
            >
              {relativeTime(r.createdAt)}
            </div>
            <Link
              href={`/t/${r.id}`}
              className="flex justify-end opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ color: "var(--muted)" }}
              aria-label="Open"
            >
              <ChevronRight size={14} />
            </Link>
          </div>
        );
      })}
```

Replace with:

```tsx
      {items.map((r, i) => {
        const isLast = i === items.length - 1;
        const handleRowClick = () => {
          const sel = window.getSelection();
          if (sel && sel.toString().length > 0) return;
          onToggle(r.id);
        };
        return (
          <div
            key={r.id}
            onClick={bulkMode ? handleRowClick : undefined}
            className={[
              "w-full grid items-center gap-4 px-5 py-3 text-[13px] transition-colors hover:bg-[var(--surface-2)] group",
              bulkMode ? "cursor-pointer" : "",
            ].join(" ")}
            style={{
              gridTemplateColumns: "1fr 80px 80px 140px 100px 40px",
              borderBottom: isLast ? "none" : "1px solid var(--border)",
              color: "var(--fg)",
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              {bulkMode ? (
                <Checkbox
                  checked={has(r.id)}
                  onChange={() => onToggle(r.id)}
                  onClick={(e) => e.stopPropagation()}
                  ariaLabel={`Select ${r.title}`}
                />
              ) : null}
              <MiniWaveform seed={seedFromId(r.id)} />
              {bulkMode ? (
                <span className="truncate font-medium">{r.title}</span>
              ) : (
                <Link
                  href={`/t/${r.id}`}
                  className="truncate font-medium hover:underline"
                >
                  {r.title}
                </Link>
              )}
              <StatusBadge status={r.status} />
            </div>
            <div
              className="text-right font-mono text-[11px]"
              style={{ color: "var(--muted)" }}
            >
              {r.language?.toUpperCase() ?? "—"}
            </div>
            <div
              className="text-right font-mono text-[11.5px] tabular-nums"
              style={{ color: "var(--muted)" }}
            >
              {r.durationSec ? formatDuration(r.durationSec) : "—"}
            </div>
            <div
              className="truncate"
              style={{ color: r.folderId ? "var(--fg)" : "var(--muted)" }}
            >
              {r.folderId ? (
                <Link
                  href={`/library?folderId=${r.folderId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 hover:underline"
                >
                  <Folder size={12} style={{ color: "var(--muted)" }} />
                  {folders[r.folderId] ?? "Folder"}
                </Link>
              ) : "—"}
            </div>
            <div
              className="text-right text-[12px]"
              style={{ color: "var(--muted)" }}
            >
              {relativeTime(r.createdAt)}
            </div>
            <Link
              href={`/t/${r.id}`}
              onClick={(e) => e.stopPropagation()}
              className="flex justify-end opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ color: "var(--muted)" }}
              aria-label="Open"
            >
              <ChevronRight size={14} />
            </Link>
          </div>
        );
      })}
```

Differences to double-check:
- Outer `<div>`: gets `onClick={bulkMode ? handleRowClick : undefined}` and `cursor-pointer` in bulk mode. Not in idle.
- `handleRowClick` is defined inside the `.map` callback so it closes over `r.id`. It checks `window.getSelection()` first and bails if there's a non-empty selection (preserves text-copy UX).
- Title is conditional: `<Link>` when not in bulk mode, plain `<span>` when in bulk mode (the row click handles selection; the title shouldn't look like a link).
- Folder `<Link>` gets `onClick={(e) => e.stopPropagation()}` so clicking into a folder while in bulk mode doesn't also toggle selection.
- Chevron `<Link>` gets `onClick={(e) => e.stopPropagation()}` for the same reason — it's an explicit "open" affordance that should always navigate, never toggle.
- Checkbox: same `stopPropagation` pattern as in `TranscriptCard`.
- No other styling or layout changes.

- [ ] **Step 3: Lint**

```bash
npm --prefix web run lint
```

Expected: `table-view.tsx` clean.

- [ ] **Step 4: Commit**

```bash
git add web/components/library/table-view.tsx
git commit -m "feat(library): use shared Checkbox and add row-click selection in Table view"
```

---

## Task 5: Migrate `ExportQuickPopover` to `Checkbox` (B2)

**Files:**
- Modify: `web/components/detail/export/export-popover.tsx:1–5, 152–177`

- [ ] **Step 1: Add the import**

In `web/components/detail/export/export-popover.tsx`, find:

```tsx
"use client";

import { Braces, Captions, ChevronDown, Download, FileCode2, FileText, File as FileIcon } from "lucide-react";
import { useState } from "react";
import { Popover } from "@/components/ui/popover";
```

Add after the `Popover` import:

```tsx
import { Checkbox } from "@/components/ui/checkbox";
```

- [ ] **Step 2: Replace both option checkboxes**

Find this block near the end of the `content={() => (...)}` render (the two `<label>` wrappers with native checkboxes):

```tsx
          <label
            className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px] cursor-pointer rounded hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <input
              type="checkbox"
              checked={includeTimestamps}
              onChange={(e) => setIncludeTimestamps(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Include timestamps
          </label>
          <label
            className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px] cursor-pointer rounded hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <input
              type="checkbox"
              checked={includeSpeakers}
              onChange={(e) => setIncludeSpeakers(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Include speaker labels
          </label>
```

Replace with:

```tsx
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px] rounded hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <Checkbox
              checked={includeTimestamps}
              onChange={setIncludeTimestamps}
              ariaLabel="Include timestamps"
            />
            Include timestamps
          </div>
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px] rounded hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <Checkbox
              checked={includeSpeakers}
              onChange={setIncludeSpeakers}
              ariaLabel="Include speaker labels"
            />
            Include speaker labels
          </div>
```

Important notes:
- The outer element changes from `<label>` to `<div>`. Our `Checkbox` already wraps the native input in its own `<label>`, so nesting a second `<label>` would produce invalid HTML. `cursor-pointer` is dropped from the outer container because only the checkbox itself is clickable now (click-target follows the visible affordance).
- `onChange` takes the next-boolean form directly because the state setters `setIncludeTimestamps` / `setIncludeSpeakers` accept a boolean.
- The text ("Include timestamps" / "Include speaker labels") is static, so no `aria-label` on the outer element — the Checkbox's own aria-label is enough for screen readers.

- [ ] **Step 3: Lint**

```bash
npm --prefix web run lint
```

Expected: `export-popover.tsx` clean.

- [ ] **Step 4: Commit**

```bash
git add web/components/detail/export/export-popover.tsx
git commit -m "feat(export): use shared Checkbox in quick-export popover"
```

---

## Task 6: Migrate `ExportOptionsComp` to `Checkbox` (B2)

**Files:**
- Modify: `web/components/detail/export-modal/export-options.tsx:1–4, 60–82`

- [ ] **Step 1: Add the import**

In `web/components/detail/export-modal/export-options.tsx`, find:

```tsx
"use client";

import type { ExportFormat, ExportOptions } from "@/lib/exporters";
```

Add after:

```tsx
import { Checkbox } from "@/components/ui/checkbox";
```

- [ ] **Step 2: Replace the option row**

Find the `OPTIONS.map(...)` render body — currently wraps each option in a `<label>` containing a native `<input type="checkbox">`:

```tsx
          return (
            <label
              key={key}
              title={tooltip ?? (!applicable ? `Not applicable for ${format.toUpperCase()}` : undefined)}
              className={[
                "flex cursor-pointer items-center gap-1.5 text-[12.5px]",
                disabled ? "cursor-default opacity-40" : "",
              ].join(" ")}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => {
                  if (disabled) return;
                  onChange({ ...opts, [key]: !opts[key] });
                }}
                className="h-3.5 w-3.5 rounded accent-accent"
              />
              <span className={disabled ? "text-muted" : ""}>{label}</span>
            </label>
          );
```

Replace with:

```tsx
          return (
            <div
              key={key}
              title={tooltip ?? (!applicable ? `Not applicable for ${format.toUpperCase()}` : undefined)}
              className={[
                "flex items-center gap-1.5 text-[12.5px]",
                disabled ? "opacity-40" : "",
              ].join(" ")}
            >
              <Checkbox
                checked={checked}
                disabled={disabled}
                onChange={() => onChange({ ...opts, [key]: !opts[key] })}
                ariaLabel={label}
              />
              <span className={disabled ? "text-muted" : ""}>{label}</span>
            </div>
          );
```

Notes:
- The outer element changes from `<label>` to `<div>` (same reason as Task 5: `Checkbox` provides its own `<label>`).
- `cursor-pointer` / `cursor-default` are dropped from the outer container — the `Checkbox` component sets the right cursor on its own label based on `disabled`.
- The `onChange` no longer needs the `if (disabled) return;` guard — the `Checkbox` component doesn't fire `onChange` when `disabled` is true (the underlying native `<input disabled>` won't emit change events).
- `checked` and `disabled` flow through unchanged. The computed values (`checked = forced ? true : opts[key]`, `disabled = forced || !applicable`) are defined just above the return and remain valid.

- [ ] **Step 3: Lint**

```bash
npm --prefix web run lint
```

Expected: `export-options.tsx` clean.

- [ ] **Step 4: Commit**

```bash
git add web/components/detail/export-modal/export-options.tsx
git commit -m "feat(export): use shared Checkbox in export options"
```

---

## Task 7: Fix Instrument Serif loading + migrate italic call sites (C1)

**Files:**
- Modify: `web/app/layout.tsx:1–34`
- Modify: `web/app/globals.css:83–86`
- Modify: `web/components/detail/summary/quotes.tsx:38–40`
- Modify: `web/components/detail/summary/side-rail.tsx:73–76`

- [ ] **Step 1: Split the font-loading call**

In `web/app/layout.tsx`, find:

```tsx
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});
```

Replace with:

```tsx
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

- [ ] **Step 2: Add the italic variable to `<html>` className**

In the same file, find the `<html>` opening tag (around line 32–36):

```tsx
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
      suppressHydrationWarning
    >
```

Replace with:

```tsx
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} ${instrumentSerifItalic.variable} h-full antialiased`}
      suppressHydrationWarning
    >
```

- [ ] **Step 3: Add the `.font-serif-italic` utility to globals.css**

In `web/app/globals.css`, find the existing `.font-serif` block (around lines 84–86):

```css
.font-serif {
  font-family: var(--font-instrument-serif), Georgia, serif;
}
```

Add immediately after it (before the `.font-mono` block):

```css
.font-serif-italic {
  font-family: var(--font-instrument-serif-italic), Georgia, serif;
  font-style: italic;
}
```

- [ ] **Step 4: Migrate the two `font-serif italic` call sites**

In `web/components/detail/summary/quotes.tsx`, find:

```tsx
          <p
            className="font-serif italic text-[18px] leading-snug pl-7"
            style={{ color: "var(--fg)" }}
          >
```

Replace with:

```tsx
          <p
            className="font-serif-italic text-[18px] leading-snug pl-7"
            style={{ color: "var(--fg)" }}
          >
```

In `web/components/detail/summary/side-rail.tsx`, find:

```tsx
              <div key={i} className="text-[12px] leading-relaxed">
                <div className="font-serif italic" style={{ color: "var(--fg)" }}>
                  {`“${h.text}”`}
                </div>
```

Replace with:

```tsx
              <div key={i} className="text-[12px] leading-relaxed">
                <div className="font-serif-italic" style={{ color: "var(--fg)" }}>
                  {`“${h.text}”`}
                </div>
```

- [ ] **Step 5: Lint**

```bash
npm --prefix web run lint
```

Expected: all four files clean.

- [ ] **Step 6: Commit**

```bash
git add web/app/layout.tsx web/app/globals.css web/components/detail/summary/quotes.tsx web/components/detail/summary/side-rail.tsx
git commit -m "fix(fonts): separate Instrument Serif normal and italic variants"
```

---

## Task 8: Drop `font-serif` from the TL;DR body (C2)

**Files:**
- Modify: `web/components/detail/summary/tldr-card.tsx:81–90`

- [ ] **Step 1: Remove `font-serif` from the body paragraph**

In `web/components/detail/summary/tldr-card.tsx`, find:

```tsx
      <div className="relative px-5">
        <div
          className="font-serif leading-[1.5] whitespace-pre-wrap"
          style={{
            color: "var(--fg)",
            fontSize: mode === "full" ? 17 : 19,
          }}
        >
          {text}
        </div>
```

Replace with:

```tsx
      <div className="relative px-5">
        <div
          className="leading-[1.5] whitespace-pre-wrap"
          style={{
            color: "var(--fg)",
            fontSize: mode === "full" ? 17 : 19,
          }}
        >
          {text}
        </div>
```

Only the className changed — `font-serif ` removed. Size, color, line-height unchanged. The body inherits Geist Sans from the `<body>` rule in `globals.css`.

- [ ] **Step 2: Lint**

```bash
npm --prefix web run lint
```

Expected: `tldr-card.tsx` clean.

- [ ] **Step 3: Commit**

```bash
git add web/components/detail/summary/tldr-card.tsx
git commit -m "fix(summary): drop serif from TL;DR body paragraph"
```

---

## Task 9: Fix library-view hydration (D)

**Files:**
- Modify: `web/components/library/library-view.tsx:37–59`

- [ ] **Step 1: Move the localStorage read out of `useState`**

In `web/components/library/library-view.tsx`, find the block that starts at line 37:

```tsx
  const viewParam = (searchParams.get("view") as View | null) ?? null;
  const [view, setViewState] = useState<View>(() => {
    if (viewParam === "cards" || viewParam === "table") return viewParam;
    try {
      const v = window.localStorage.getItem(VIEW_KEY);
      if (v === "cards" || v === "table") return v;
    } catch {}
    return "table";
  });

  const [sort, setSort] = useState<Sort>("recent");
  const [query, setQuery] = useState(q ?? "");
  const [bulkMode, setBulkMode] = useState(false);
  const [folderNames, setFolderNames] = useState<Record<string, string>>({});
  const [bulkExportOpen, setBulkExportOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    try {
      const s = window.localStorage.getItem(SORT_KEY);
      if (s === "recent" || s === "duration") setSort(s);
    } catch {}
  }, []);
```

Replace with:

```tsx
  const viewParam = (searchParams.get("view") as View | null) ?? null;
  const [view, setViewState] = useState<View>(() => {
    if (viewParam === "cards" || viewParam === "table") return viewParam;
    return "table";
  });

  const [sort, setSort] = useState<Sort>("recent");
  const [query, setQuery] = useState(q ?? "");
  const [bulkMode, setBulkMode] = useState(false);
  const [folderNames, setFolderNames] = useState<Record<string, string>>({});
  const [bulkExportOpen, setBulkExportOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    if (viewParam === "cards" || viewParam === "table") return;
    try {
      const v = window.localStorage.getItem(VIEW_KEY);
      if (v === "cards" || v === "table") setViewState(v);
    } catch {}
  }, [viewParam]);

  useEffect(() => {
    try {
      const s = window.localStorage.getItem(SORT_KEY);
      if (s === "recent" || s === "duration") setSort(s);
    } catch {}
  }, []);
```

Key points:
- The `useState` initializer now only reads the URL param (synchronous, same on server and client). Without a URL param it returns `"table"`.
- A new `useEffect` with `[viewParam]` dependency handles the localStorage read after mount. It bails if the URL param is set (URL wins over storage).
- The existing `SORT_KEY` effect is unchanged — it's already outside the initializer and causes no hydration issue.
- No other code changes in this file.

- [ ] **Step 2: Lint**

```bash
npm --prefix web run lint
```

Expected: `library-view.tsx` clean.

- [ ] **Step 3: Commit**

```bash
git add web/components/library/library-view.tsx
git commit -m "fix(library): avoid hydration mismatch by reading localStorage after mount"
```

---

## Task 10: Final manual verification

**Files:** none modified — this task is execution + observation.

- [ ] **Step 1: Full repo lint**

```bash
npm --prefix web run lint
```

Expected: any exit-code-1 output must only reference files NOT touched by this plan. Files in the modified/created list must have zero errors/warnings.

- [ ] **Step 2: Start the dev server**

```bash
npm run dev
```

Wait until both `web` and `api` are reported ready. Keep running for the remaining steps.

- [ ] **Step 3: Verify selection (B)**

1. Navigate to `http://localhost:3000/library` with at least 2 transcripts present. Click **Select**. The button visibly switches to the accent-tint treatment (green-ish background, accent-colored text and icon). Click again — switches back to idle. ✅
2. With bulk mode on, switch to **Cards** view. Click a card's checkbox — card becomes selected (accent border, checkbox filled). Click another card anywhere that is NOT on the checkbox — also toggles selection. The checkbox renders as a rounded square with accent fill and a white check when selected. ✅
3. Switch to **Table** view. Click a row's checkbox — toggles. Click anywhere else on the row (not the chevron at the right) — also toggles. Click the chevron — navigates to the transcript. Select text across a row by click-and-drag — row click does NOT toggle. ✅
4. Turn bulk mode OFF. In Table view, click a row — nothing happens (no toggle, no navigate). Click the title text — navigates. Click the chevron — navigates. ✅
5. Open a transcript detail page. Click the `Export` button (green pill in the player bar). In the popover, toggle "Include timestamps" and "Include speaker labels" — both use the new Checkbox, toggle correctly, checkmark visible when on. ✅
6. Open the single-transcript Export modal (via the overflow menu `…` → Bundle export, or similar). In the Options section, every checkbox uses the new Checkbox. Disabled options (e.g., the timestamps row for SRT format) show 40% opacity and can't be toggled. ✅

- [ ] **Step 4: Verify typography (C)**

1. On a transcript detail page, the header "YouTube transcript" (or whichever title) renders as **upright** Instrument Serif (not italic-leaning). Compare visually to the design handoff's reference — should match.
2. Go to the Summary tab, Overview sub-tab. The TL;DR body paragraph is in **Geist Sans** (the body font) — same shape as the surrounding UI text. Reads cleanly at 19 px in TL;DR / Brief modes and 17 px in Full mode.
3. Switch to the Quotes sub-tab. Each quote's body is in **italic Instrument Serif** — unchanged rendering, just uses the new `.font-serif-italic` utility under the hood.
4. In the side-rail's "Full quotes" section (if highlights are present), each quote is in italic Instrument Serif — same as quotes tab.
5. The library page's 34 px title (e.g., "All transcripts"), section headings (22 px serif), and sidebar brand all render in upright Instrument Serif — unchanged.

- [ ] **Step 5: Verify hydration (D)**

1. In DevTools console (while on `/library` or any page on `localhost:3000`):
   ```js
   localStorage.setItem("scribe.view", "cards");
   ```
   Full-reload `/library`. Server log and browser console: **zero** `Hydration failed` lines. On screen, the table view appears for a single paint, then transitions to the cards view (no full subtree teardown, no flash of nothing).
2. In DevTools: `localStorage.removeItem("scribe.view")`. Full-reload `/library`. Default table view loads. No hydration errors.
3. Navigate to `http://localhost:3000/library?view=cards`. URL param wins immediately — cards render on first paint, no table flash. No hydration errors.

- [ ] **Step 6: Stop the dev server**

In the terminal running `npm run dev`, press `Ctrl+C`. Confirm both `web` and `api` shut down cleanly. No task-level commit — this task is verification only. If any verification step fails, return to the corresponding task, fix, commit, and re-verify.
