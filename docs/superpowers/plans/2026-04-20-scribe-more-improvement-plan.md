# Scribe "More Improvement" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework Scribe's visual layer across six surfaces (Shell / Library / New-modal / Detail / Summary / Transcript / Settings / Export), add a pluggable translation subsystem, and move user preferences to the database.

**Architecture:** Six independently-mergeable slices. Each slice drops replacements into place behind no feature flag; old components are removed at the end of their slice. Next.js 16 App Router + FastAPI + Prisma + Postgres. Translation is streamed via SSE through a Next.js proxy with DB-backed cache keyed on `(transcriptId, targetLang, provider)`.

**Tech Stack:** Next.js 16.2, React 19.2, Tailwind v4, Prisma 6, Zod, FastAPI, pytest, wavesurfer.js, nvidia-riva-client (ASR only; NMT stubbed).

**Source-of-truth spec:** `docs/superpowers/specs/2026-04-20-scribe-more-improvement-design.md` (commit `f5b89e3`). If plan conflicts with spec, spec wins — fix the plan inline.

**Mock reference:** `.design-ref/scribe-more-improvement-2026-04-20/project/src/*.jsx` and `.design-ref/scribe-more-improvement-2026-04-20/project/Scribe Redesign.html`. Every UI task references one of those files. Do **not** run the mock in a browser — read source only (per handoff README).

---

## Prerequisites (read before starting Slice 1)

1. **Read the spec in full.** `docs/superpowers/specs/2026-04-20-scribe-more-improvement-design.md` — §2 decisions, §3 slice acceptance, §5 data model, §7 translation subsystem.
2. **Read `web/AGENTS.md`** — Next.js 16 has breaking changes from your training data. When touching Next.js internals (route handlers, server components, metadata), consult `web/node_modules/next/dist/docs/` as the source of truth.
3. **Read the two existing migrations** to match style: `web/prisma/migrations/20260418121448_init/` and `web/prisma/migrations/20260419000000_big_summary/`.
4. **Read `api/insights.py`** — the translation backend's `_chat()`/retry pattern mirrors this file exactly.
5. **Read `api/asr/__init__.py`** — the translator registry mirrors this file's `catalog()` / `get()` shape.
6. **Verify dev loop works** before starting: `npm run dev` at repo root launches both web (3000) and api (8000). `pytest api/tests/` runs the backend test suite.

### Translation guide (apply to every UI task)

When porting a mock `.jsx` file to TSX, follow these mechanical rules:

| Mock pattern | TSX replacement |
|---|---|
| `const { useState: useStateX } = React;` | Remove — `import { useState } from "react"` at top. |
| `<Icon name="arrow-left" size={15} />` | `import { ArrowLeft } from "lucide-react"` → `<ArrowLeft size={15} />`. Kebab-case → PascalCase. |
| `style={{ "--tw-ring-color": "..." }}` | Keep as-is (CSSProperties cast if TS complains: `style={{ "--tw-ring-color": "..." } as React.CSSProperties}`). |
| `style={{ background: "var(--surface)" }}` | Keep. CSS vars are the token system. |
| `Object.assign(window, { X });` | Remove. TSX exports: `export function X(...)`. |
| `props: { active, onClick, icon, label }` (untyped) | Add explicit TS prop types with `type Props = {...}`. |
| `className="bg-[var(--accent)]"` | Keep — Tailwind v4 supports arbitrary CSS-var values. |
| React-UMD top-level destructure `const { useState, useEffect } = React;` | Standard ES imports. |
| Inline `const TWEAK_DEFAULTS = {...};` in `tweaks.jsx` | Move constants to `web/lib/accents.ts` or `web/lib/prefs.ts` as appropriate. |
| Mock-only edit-mode wiring (`window.parent.postMessage`, `__edit_mode_*`) | Remove entirely — not shipped to prod. |
| `className="..."` calls with mixed Tailwind + inline styles | Keep both. Don't refactor to pure Tailwind unless obvious. |

Any font token that is not `--font-geist-sans`/`--font-geist-mono` becomes `--font-serif` and resolves to `Instrument Serif` (added in Task 1.7).

### Testing bar

- **Backend (FastAPI / Python):** true TDD — `pytest` red-first, green-after, commit per task.
- **Frontend (Next.js / TSX):** no unit tests (spec §9.2). Verification = `npm --prefix web run lint && npx --prefix web tsc --noEmit && npm --prefix web run build`. Each UI task ends with this triad + a manual QA item.
- **Database (Prisma):** `npx prisma migrate dev --name <slice_name>` produces a migration file; `npx prisma validate` must be green; `npx prisma migrate status` shows it applied.

### Commit discipline

One task = one commit. Commit message format: `<slice>: <imperative subject>` (e.g. `slice1: add preferences Zod schema`). Trailer `Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>` on every commit.

---

## Slice 1 — Foundation

**Dependencies:** none. **Blocks:** slices 2–6.

**Exit criteria (copied from spec §3):**
- Accent picker in Settings swaps colors on every surface.
- Theme + accent + density persist across sessions and across devices.
- Zero-flicker SSR on initial load.
- Sidebar shows real folders with live transcript counts.
- Second tab open syncs accent change via `BroadcastChannel('scribe-prefs')`.

### Task 1.1: Add `preferences` column to `User`

**Files:**
- Modify: `web/prisma/schema.prisma`
- Create: `web/prisma/migrations/20260421000000_user_preferences/migration.sql`

- [ ] **Step 1: Edit schema**

Append `preferences Json?` inside the `User` block in `web/prisma/schema.prisma`:

```prisma
model User {
  id            String    @id @default(cuid())
  email         String?   @unique
  emailVerified DateTime?
  name          String?
  image         String?
  passwordHash  String?
  createdAt     DateTime  @default(now())
  preferences   Json?

  accounts    Account[]
  sessions    Session[]
  folders     Folder[]
  transcripts Transcript[]
}
```

- [ ] **Step 2: Generate migration**

Run: `cd web && npx prisma migrate dev --name user_preferences --create-only`
Expected: file created at `web/prisma/migrations/20260421000000_user_preferences/migration.sql` with `ALTER TABLE "User" ADD COLUMN "preferences" JSONB;`

- [ ] **Step 3: Apply migration**

Run: `cd web && npx prisma migrate dev`
Expected: `Database is now in sync with your schema.` + `Generated Prisma Client`.

- [ ] **Step 4: Verify**

Run: `cd web && npx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid 🚀`

- [ ] **Step 5: Commit**

```bash
git add web/prisma/schema.prisma web/prisma/migrations/20260421000000_user_preferences
git commit -m "slice1: add User.preferences JSONB column"
```

### Task 1.2: Zod schema + defaults + resolver in `lib/prefs.ts`

**Files:**
- Create: `web/lib/prefs.ts`

- [ ] **Step 1: Create the module**

```ts
// web/lib/prefs.ts
import { z } from "zod";
import { prisma } from "./prisma";

export const PreferencesSchema = z.object({
  schemaVersion: z.literal(1),
  accent: z.enum(["mint", "sage", "amber", "lilac", "coral", "electric"]),
  theme: z.enum(["dark", "light", "system"]),
  density: z.enum(["compact", "comfortable"]),
  defaultAsrModel: z.enum([
    "parakeet-1.1b-rnnt-multilingual",
    "whisper-large-v3",
  ]),
  defaultLanguage: z.string().min(1).max(16),
  defaultDiarize: z.boolean(),
  autoTranslateToEn: z.boolean(),
  translationProvider: z.enum(["llm"]),
});

export type Preferences = z.infer<typeof PreferencesSchema>;

export const DEFAULT_PREFERENCES: Preferences = {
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

export const PreferencesPartialSchema = PreferencesSchema.partial().omit({
  schemaVersion: true,
});
export type PreferencesPartial = z.infer<typeof PreferencesPartialSchema>;

export async function getPreferences(userId: string): Promise<Preferences> {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { preferences: true },
  });
  if (!row?.preferences) return DEFAULT_PREFERENCES;
  const parsed = PreferencesSchema.safeParse(row.preferences);
  return parsed.success ? parsed.data : DEFAULT_PREFERENCES;
}

export async function setPreferences(
  userId: string,
  patch: PreferencesPartial,
): Promise<Preferences> {
  const current = await getPreferences(userId);
  const next: Preferences = { ...current, ...patch, schemaVersion: 1 };
  PreferencesSchema.parse(next);
  await prisma.user.update({
    where: { id: userId },
    data: { preferences: next },
  });
  return next;
}
```

- [ ] **Step 2: Verify typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: no errors mentioning `lib/prefs.ts`.

- [ ] **Step 3: Commit**

```bash
git add web/lib/prefs.ts
git commit -m "slice1: add Zod preferences schema + getPreferences/setPreferences"
```

### Task 1.3: `GET /api/preferences` route

**Files:**
- Create: `web/app/api/preferences/route.ts`

- [ ] **Step 1: Write the handler**

```ts
// web/app/api/preferences/route.ts
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getPreferences, setPreferences, PreferencesPartialSchema } from "@/lib/prefs";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  const prefs = await getPreferences(user.id);
  return NextResponse.json({ preferences: prefs });
}

export async function PATCH(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const body = await req.json().catch(() => ({}));
  const parsed = PreferencesPartialSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  const next = await setPreferences(user.id, parsed.data);
  return NextResponse.json({ preferences: next });
}
```

- [ ] **Step 2: Smoke-test locally**

Start dev server (if not running): `npm run dev` (from repo root).
Run: `curl -sS http://localhost:3000/api/preferences | head -c 400`
Expected (logged-in session): JSON with `{"preferences":{"schemaVersion":1,"accent":"mint",...}}`. (If you don't have a session cookie, you'll see 401 — that's fine for this smoke; route logic is still exercised.)

- [ ] **Step 3: Commit**

```bash
git add web/app/api/preferences/route.ts
git commit -m "slice1: add GET/PATCH /api/preferences route"
```

### Task 1.4: Accent palettes + `applyAccent()` in `lib/accents.ts`

**Files:**
- Create: `web/lib/accents.ts`

Ports `ACCENTS` + `applyAccent` from `.design-ref/scribe-more-improvement-2026-04-20/project/src/tweaks.jsx` (lines 9–30).

- [ ] **Step 1: Create the module**

```ts
// web/lib/accents.ts
export type AccentName = "mint" | "sage" | "amber" | "lilac" | "coral" | "electric";

type AccentPalette = {
  accent: string;        // dark-mode accent
  strong: string;        // dark-mode interactive
  fg: string;            // dark-mode accent text color
  light: string;         // light-mode accent
  lightStrong: string;   // light-mode interactive
  lightFg: string;       // light-mode accent text color
};

export const ACCENTS: Record<AccentName, AccentPalette> = {
  mint:     { accent: "#7DD3A8", strong: "#5EBF90", fg: "#07120D", light: "#3C9469", lightStrong: "#2E7A54", lightFg: "#FBF8F2" },
  sage:     { accent: "#A3BFA0", strong: "#7FA181", fg: "#0A1310", light: "#5C7D5E", lightStrong: "#476A49", lightFg: "#FBF8F2" },
  amber:    { accent: "#E8C888", strong: "#D4AE64", fg: "#1A1408", light: "#A67B32", lightStrong: "#8B631E", lightFg: "#FBF8F2" },
  lilac:    { accent: "#C7B8E8", strong: "#A898D4", fg: "#15101F", light: "#6B5A96", lightStrong: "#55467B", lightFg: "#FBF8F2" },
  coral:    { accent: "#F5A794", strong: "#E08874", fg: "#1F0E09", light: "#C15A3E", lightStrong: "#A0442B", lightFg: "#FBF8F2" },
  electric: { accent: "#00E28E", strong: "#00BE78", fg: "#051A10", light: "#00A065", lightStrong: "#008551", lightFg: "#FBF8F2" },
};

export const ACCENT_ORDER: AccentName[] = ["mint", "sage", "amber", "lilac", "coral", "electric"];

export const ACCENT_META: { id: AccentName; label: string; note: string }[] = [
  { id: "mint",     label: "Mint",     note: "Default · soft editorial green" },
  { id: "sage",     label: "Sage",     note: "Muted olive — low contrast, easy on eyes" },
  { id: "amber",    label: "Amber",    note: "Warm tan — great on cream theme" },
  { id: "lilac",    label: "Lilac",    note: "Cool violet — feels calm & studious" },
  { id: "coral",    label: "Coral",    note: "Warm apricot — high energy" },
  { id: "electric", label: "Electric", note: "Original vibrant green" },
];

/**
 * Apply the given accent to the document root as CSS variables.
 * Pass `isLight=true` to emit the light-mode palette.
 * Called client-side on pref changes; server renders initial tokens via
 * `<style>` block in the shell layout (see Task 1.8).
 */
export function applyAccent(name: AccentName, isLight: boolean): void {
  const a = ACCENTS[name] ?? ACCENTS.mint;
  const root = document.documentElement;
  if (isLight) {
    root.style.setProperty("--accent", a.light);
    root.style.setProperty("--accent-strong", a.lightStrong);
    root.style.setProperty("--accent-fg", a.lightFg);
  } else {
    root.style.setProperty("--accent", a.accent);
    root.style.setProperty("--accent-strong", a.strong);
    root.style.setProperty("--accent-fg", a.fg);
  }
}

/**
 * Server-side equivalent: render inline `<style>` with accent vars.
 * Used by `app/(app)/layout.tsx` to avoid first-paint flicker.
 */
export function accentStyleBlock(name: AccentName, isLight: boolean): string {
  const a = ACCENTS[name] ?? ACCENTS.mint;
  const accent = isLight ? a.light : a.accent;
  const strong = isLight ? a.lightStrong : a.strong;
  const fg = isLight ? a.lightFg : a.fg;
  return `:root{--accent:${accent};--accent-strong:${strong};--accent-fg:${fg};}`;
}
```

- [ ] **Step 2: Typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add web/lib/accents.ts
git commit -m "slice1: add accent palette + applyAccent + accentStyleBlock"
```

### Task 1.5: Rewrite `globals.css` with new tokens

**Files:**
- Modify: `web/app/globals.css`

- [ ] **Step 1: Replace file contents**

```css
@import "tailwindcss";

:root {
  --bg: #0B0B0E;
  --surface: #141418;
  --surface-2: #1B1B21;
  --border: #26262E;
  --fg: #F4F4F5;
  --muted: #8C8C96;
  --accent: #7DD3A8;
  --accent-strong: #5EBF90;
  --accent-fg: #07120D;
  --danger: #F07178;
  --warm: #E8D4B8;
  --lilac: #C7B8E8;

  /* Legacy aliases kept until deprecated components are removed */
  --background: var(--bg);
  --foreground: var(--fg);
  --accent-foreground: var(--accent-fg);
  --overlay-1: color-mix(in srgb, var(--fg) 5%, transparent);
  --overlay-2: color-mix(in srgb, var(--fg) 10%, transparent);
  --overlay-3: color-mix(in srgb, var(--fg) 6%, transparent);
}

html.light {
  --bg: #F5F1EA;
  --surface: #FBF8F2;
  --surface-2: #EFEAE0;
  --border: #E0D9CB;
  --fg: #1A1914;
  --muted: #6B6658;
  --accent: #3C9469;
  --accent-strong: #2E7A54;
  --accent-fg: #FBF8F2;
  --danger: #C44545;
  --warm: #8F6A3E;
  --lilac: #6A5A8A;

  --background: var(--bg);
  --foreground: var(--fg);
  --accent-foreground: var(--accent-fg);
  --overlay-1: color-mix(in srgb, var(--fg) 5%, transparent);
  --overlay-2: color-mix(in srgb, var(--fg) 10%, transparent);
  --overlay-3: color-mix(in srgb, var(--fg) 6%, transparent);
}

@theme inline {
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-surface-2: var(--surface-2);
  --color-border: var(--border);
  --color-fg: var(--fg);
  --color-muted: var(--muted);
  --color-accent: var(--accent);
  --color-accent-strong: var(--accent-strong);
  --color-accent-fg: var(--accent-fg);
  --color-danger: var(--danger);
  --color-warm: var(--warm);
  --color-lilac: var(--lilac);

  /* Legacy aliases */
  --color-background: var(--bg);
  --color-foreground: var(--fg);

  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
  --font-serif: var(--font-instrument-serif);
}

html,
body {
  background-color: var(--bg);
  color: var(--fg);
}

body {
  font-family: var(--font-geist-sans), system-ui, -apple-system, BlinkMacSystemFont,
    "Segoe UI", sans-serif;
  font-feature-settings: "cv02", "cv03", "cv04", "cv11", "ss01";
  -webkit-font-smoothing: antialiased;
}

.font-serif {
  font-family: var(--font-instrument-serif), Georgia, serif;
}

.font-mono {
  font-family: var(--font-geist-mono), ui-monospace, monospace;
}

* {
  border-color: var(--border);
}

::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--fg) 12%, transparent);
  border-radius: 9999px;
}
::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--fg) 22%, transparent);
}

::selection {
  background: color-mix(in srgb, var(--accent) 35%, transparent);
  color: var(--fg);
}

/* Keyboard chip */
.kbd {
  font-family: var(--font-geist-mono), monospace;
  font-size: 10px;
  padding: 2px 5px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-2);
  color: var(--muted);
}

/* Animations (from mock) */
@keyframes fadein {
  from { opacity: 0; transform: translateY(4px); }
  to   { opacity: 1; transform: translateY(0); }
}
.animate-in { animation: fadein .22s ease-out both; }

@keyframes modalIn {
  from { opacity: 0; transform: translateY(8px) scale(0.98); }
  to   { opacity: 1; transform: translateY(0) scale(1); }
}
.modal-in { animation: modalIn .28s cubic-bezier(.2,.8,.2,1) both; }

@keyframes pulseDot {
  0%, 100% { opacity: .4; }
  50%      { opacity: 1; }
}
.pulse-dot { animation: pulseDot 1.4s ease-in-out infinite; }

/* Waveform bars */
.waveform-bar { fill: color-mix(in srgb, var(--accent) 85%, transparent); }
.waveform-bar.past   { fill: var(--accent); }
.waveform-bar.future { fill: color-mix(in srgb, var(--accent) 22%, transparent); }

/* Glass panels — legacy alias preserved until slice 2 lands */
@layer utilities {
  .glass-panel {
    background: color-mix(in srgb, var(--surface) 60%, transparent);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    border: 1px solid color-mix(in srgb, var(--border) 50%, transparent);
  }
}
```

- [ ] **Step 2: Build**

Run: `cd web && npm run build`
Expected: no CSS errors in the output.

- [ ] **Step 3: Commit**

```bash
git add web/app/globals.css
git commit -m "slice1: rewrite globals.css with new tokens + light/dark palettes"
```

### Task 1.6: Add `Instrument Serif` font import to root layout

**Files:**
- Modify: `web/app/layout.tsx`

- [ ] **Step 1: Inspect current layout**

Run: `cat web/app/layout.tsx`
Expected: current root layout using `next/font/google` for Geist Sans + Mono.

- [ ] **Step 2: Add `Instrument_Serif`**

Add next to the existing `Geist` and `Geist_Mono` imports at the top of `web/app/layout.tsx`:

```ts
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";

const geistSans = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
});
```

And add `${instrumentSerif.variable}` into the `<html>` className list:

```tsx
<html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable}`}>
```

- [ ] **Step 3: Build**

Run: `cd web && npm run build`
Expected: font download succeeds; no errors.

- [ ] **Step 4: Commit**

```bash
git add web/app/layout.tsx
git commit -m "slice1: add Instrument Serif font variable"
```

### Task 1.7: Shell layout — read prefs, set html data-\* attrs, anti-flash

**Files:**
- Modify: `web/app/(app)/layout.tsx`
- Create: `web/components/shell/preferences-provider.tsx`

- [ ] **Step 1: Write the PreferencesProvider client island**

```tsx
// web/components/shell/preferences-provider.tsx
"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Preferences, PreferencesPartial } from "@/lib/prefs";
import { applyAccent } from "@/lib/accents";

type Ctx = {
  prefs: Preferences;
  patch: (p: PreferencesPartial) => Promise<void>;
};

const PreferencesContext = createContext<Ctx | null>(null);

export function usePreferences(): Ctx {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used inside PreferencesProvider");
  return ctx;
}

export function PreferencesProvider({
  initial,
  children,
}: {
  initial: Preferences;
  children: React.ReactNode;
}) {
  const [prefs, setPrefs] = useState<Preferences>(initial);

  // Apply runtime token effects whenever prefs change.
  useEffect(() => {
    const isLight = resolveIsLight(prefs.theme);
    const root = document.documentElement;
    root.classList.toggle("light", isLight);
    root.dataset.theme = prefs.theme;
    root.dataset.accent = prefs.accent;
    root.dataset.density = prefs.density;
    applyAccent(prefs.accent, isLight);
  }, [prefs.theme, prefs.accent, prefs.density]);

  // Cross-tab sync via BroadcastChannel.
  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel("scribe-prefs");
    ch.onmessage = (e: MessageEvent<Preferences>) => {
      if (e.data && typeof e.data === "object") setPrefs(e.data);
    };
    return () => ch.close();
  }, []);

  // React to OS theme changes when theme === "system".
  useEffect(() => {
    if (prefs.theme !== "system" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const handler = () => setPrefs((p) => ({ ...p })); // re-run effect above
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [prefs.theme]);

  const patch = useCallback(async (p: PreferencesPartial) => {
    // Optimistic local apply (instant feedback).
    const optimistic: Preferences = { ...prefs, ...p };
    setPrefs(optimistic);

    try {
      const res = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { preferences: Preferences };
      setPrefs(data.preferences);
      // Broadcast to other tabs.
      try {
        new BroadcastChannel("scribe-prefs").postMessage(data.preferences);
      } catch {}
    } catch (e) {
      // Revert on failure.
      setPrefs(prefs);
      throw e;
    }
  }, [prefs]);

  return (
    <PreferencesContext.Provider value={{ prefs, patch }}>
      {children}
    </PreferencesContext.Provider>
  );
}

function resolveIsLight(theme: "dark" | "light" | "system"): boolean {
  if (theme === "light") return true;
  if (theme === "dark") return false;
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: light)").matches;
}
```

- [ ] **Step 2: Rewrite the `(app)` layout**

Replace `web/app/(app)/layout.tsx` contents:

```tsx
// web/app/(app)/layout.tsx
import { getCurrentUser } from "@/lib/auth";
import { getPreferences } from "@/lib/prefs";
import { accentStyleBlock } from "@/lib/accents";
import { PreferencesProvider } from "@/components/shell/preferences-provider";
import { Sidebar } from "@/components/shell/sidebar";
import { prisma } from "@/lib/prisma";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const [prefs, folders] = await Promise.all([
    getPreferences(user.id),
    prisma.folder.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        _count: { select: { transcripts: true } },
      },
    }),
  ]);

  // SSR accent vars — prevents first-paint flicker before the client island runs.
  const isLight = prefs.theme === "light";
  const styleTag = accentStyleBlock(prefs.accent, isLight);

  const transcriptCount = await prisma.transcript.count({ where: { userId: user.id } });

  return (
    <PreferencesProvider initial={prefs}>
      <style dangerouslySetInnerHTML={{ __html: styleTag }} />
      <div
        className="flex h-screen w-screen overflow-hidden"
        style={{ background: "var(--bg)" }}
      >
        <Sidebar
          user={{ id: user.id, name: user.name, email: user.email, image: user.image }}
          folders={folders.map((f) => ({ id: f.id, name: f.name, count: f._count.transcripts }))}
          transcriptCount={transcriptCount}
        />
        <main className="flex-1 min-w-0 flex flex-col">{children}</main>
      </div>
    </PreferencesProvider>
  );
}
```

- [ ] **Step 3: Anti-flash script in root layout**

Inside `web/app/layout.tsx`, just before `</head>` (inside the root `<html>`), add a small script that flips `html.light` based on stored preference **and** `prefers-color-scheme`. This runs pre-hydration.

```tsx
<head>
  {/* existing head content */}
  <script
    dangerouslySetInnerHTML={{
      __html: `(function(){try{var t=document.cookie.match(/scribe_theme=(\\w+)/);var v=t?t[1]:'system';var isLight=v==='light'||(v==='system'&&window.matchMedia('(prefers-color-scheme: light)').matches);if(isLight)document.documentElement.classList.add('light');}catch(e){}})();`,
    }}
  />
</head>
```

Note: the cookie `scribe_theme` is set on every PATCH to preferences (Task 1.3 does not set it yet — add in Step 4 below).

- [ ] **Step 4: Set `scribe_theme` cookie on PATCH**

Modify `web/app/api/preferences/route.ts` PATCH handler to set a cookie after a successful write:

```ts
// At top:
import { cookies } from "next/headers";

// After `const next = await setPreferences(...)`:
(await cookies()).set("scribe_theme", next.theme, {
  httpOnly: false,
  sameSite: "lax",
  maxAge: 60 * 60 * 24 * 365,
  path: "/",
});
```

- [ ] **Step 5: Verify build**

Run: `cd web && npm run build`
Expected: green.

- [ ] **Step 6: Manual QA**

1. Toggle `html.classList.toggle('light')` in DevTools on the live `/library` page — accent and tokens swap without reload.
2. Reload the page — theme survives.
3. Open a second tab — it reflects same theme.

- [ ] **Step 7: Commit**

```bash
git add web/app/layout.tsx web/app/\(app\)/layout.tsx web/components/shell/preferences-provider.tsx web/app/api/preferences/route.ts
git commit -m "slice1: shell layout reads prefs, applies tokens SSR + client"
```

### Task 1.8: `ScribeMark` SVG logo

**Files:**
- Create: `web/components/shell/scribe-mark.tsx`

Ports `ScribeMark` from `.design-ref/.../project/src/icons.jsx` (lines 28–42).

- [ ] **Step 1: Create the component**

```tsx
// web/components/shell/scribe-mark.tsx
export function ScribeMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <defs>
        <linearGradient id="scribe-mark-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent-strong)" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#scribe-mark-gradient)" opacity="0.18" />
      <path d="M10 20 Q12 14 14 20 T18 20 T22 20" stroke="url(#scribe-mark-gradient)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <circle cx="24" cy="10" r="2" fill="url(#scribe-mark-gradient)" />
    </svg>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/shell/scribe-mark.tsx
git commit -m "slice1: add ScribeMark SVG logo"
```

### Task 1.9: Theme tabs (Dark/Light/System)

**Files:**
- Create: `web/components/shell/theme-tabs.tsx`

Ports `ThemeTab` from `.design-ref/.../project/src/shell.jsx` (lines 119–133).

- [ ] **Step 1: Create component**

```tsx
// web/components/shell/theme-tabs.tsx
"use client";

import { Moon, Sun, Monitor } from "lucide-react";
import { usePreferences } from "./preferences-provider";

export function ThemeTabs() {
  const { prefs, patch } = usePreferences();
  const themes = [
    { id: "dark" as const,   Icon: Moon,    label: "Dark" },
    { id: "light" as const,  Icon: Sun,     label: "Light" },
    { id: "system" as const, Icon: Monitor, label: "System" },
  ];
  return (
    <div
      className="p-1 flex rounded-xl"
      style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
    >
      {themes.map(({ id, Icon, label }) => (
        <button
          key={id}
          type="button"
          onClick={() => { patch({ theme: id }).catch(() => {}); }}
          className="flex-1 h-7 flex items-center justify-center rounded-lg transition-all"
          style={{
            background: prefs.theme === id ? "var(--surface)" : "transparent",
            color: prefs.theme === id ? "var(--accent)" : "var(--muted)",
            boxShadow: prefs.theme === id ? "0 1px 3px rgba(0,0,0,0.15)" : "none",
          }}
          aria-label={label}
          title={label}
        >
          <Icon size={13} />
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/shell/theme-tabs.tsx
git commit -m "slice1: add dark/light/system theme tabs"
```

### Task 1.10: Sidebar — brand, folders, settings, user

**Files:**
- Create: `web/components/shell/sidebar.tsx`
- Delete: `web/components/sidebar.tsx` (old)

Ports `Sidebar` from `.design-ref/.../project/src/shell.jsx` (lines 4–117).

- [ ] **Step 1: Create new sidebar**

```tsx
// web/components/shell/sidebar.tsx
"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Folder, Library, LogOut, Plus, Settings } from "lucide-react";
import { signOut } from "next-auth/react";
import { ScribeMark } from "./scribe-mark";
import { ThemeTabs } from "./theme-tabs";

type FolderLite = { id: string; name: string; count: number };
type UserLite = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
};

export function Sidebar({
  folders,
  user,
  transcriptCount,
}: {
  folders: FolderLite[];
  user: UserLite;
  transcriptCount: number;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeFolderId = searchParams.get("folderId");
  const isLibrary = pathname === "/library";
  const isSettings = pathname === "/settings";

  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();

  return (
    <aside
      style={{
        width: 232,
        background: "var(--surface)",
        borderRight: "1px solid var(--border)",
      }}
      className="flex h-full flex-col shrink-0"
    >
      {/* Brand */}
      <Link href="/library" className="flex items-center gap-2.5 px-5 py-5">
        <ScribeMark size={26} />
        <span className="font-serif text-[22px] tracking-tight" style={{ color: "var(--fg)" }}>
          Scribe
        </span>
      </Link>

      {/* Library nav */}
      <nav className="px-3 mt-1">
        <Link
          href="/library"
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors"
          style={{
            color: isLibrary && !activeFolderId ? "var(--fg)" : "var(--muted)",
            background: isLibrary && !activeFolderId ? "var(--surface-2)" : "transparent",
          }}
        >
          <Library size={15} />
          Library
          <span
            className="ml-auto font-mono text-[10px] px-1.5 py-0.5 rounded"
            style={{
              background: "var(--surface-2)",
              color: "var(--muted)",
              border: "1px solid var(--border)",
            }}
          >
            {transcriptCount}
          </span>
        </Link>
      </nav>

      {/* Folders */}
      <div className="mt-5 px-5 flex items-center justify-between">
        <span
          className="text-[10px] font-semibold uppercase tracking-[0.14em]"
          style={{ color: "var(--muted)" }}
        >
          Folders
        </span>
        <Link
          href="/library?newFolder=1"
          className="h-5 w-5 flex items-center justify-center rounded hover:bg-[var(--surface-2)] transition-colors"
          style={{ color: "var(--muted)" }}
          title="New folder"
        >
          <Plus size={13} />
        </Link>
      </div>
      <div className="px-3 mt-1.5 space-y-0.5 max-h-[40vh] overflow-y-auto">
        {folders.map((f) => (
          <Link
            key={f.id}
            href={`/library?folderId=${f.id}`}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] transition-colors hover:bg-[var(--surface-2)]"
            style={{
              color: activeFolderId === f.id ? "var(--fg)" : "var(--muted)",
              background: activeFolderId === f.id ? "var(--surface-2)" : "transparent",
            }}
          >
            <Folder size={14} />
            <span className="truncate">{f.name}</span>
            <span
              className="ml-auto text-[11px] font-mono"
              style={{ color: "var(--muted)", opacity: 0.7 }}
            >
              {f.count || ""}
            </span>
          </Link>
        ))}
      </div>

      <div className="flex-1" />

      {/* Settings + theme */}
      <div className="px-3 pb-3">
        <Link
          href="/settings"
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors hover:bg-[var(--surface-2)]"
          style={{
            color: isSettings ? "var(--fg)" : "var(--muted)",
            background: isSettings ? "var(--surface-2)" : "transparent",
          }}
        >
          <Settings size={14} />
          Settings
        </Link>
        <div className="mt-2">
          <ThemeTabs />
        </div>
      </div>

      {/* User card */}
      <div
        className="px-4 py-3 flex items-center gap-2.5"
        style={{ borderTop: "1px solid var(--border)" }}
      >
        <div
          className="h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 overflow-hidden"
          style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
        >
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.image} alt="" className="h-full w-full object-cover" />
          ) : (
            initial
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div
            className="text-[12px] font-semibold truncate"
            style={{ color: "var(--fg)" }}
          >
            {user.name || user.email || "—"}
          </div>
          <div
            className="text-[10px] truncate font-mono"
            style={{ color: "var(--muted)" }}
          >
            {user.email ? truncateEmail(user.email) : ""}
          </div>
        </div>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          title="Sign out"
        >
          <LogOut size={13} />
        </button>
      </div>
    </aside>
  );
}

function truncateEmail(e: string): string {
  if (e.length <= 20) return e;
  const at = e.indexOf("@");
  if (at < 0) return e.slice(0, 17) + "…";
  const user = e.slice(0, at);
  return `${user.slice(0, 14)}…`;
}
```

- [ ] **Step 2: Delete old sidebar**

Run: `git rm web/components/sidebar.tsx`

- [ ] **Step 3: Check there are no remaining imports of the old sidebar**

Run (from repo root): `grep -rn '"@/components/sidebar"' web/ || echo "OK: no references"`
Expected: `OK: no references`

- [ ] **Step 4: Build**

Run: `cd web && npm run build`
Expected: green.

- [ ] **Step 5: Manual QA**

1. `/library` — Library item highlighted, count matches DB.
2. Click folder name in sidebar → `/library?folderId=…` loads.
3. Click Settings → `/settings` loads, Settings item highlighted.
4. Theme tab click → accent/theme swap immediately.
5. Sign-out works.

- [ ] **Step 6: Commit**

```bash
git add -A web/components/shell/sidebar.tsx web/components/sidebar.tsx
git commit -m "slice1: new sidebar with folders + theme tabs"
```

### Task 1.11: Hand-rolled `ui/dialog.tsx` primitive

**Files:**
- Create: `web/components/ui/dialog.tsx`

Used by new-modal (slice 2), export modal restyle (slice 3), danger-zone confirm (slice 6).

- [ ] **Step 1: Create primitive**

```tsx
// web/components/ui/dialog.tsx
"use client";

import { useEffect, useRef } from "react";

export function Dialog({
  open,
  onClose,
  children,
  labelledBy,
  maxWidth = 560,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  labelledBy?: string;
  maxWidth?: number;
}) {
  const contentRef = useRef<HTMLDivElement>(null);

  // Escape key closes.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Focus trap: auto-focus first focusable on open.
  useEffect(() => {
    if (!open || !contentRef.current) return;
    const focusables = contentRef.current.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
    );
    focusables[0]?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{
        background: "color-mix(in srgb, var(--bg) 70%, transparent)",
        backdropFilter: "blur(8px)",
      }}
      onClick={onClose}
    >
      <div
        ref={contentRef}
        onClick={(e) => e.stopPropagation()}
        className="modal-in relative w-full rounded-2xl overflow-hidden"
        style={{
          maxWidth,
          background: "var(--surface)",
          border: "1px solid var(--border)",
          boxShadow:
            "0 30px 80px -20px rgba(0,0,0,0.5), 0 0 0 1px color-mix(in srgb, var(--fg) 3%, transparent)",
        }}
      >
        {children}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `cd web && npx tsc --noEmit`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add web/components/ui/dialog.tsx
git commit -m "slice1: add hand-rolled Dialog primitive"
```

### Task 1.12: Hand-rolled `ui/popover.tsx` primitive

**Files:**
- Create: `web/components/ui/popover.tsx`

Used by export-popover (slice 3), language-popover (slice 2), overflow menu, speed control.

- [ ] **Step 1: Create primitive**

```tsx
// web/components/ui/popover.tsx
"use client";

import { useEffect, useRef, useState } from "react";

type PopoverProps = {
  trigger: (opts: { open: boolean; toggle: () => void }) => React.ReactNode;
  content: (opts: { close: () => void }) => React.ReactNode;
  /** Position relative to the trigger. */
  placement?: "bottom-end" | "bottom-start" | "top-end" | "top-start";
};

export function Popover({ trigger, content, placement = "bottom-end" }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Click-outside to close.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const pos: React.CSSProperties =
    placement === "bottom-end" ? { right: 0, top: "100%", marginTop: 6 } :
    placement === "bottom-start" ? { left: 0, top: "100%", marginTop: 6 } :
    placement === "top-end" ? { right: 0, bottom: "100%", marginBottom: 6 } :
    { left: 0, bottom: "100%", marginBottom: 6 };

  return (
    <div ref={ref} className="relative inline-block">
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open ? (
        <div
          className="absolute z-40 animate-in"
          style={{
            ...pos,
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
          }}
        >
          {content({ close: () => setOpen(false) })}
        </div>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 2: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/ui/popover.tsx
git commit -m "slice1: add hand-rolled Popover primitive"
```

### Task 1.13: Hand-rolled `ui/tabs.tsx` primitive

**Files:**
- Create: `web/components/ui/tabs.tsx`

Used by: detail tab rail (slice 3), summary sub-tabs (slice 4), transcript tri-mode (slice 5). Thin wrapper — controlled state only.

- [ ] **Step 1: Create primitive**

```tsx
// web/components/ui/tabs.tsx
"use client";

export type TabItem<T extends string> = {
  id: T;
  label: React.ReactNode;
  count?: number;
  icon?: React.ReactNode;
  sub?: string;
  disabled?: boolean;
};

export function Tabs<T extends string>({
  items,
  active,
  onChange,
  variant = "underline",
}: {
  items: TabItem<T>[];
  active: T;
  onChange: (id: T) => void;
  variant?: "underline" | "segment" | "segment-sub";
}) {
  if (variant === "segment" || variant === "segment-sub") {
    return (
      <div
        className="inline-flex p-0.5 rounded-lg"
        style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
      >
        {items.map((t) => {
          const isActive = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              disabled={t.disabled}
              onClick={() => !t.disabled && onChange(t.id)}
              className="h-8 px-3 rounded-md text-[12.5px] font-medium transition-all flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
              style={{
                background: isActive ? "var(--surface-2)" : "transparent",
                color: isActive ? "var(--fg)" : "var(--muted)",
              }}
            >
              {t.icon}
              {t.label}
              {variant === "segment-sub" && t.sub ? (
                <span
                  className="font-mono text-[9.5px] px-1 py-0.5 rounded"
                  style={{
                    background: isActive
                      ? "color-mix(in srgb, var(--accent) 15%, transparent)"
                      : "transparent",
                    color: isActive ? "var(--accent)" : "var(--muted)",
                  }}
                >
                  {t.sub}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    );
  }

  // Underline variant — used by Detail tab rail.
  return (
    <div
      className="flex items-center gap-1"
      style={{ borderBottom: "1px solid var(--border)" }}
    >
      {items.map((t) => {
        const isActive = active === t.id;
        return (
          <button
            key={t.id}
            type="button"
            disabled={t.disabled}
            onClick={() => !t.disabled && onChange(t.id)}
            className="relative flex items-center gap-1.5 h-10 px-4 text-[13px] font-medium transition-colors disabled:opacity-40"
            style={{ color: isActive ? "var(--fg)" : "var(--muted)" }}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined ? (
              <span
                className="font-mono text-[10px] px-1 py-0.5 rounded"
                style={{
                  background: isActive
                    ? "color-mix(in srgb, var(--accent) 14%, transparent)"
                    : "var(--surface-2)",
                  color: isActive ? "var(--accent)" : "var(--muted)",
                }}
              >
                {t.count}
              </span>
            ) : null}
            {isActive ? (
              <span
                className="absolute left-0 right-0 bottom-[-1px] h-[2px] rounded-t"
                style={{ background: "var(--accent)" }}
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/ui/tabs.tsx
git commit -m "slice1: add hand-rolled Tabs primitive (underline + segment + segment-sub)"
```

### Task 1.14: Hand-rolled `ui/toggle.tsx`, `ui/tooltip.tsx`, `ui/separator.tsx`

**Files:**
- Create: `web/components/ui/toggle.tsx`, `web/components/ui/tooltip.tsx`, `web/components/ui/separator.tsx`

- [ ] **Step 1: Toggle**

```tsx
// web/components/ui/toggle.tsx
"use client";

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className="relative h-5 w-9 rounded-full transition-colors shrink-0 disabled:opacity-40"
      style={{
        background: checked ? "var(--accent)" : "var(--surface-2)",
        border: "1px solid var(--border)",
      }}
    >
      <span
        className="absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-all"
        style={{
          left: checked ? "calc(100% - 18px)" : 2,
          boxShadow: "0 1px 2px rgba(0,0,0,0.25)",
        }}
      />
    </button>
  );
}
```

- [ ] **Step 2: Tooltip**

```tsx
// web/components/ui/tooltip.tsx
"use client";

import { useState } from "react";

export function Tooltip({
  label,
  children,
  side = "bottom",
}: {
  label: string;
  children: React.ReactElement;
  side?: "top" | "bottom";
}) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open ? (
        <span
          role="tooltip"
          className="absolute left-1/2 -translate-x-1/2 px-2 py-1 text-[11px] font-medium rounded pointer-events-none whitespace-nowrap z-50"
          style={{
            background: "var(--surface-2)",
            color: "var(--fg)",
            border: "1px solid var(--border)",
            top: side === "bottom" ? "calc(100% + 6px)" : "auto",
            bottom: side === "top" ? "calc(100% + 6px)" : "auto",
          }}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
```

- [ ] **Step 3: Separator**

```tsx
// web/components/ui/separator.tsx
export function Separator({
  orientation = "horizontal",
  className = "",
}: {
  orientation?: "horizontal" | "vertical";
  className?: string;
}) {
  return (
    <span
      className={className}
      style={{
        display: "block",
        background: "var(--border)",
        width: orientation === "vertical" ? 1 : "100%",
        height: orientation === "vertical" ? "100%" : 1,
      }}
      aria-hidden="true"
    />
  );
}
```

- [ ] **Step 4: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/ui/toggle.tsx web/components/ui/tooltip.tsx web/components/ui/separator.tsx
git commit -m "slice1: add Toggle, Tooltip, Separator primitives"
```

### Task 1.15: Hand-rolled `ui/dropdown.tsx` primitive

**Files:**
- Create: `web/components/ui/dropdown.tsx`

Thin wrapper over `Popover` with menu-item conventions.

- [ ] **Step 1: Create**

```tsx
// web/components/ui/dropdown.tsx
"use client";

import { Popover } from "./popover";

export type DropdownItem = {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
};

export function Dropdown({
  trigger,
  items,
  width = 200,
}: {
  trigger: (opts: { open: boolean; toggle: () => void }) => React.ReactNode;
  items: DropdownItem[];
  width?: number;
}) {
  return (
    <Popover
      trigger={trigger}
      content={({ close }) => (
        <div className="p-1" style={{ width }}>
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => { it.onClick(); close(); }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] transition-colors hover:bg-[var(--surface-2)]"
              style={{ color: it.danger ? "var(--danger)" : "var(--fg)" }}
            >
              {it.icon ? (
                <span style={{ color: it.danger ? "var(--danger)" : "var(--muted)" }}>
                  {it.icon}
                </span>
              ) : null}
              <span>{it.label}</span>
            </button>
          ))}
        </div>
      )}
    />
  );
}
```

- [ ] **Step 2: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/ui/dropdown.tsx
git commit -m "slice1: add Dropdown primitive"
```

### Task 1.16: Settings page skeleton — Appearance section only

**Files:**
- Modify: `web/app/(app)/settings/page.tsx`
- Create: `web/components/settings/appearance-section.tsx`
- Create: `web/components/settings/accent-picker.tsx`
- Create: `web/components/settings/density-toggle.tsx`
- Create: `web/components/settings/profile-section.tsx`
- Create: `web/components/settings/section.tsx`

Ports `Section` / `Row` / `ToggleRow` / `AccentRadio` from `.design-ref/.../project/src/settings.jsx`.

- [ ] **Step 1: Base `Section` helper**

```tsx
// web/components/settings/section.tsx
export function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-4">
        <h2 className="font-serif text-[22px] leading-tight" style={{ color: "var(--fg)" }}>
          {title}
        </h2>
        {subtitle ? (
          <p className="text-[12.5px] mt-0.5" style={{ color: "var(--muted)" }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      <div
        className="rounded-xl divide-y overflow-hidden"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderColor: "var(--border)",
        }}
      >
        {children}
      </div>
    </section>
  );
}

export function Row({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="px-5 py-4 grid items-start gap-5"
      style={{ gridTemplateColumns: "220px 1fr" }}
    >
      <div className="pt-1">
        <div className="text-[12.5px] font-semibold" style={{ color: "var(--fg)" }}>
          {label}
        </div>
        {help ? (
          <div className="text-[11.5px] mt-0.5 leading-snug" style={{ color: "var(--muted)" }}>
            {help}
          </div>
        ) : null}
      </div>
      <div>{children}</div>
    </div>
  );
}
```

- [ ] **Step 2: AccentPicker**

```tsx
// web/components/settings/accent-picker.tsx
"use client";

import { Check, RotateCcw } from "lucide-react";
import { usePreferences } from "@/components/shell/preferences-provider";
import { ACCENT_META, ACCENTS } from "@/lib/accents";
import type { AccentName } from "@/lib/accents";

export function AccentPicker() {
  const { prefs, patch } = usePreferences();
  const isLight = prefs.theme === "light";

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {ACCENT_META.map((m) => (
          <AccentRadio
            key={m.id}
            active={prefs.accent === m.id}
            onClick={() => { patch({ accent: m.id }).catch(() => {}); }}
            meta={m}
            swatch={ACCENTS[m.id]}
            isLight={isLight}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={() => { patch({ accent: "mint" }).catch(() => {}); }}
        className="text-[11.5px] flex items-center gap-1 hover:underline"
        style={{ color: "var(--muted)" }}
      >
        <RotateCcw size={10} />
        Reset to default (Mint)
      </button>
    </div>
  );
}

function AccentRadio({
  active,
  onClick,
  meta,
  swatch,
  isLight,
}: {
  active: boolean;
  onClick: () => void;
  meta: { id: AccentName; label: string; note: string };
  swatch: typeof ACCENTS["mint"];
  isLight: boolean;
}) {
  const color = isLight ? swatch.light : swatch.accent;
  const checkFg = isLight ? swatch.lightFg : swatch.fg;
  return (
    <button
      type="button"
      onClick={onClick}
      className="text-left p-3 rounded-xl transition-all relative"
      style={{
        background: active
          ? "color-mix(in srgb, var(--accent) 8%, var(--surface))"
          : "var(--surface)",
        border: active
          ? "1px solid color-mix(in srgb, var(--accent) 55%, transparent)"
          : "1px solid var(--border)",
        boxShadow: active
          ? "0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent)"
          : "none",
      }}
    >
      <div className="flex items-center gap-2.5">
        <div className="relative">
          <span
            className="block h-6 w-6 rounded-full"
            style={{ background: color, boxShadow: "0 1px 2px rgba(0,0,0,0.2)" }}
          />
          {active ? (
            <span
              className="absolute inset-0 flex items-center justify-center"
              style={{ color: checkFg }}
            >
              <Check size={12} strokeWidth={3} />
            </span>
          ) : null}
        </div>
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold" style={{ color: "var(--fg)" }}>
            {meta.label}
            {meta.id === "mint" ? (
              <span
                className="ml-1.5 font-mono text-[8.5px] uppercase tracking-wider px-1 py-0.5 rounded"
                style={{
                  background: "color-mix(in srgb, var(--accent) 18%, transparent)",
                  color: "var(--accent)",
                }}
              >
                Default
              </span>
            ) : null}
          </div>
          <div
            className="text-[10.5px] leading-tight mt-0.5 truncate"
            style={{ color: "var(--muted)" }}
          >
            {meta.note}
          </div>
        </div>
      </div>
    </button>
  );
}
```

- [ ] **Step 3: DensityToggle**

```tsx
// web/components/settings/density-toggle.tsx
"use client";

import { usePreferences } from "@/components/shell/preferences-provider";

export function DensityToggle() {
  const { prefs, patch } = usePreferences();
  const options: ("compact" | "comfortable")[] = ["compact", "comfortable"];
  return (
    <div
      className="flex p-0.5 rounded-lg w-fit"
      style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
    >
      {options.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => { patch({ density: t }).catch(() => {}); }}
          className="h-8 px-3 rounded-md text-[12px] font-semibold capitalize transition-all"
          style={{
            background: prefs.density === t ? "var(--surface)" : "transparent",
            color: prefs.density === t ? "var(--fg)" : "var(--muted)",
          }}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: ProfileSection**

```tsx
// web/components/settings/profile-section.tsx
import { UserAvatar } from "@/components/auth/user-avatar";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { Row, Section } from "./section";

export function ProfileSection({
  name,
  email,
  image,
}: {
  name: string | null;
  email: string | null;
  image: string | null;
}) {
  const initial = (name || email || "?").trim().charAt(0).toUpperCase();
  return (
    <Section title="Profile">
      <Row label="You">
        <div className="flex items-center gap-4">
          <UserAvatar image={image} initial={initial} className="h-14 w-14 text-lg" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold" style={{ color: "var(--fg)" }}>
              {name || "—"}
            </div>
            <div className="truncate text-xs" style={{ color: "var(--muted)" }}>
              {email || "—"}
            </div>
          </div>
          <SignOutButton />
        </div>
      </Row>
    </Section>
  );
}
```

- [ ] **Step 5: AppearanceSection**

```tsx
// web/components/settings/appearance-section.tsx
"use client";

import { Moon, Sun, Monitor } from "lucide-react";
import { usePreferences } from "@/components/shell/preferences-provider";
import { Row, Section } from "./section";
import { AccentPicker } from "./accent-picker";
import { DensityToggle } from "./density-toggle";

export function AppearanceSection() {
  const { prefs, patch } = usePreferences();
  const themes = [
    { id: "dark" as const,   Icon: Moon,    label: "Dark" },
    { id: "light" as const,  Icon: Sun,     label: "Light" },
    { id: "system" as const, Icon: Monitor, label: "System" },
  ];
  return (
    <Section title="Appearance" subtitle="How Scribe looks across the app.">
      <Row label="Accent color" help="Used for buttons, highlights, waveforms and links.">
        <AccentPicker />
      </Row>
      <Row label="Theme" help="Light uses a warm cream background; dark is graphite.">
        <div
          className="flex p-0.5 rounded-lg w-fit"
          style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
        >
          {themes.map(({ id, Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => { patch({ theme: id }).catch(() => {}); }}
              className="h-8 px-3 rounded-md text-[12px] font-semibold flex items-center gap-1.5 transition-all"
              style={{
                background: prefs.theme === id ? "var(--surface)" : "transparent",
                color: prefs.theme === id ? "var(--fg)" : "var(--muted)",
              }}
            >
              <Icon size={12} />
              {label}
            </button>
          ))}
        </div>
      </Row>
      <Row
        label="Density"
        help="Compact fits more on screen; comfortable adds breathing room. (Visual effect lands in a follow-up slice.)"
      >
        <DensityToggle />
      </Row>
    </Section>
  );
}
```

- [ ] **Step 6: Settings page rewrite (skeleton)**

```tsx
// web/app/(app)/settings/page.tsx
import { getCurrentUser } from "@/lib/auth";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { ProfileSection } from "@/components/settings/profile-section";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  return (
    <div className="flex flex-1 flex-col" style={{ background: "var(--bg)" }}>
      <header className="px-8 pt-7 pb-2">
        <div
          className="text-[12px] font-semibold uppercase tracking-[0.14em]"
          style={{ color: "var(--muted)" }}
        >
          Preferences
        </div>
        <h1
          className="font-serif text-[34px] leading-tight tracking-tight mt-1"
          style={{ color: "var(--fg)" }}
        >
          Settings
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-8 pb-12">
        <div className="max-w-[760px] space-y-8 pt-6">
          <AppearanceSection />
          <ProfileSection name={user.name} email={user.email} image={user.image} />
          {/* Defaults + Account + Danger zone arrive in slice 6 */}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Build**

Run: `cd web && npm run build`
Expected: green.

- [ ] **Step 8: Manual QA**

1. `/settings` renders Appearance + Profile sections.
2. Pick each of the 6 accents → sidebar + header + buttons reflect instantly.
3. Theme toggle dark/light/system works; light theme shows cream bg.
4. Density toggle changes visually (pill selected state) even though no visual branches exist yet.
5. Reload page — prefs persist.

- [ ] **Step 9: Commit**

```bash
git add web/app/\(app\)/settings/page.tsx web/components/settings
git commit -m "slice1: Settings skeleton — Appearance + Profile sections"
```

### Task 1.17: Slice 1 smoke + regression pass

**Files:** none — verification only.

- [ ] **Step 1: Full build**

```bash
cd web && npm run lint && npx tsc --noEmit && npm run build
```

Expected: all green.

- [ ] **Step 2: Dev-run smoke**

Start both processes: `npm run dev` from repo root.

Check:
- `GET /api/preferences` returns JSON (session required).
- `/library` renders with new sidebar.
- `/settings` renders Appearance + Profile.
- Change accent, reload, second tab sees it.

- [ ] **Step 3: Slice 1 commit marker**

```bash
git commit --allow-empty -m "slice1: foundation complete"
```

---

## Slice 2 — Library + New-modal

**Dependencies:** slice 1. **Blocks:** slices 3–6 (UI-only surfaces depend on the shell layout from slice 1, but nothing within slice 2 blocks slice 3).

**Exit criteria (from spec §3):**
- Table ↔ Cards segmented toggle persists in URL (`?view=table|cards`).
- MiniWave renders seeded synthetic waveforms.
- Selection action bar appears on first row select; clears on Esc.
- New-modal model cards disable `Translate to EN` for Parakeet and `Diarize` for Scribe Turbo.
- `N` hotkey opens New; `Esc` closes.
- No regression on upload / YouTube ingest.

### Task 2.1: Add Scribe Turbo stub to ASR catalog

**Files:**
- Modify: `web/lib/asr-catalog.ts`

- [ ] **Step 1: Extend the model union and list**

```ts
// At the top of web/lib/asr-catalog.ts — extend the union:
export type AsrModelId =
  | "parakeet-1.1b-rnnt-multilingual"
  | "whisper-large-v3"
  | "scribe-turbo";

// Extend AsrModel type with optional fields used by the new modal:
export type AsrModel = {
  id: AsrModelId;
  label: string;
  short: string;           // NEW: short display name used in model cards
  tagline: string;         // NEW: one-liner shown under the name
  description: string;
  supportsWordTimestamps: boolean;
  supportsDiarization: boolean;
  supportsTranslate: boolean;
  languages: string[];
  speed: 1 | 2 | 3 | 4 | 5;   // NEW: 5-dot meter
  quality: 1 | 2 | 3 | 4 | 5; // NEW: 5-dot meter
  badge: "Recommended" | "New" | null;  // NEW
  available: boolean;      // NEW — false = greyed out in UI; UI shouldn't allow selection
  default?: boolean;
};
```

Then extend the `ASR_MODELS` array — replace it with:

```ts
export const ASR_MODELS: AsrModel[] = [
  {
    id: "parakeet-1.1b-rnnt-multilingual",
    label: "Parakeet multilingual",
    short: "Parakeet",
    tagline: "Fast • 25 languages",
    description: "NVIDIA's speedy multilingual model. Best balance of speed & accuracy.",
    supportsWordTimestamps: true,
    supportsDiarization: true,
    supportsTranslate: false,
    speed: 5,
    quality: 4,
    badge: "Recommended",
    available: true,
    languages: [
      "multi",
      "en-US", "es-ES", "fr-FR", "de-DE", "it-IT", "pt-BR", "pt-PT",
      "nl-NL", "pl-PL", "ru-RU", "uk-UA", "cs-CZ", "sk-SK", "sv-SE",
      "da-DK", "nb-NO", "fi-FI", "el-GR", "hu-HU", "ro-RO", "bg-BG",
      "hr-HR", "et-EE", "lv-LV", "lt-LT", "mt-MT",
    ],
    default: true,
  },
  {
    id: "whisper-large-v3",
    label: "Whisper Large v3",
    short: "Whisper",
    tagline: "Accurate • 99 languages",
    description: "OpenAI's flagship. Best accuracy, native translation to English.",
    supportsWordTimestamps: false,
    supportsDiarization: false,
    supportsTranslate: true,
    speed: 3,
    quality: 5,
    badge: null,
    available: true,
    languages: [
      "multi", "en", "es", "fr", "de", "it", "pt", "pl", "nl", "ru",
      "uk", "ja", "ko", "zh", "ar", "hi",
    ],
  },
  {
    id: "scribe-turbo",
    label: "Scribe Turbo",
    short: "Turbo",
    tagline: "Ultra-fast • English",
    description: "English-only, fastest option for meetings and notes. Coming soon.",
    supportsWordTimestamps: true,
    supportsDiarization: false,
    supportsTranslate: false,
    speed: 5,
    quality: 3,
    badge: "New",
    available: false,
    languages: ["en"],
  },
];
```

- [ ] **Step 2: Update `DEFAULT_MODEL_ID` and `getModel` — no change**

(Already filters by `default: true` and falls back to the first entry; not affected.)

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/lib/asr-catalog.ts
git commit -m "slice2: add Scribe Turbo disabled stub to ASR catalog"
```

### Task 2.2: Status badge + mini-waveform

**Files:**
- Rewrite: `web/components/library/status-badge.tsx`
- Rewrite: `web/components/library/mini-waveform.tsx`

Ports `StatusBadge` + `MiniWave` from `.design-ref/.../project/src/library.jsx` (lines 135–177).

- [ ] **Step 1: `status-badge.tsx`**

```tsx
// web/components/library/status-badge.tsx
type Status = "done" | "processing" | "pending" | "failed";

const CONFIG: Record<
  Status,
  { bg: string; color: string; label: string }
> = {
  done:       { bg: "color-mix(in srgb, var(--accent) 16%, transparent)", color: "var(--accent)", label: "DONE" },
  processing: { bg: "color-mix(in srgb, var(--warm) 20%, transparent)",   color: "var(--warm)",   label: "PROCESSING" },
  pending:    { bg: "color-mix(in srgb, var(--warm) 20%, transparent)",   color: "var(--warm)",   label: "PENDING" },
  failed:     { bg: "color-mix(in srgb, var(--danger) 18%, transparent)", color: "var(--danger)", label: "ERROR" },
};

export function StatusBadge({ status }: { status: Status | string }) {
  const s = CONFIG[(status as Status)] ?? CONFIG.done;
  return (
    <span
      className="font-mono text-[9.5px] font-semibold tracking-[0.08em] px-1.5 py-0.5 rounded"
      style={{ background: s.bg, color: s.color }}
    >
      {s.label}
    </span>
  );
}
```

- [ ] **Step 2: `mini-waveform.tsx`**

```tsx
// web/components/library/mini-waveform.tsx
export function MiniWaveform({
  seed = 0,
  width = 48,
  height = 16,
  bars = 18,
  fillMode = false,
}: {
  seed?: number;
  width?: number;
  height?: number;
  bars?: number;
  fillMode?: boolean;
}) {
  const values = Array.from({ length: bars }, (_, i) =>
    0.25 +
    Math.abs(Math.sin((i + seed) * 1.3)) * 0.72 +
    Math.abs(Math.sin((i + seed) * 0.4)) * 0.15,
  );
  const barW = fillMode ? (100 / bars) * 0.55 : 1.6;
  const gap = fillMode ? (100 / bars) * 0.45 : 1.0;
  const step = barW + gap;
  const vb = fillMode ? `0 0 100 ${height}` : `0 0 ${bars * 2.6} ${height}`;
  return (
    <svg
      width={fillMode ? "100%" : width}
      height={height}
      viewBox={vb}
      preserveAspectRatio={fillMode ? "none" : "xMidYMid meet"}
    >
      {values.map((h, i) => {
        const hPx = Math.min(1, h) * (height - 2);
        const x = fillMode ? i * step : i * 2.6;
        const w = fillMode ? barW : 1.6;
        return (
          <rect
            key={i}
            x={x}
            y={(height - hPx) / 2}
            width={w}
            height={hPx}
            rx={Math.min(w / 2, 0.9)}
            fill="var(--accent)"
            opacity={0.6}
          />
        );
      })}
    </svg>
  );
}

/** Deterministic seed from a transcript id — stable across renders. */
export function seedFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h) % 997;
}
```

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/library/status-badge.tsx web/components/library/mini-waveform.tsx
git commit -m "slice2: restyle status badge + synthetic mini-waveform"
```

### Task 2.3: LibraryHeader

**Files:**
- Rewrite: `web/components/library/library-header.tsx`

Ports the `<header>` from `.design-ref/.../project/src/library.jsx` (lines 20–34).

- [ ] **Step 1: Rewrite**

```tsx
// web/components/library/library-header.tsx
import Link from "next/link";

export function LibraryHeader({
  count,
  folderName,
}: {
  count: number;
  folderName: string | null;
}) {
  return (
    <header className="flex items-baseline gap-3 px-8 pt-7 pb-5">
      <h1
        className="font-serif text-[34px] leading-none tracking-tight"
        style={{ color: "var(--fg)" }}
      >
        {folderName ?? "Library"}
      </h1>
      <span className="text-[13px]" style={{ color: "var(--muted)" }}>
        {count} transcript{count === 1 ? "" : "s"}
      </span>
      {folderName ? (
        <Link
          href="/library"
          className="ml-2 text-[12px] px-2 py-1 rounded-md hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
        >
          ← All transcripts
        </Link>
      ) : null}
    </header>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/library/library-header.tsx
git commit -m "slice2: restyle library header"
```

### Task 2.4: LibraryToolbar — search, sort, segmented view, new

**Files:**
- Rewrite: `web/components/library/library-toolbar.tsx`

Ports the toolbar from `.design-ref/.../project/src/library.jsx` (lines 37–70).

- [ ] **Step 1: Rewrite**

```tsx
// web/components/library/library-toolbar.tsx
"use client";

import { ArrowUpDown, CheckSquare, ChevronDown, LayoutGrid, Plus, Search, Table2 } from "lucide-react";
import { useEffect, useRef } from "react";

type View = "cards" | "table";
type Sort = "recent" | "duration";

export function LibraryToolbar({
  query,
  onQueryChange,
  view,
  onViewChange,
  sort,
  onSortChange,
  bulkMode,
  onBulkToggle,
  onNew,
}: {
  query: string;
  onQueryChange: (v: string) => void;
  view: View;
  onViewChange: (v: View) => void;
  sort: Sort;
  onSortChange: (s: Sort) => void;
  bulkMode: boolean;
  onBulkToggle: () => void;
  onNew: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Cmd/Ctrl+K focuses the search input.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="px-8 pb-4 flex items-center gap-2">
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

      <div
        className="flex p-0.5 rounded-lg"
        style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
      >
        <Seg active={view === "table"} onClick={() => onViewChange("table")} icon={<Table2 size={13} />} label="Table" />
        <Seg active={view === "cards"} onClick={() => onViewChange("cards")} icon={<LayoutGrid size={13} />} label="Cards" />
      </div>

      <SortButton sort={sort} onSortChange={onSortChange} />

      <div className="ml-auto flex items-center gap-2">
        <div
          className="flex items-center gap-2 px-3 h-9 rounded-lg transition-all focus-within:ring-2"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            width: 300,
            ["--tw-ring-color" as string]: "color-mix(in srgb, var(--accent) 35%, transparent)",
          } as React.CSSProperties}
        >
          <Search size={13} style={{ color: "var(--muted)" }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search transcripts…"
            className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px]"
            style={{ color: "var(--fg)" }}
          />
          <span className="kbd">⌘K</span>
        </div>

        <NewButton onClick={onNew} />
      </div>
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
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[12.5px] font-medium transition-all"
      style={{
        background: active ? "var(--surface-2)" : "transparent",
        color: active ? "var(--fg)" : "var(--muted)",
      }}
    >
      {icon}
      {label}
    </button>
  );
}

function SortButton({
  sort,
  onSortChange,
}: {
  sort: Sort;
  onSortChange: (s: Sort) => void;
}) {
  const label = sort === "recent" ? "Most recent" : "Longest";
  const next: Sort = sort === "recent" ? "duration" : "recent";
  return (
    <button
      type="button"
      onClick={() => onSortChange(next)}
      className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12.5px] font-medium transition-colors"
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        color: "var(--fg)",
      }}
    >
      <ArrowUpDown size={13} style={{ color: "var(--muted)" }} />
      {label}
      <ChevronDown size={13} style={{ color: "var(--muted)" }} />
    </button>
  );
}

function NewButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-semibold transition-all hover:-translate-y-[1px]"
      style={{
        background: "var(--accent)",
        color: "var(--accent-fg)",
        boxShadow:
          "0 1px 0 color-mix(in srgb, white 30%, transparent) inset, 0 6px 16px -6px color-mix(in srgb, var(--accent) 50%, transparent)",
      }}
    >
      <Plus size={14} strokeWidth={2.4} />
      New
      <span
        className="kbd"
        style={{
          background: "color-mix(in srgb, black 25%, transparent)",
          color: "var(--accent-fg)",
          borderColor: "color-mix(in srgb, black 15%, transparent)",
        }}
      >
        N
      </span>
    </button>
  );
}
```

- [ ] **Step 2: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/library/library-toolbar.tsx
git commit -m "slice2: restyle library toolbar with search, sort, view segments, new CTA"
```

### Task 2.5: TableView

**Files:**
- Rewrite: `web/components/library/table-view.tsx`

Ports `Table` from `.design-ref/.../project/src/library.jsx` (lines 179–237). Row links to `/t/{id}` via existing behavior.

- [ ] **Step 1: Rewrite**

```tsx
// web/components/library/table-view.tsx
"use client";

import Link from "next/link";
import { ChevronRight, Folder } from "lucide-react";
import { StatusBadge } from "./status-badge";
import { MiniWaveform, seedFromId } from "./mini-waveform";
import type { LibraryTranscript } from "./transcript-card";
import { formatDuration } from "@/lib/format";
import { relativeTime } from "@/lib/format";

export function TableView({
  items,
  has,
  bulkMode,
  onToggle,
  folders,
}: {
  items: LibraryTranscript[];
  has: (id: string) => boolean;
  bulkMode: boolean;
  onToggle: (id: string) => void;
  folders: Record<string, string>;
}) {
  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <div
        className="grid items-center gap-4 px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
        style={{
          gridTemplateColumns: "1fr 80px 80px 140px 100px 40px",
          color: "var(--muted)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div>Title</div>
        <div className="text-right">Lang</div>
        <div className="text-right">Dur</div>
        <div>Folder</div>
        <div className="text-right">Created</div>
        <div />
      </div>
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
    </div>
  );
}
```

- [ ] **Step 2: Confirm `lib/format.ts` exports**

Run: `grep -n "relativeTime\|formatDuration" web/lib/format.ts`
Expected: both functions exported. If `relativeTime` doesn't exist, add it:

```ts
// Append to web/lib/format.ts if missing
export function relativeTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const diff = Math.max(0, Date.now() - d.getTime());
  const s = Math.floor(diff / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  const mo = Math.floor(days / 30);
  return `${mo}mo ago`;
}
```

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/library/table-view.tsx web/lib/format.ts
git commit -m "slice2: restyle library table view"
```

### Task 2.6: CardsView + TranscriptCard

**Files:**
- Rewrite: `web/components/library/cards-view.tsx`
- Rewrite: `web/components/library/transcript-card.tsx`

Ports `Cards` + card body from `.design-ref/.../project/src/library.jsx` (lines 239–293).

- [ ] **Step 1: `transcript-card.tsx`**

```tsx
// web/components/library/transcript-card.tsx
"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { StatusBadge } from "./status-badge";
import { MiniWaveform, seedFromId } from "./mini-waveform";
import { formatDuration } from "@/lib/format";

export type LibraryTranscript = {
  id: string;
  title: string;
  text?: string | null;
  status: string;
  progress?: number;
  language: string | null;
  durationSec: number | null;
  folderId: string | null;
  createdAt: string | Date;
};

export function TranscriptCard({
  item,
  bulkMode,
  selected,
  onToggle,
}: {
  item: LibraryTranscript;
  bulkMode: boolean;
  selected: boolean;
  onToggle: (id: string) => void;
}) {
  const seed = seedFromId(item.id);
  const dur = item.durationSec ? formatDuration(item.durationSec) : "—";
  const words = item.text ? item.text.trim().split(/\s+/).length : 0;
  const langTag = (item.language || "—").toUpperCase();

  return (
    <Link
      href={`/t/${item.id}`}
      onClick={(e) => {
        if (bulkMode) { e.preventDefault(); onToggle(item.id); }
      }}
      className="group text-left rounded-xl transition-all hover:-translate-y-0.5 hover:shadow-lg overflow-hidden flex flex-col"
      style={{
        background: "var(--surface)",
        border: selected
          ? "1px solid color-mix(in srgb, var(--accent) 55%, transparent)"
          : "1px solid var(--border)",
      }}
    >
      <div
        className="relative flex items-center justify-center"
        style={{
          height: 96,
          background: "color-mix(in srgb, var(--accent) 5%, var(--surface-2))",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div className="absolute inset-0 flex items-center px-5">
          <MiniWaveform seed={seed} height={56} bars={64} fillMode />
        </div>
        <div
          className="absolute left-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full flex items-center justify-center transition-transform group-hover:scale-110"
          style={{
            background: "var(--accent)",
            color: "var(--accent-fg)",
            boxShadow:
              "0 4px 12px -2px color-mix(in srgb, var(--accent) 50%, transparent)",
          }}
        >
          <Play size={12} strokeWidth={2.5} style={{ marginLeft: 1 }} />
        </div>
        <div
          className="absolute right-3 bottom-3 font-mono text-[10.5px] tabular-nums px-1.5 py-0.5 rounded"
          style={{
            background: "color-mix(in srgb, var(--bg) 70%, transparent)",
            color: "var(--fg)",
            backdropFilter: "blur(4px)",
          }}
        >
          {dur}
        </div>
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
      </div>

      <div className="p-4 flex flex-col gap-2 flex-1">
        <div className="flex items-center gap-2">
          <StatusBadge status={item.status} />
          <span
            className="ml-auto text-[10.5px] font-mono"
            style={{ color: "var(--muted)" }}
          >
            {langTag}
          </span>
        </div>
        <div
          className="font-medium text-[14px] truncate"
          style={{ color: "var(--fg)" }}
        >
          {item.title}
        </div>
        <div
          className="mt-auto flex items-center gap-2 text-[11px]"
          style={{ color: "var(--muted)" }}
        >
          <span>{words.toLocaleString()} words</span>
        </div>
      </div>
    </Link>
  );
}
```

- [ ] **Step 2: `cards-view.tsx`**

```tsx
// web/components/library/cards-view.tsx
"use client";

import { TranscriptCard, type LibraryTranscript } from "./transcript-card";

export function CardsView({
  items,
  has,
  bulkMode,
  onToggle,
}: {
  items: LibraryTranscript[];
  has: (id: string) => boolean;
  bulkMode: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
      {items.map((r) => (
        <TranscriptCard
          key={r.id}
          item={r}
          bulkMode={bulkMode}
          selected={has(r.id)}
          onToggle={onToggle}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/library/cards-view.tsx web/components/library/transcript-card.tsx
git commit -m "slice2: restyle library cards + transcript card"
```

### Task 2.7: Action bar (bulk selection)

**Files:**
- Modify: `web/components/library/action-bar.tsx`

- [ ] **Step 1: Restyle with new tokens**

Leave the functional shape intact (it already handles bulk selection, move, export, delete). Replace styling to match the mock's look: bottom-center floating bar with `var(--surface)` bg, accent bg on primary CTA. The functional API (props + behaviors) is unchanged.

Target style shell (replace the outer container in the existing component):

```tsx
<div
  className="fixed left-1/2 -translate-x-1/2 bottom-6 z-40 flex items-center gap-2 px-3 py-2 rounded-xl modal-in"
  style={{
    background: "var(--surface)",
    border: "1px solid var(--border)",
    boxShadow: "0 20px 60px -10px rgba(0,0,0,0.5)",
  }}
>
  {/* existing buttons — restyle via the shared button styles below */}
</div>
```

Use this button style for each action:

```tsx
className="h-8 flex items-center gap-1.5 rounded-lg text-[12px] font-medium px-2.5 transition-colors hover:bg-[var(--surface-2)]"
style={{ background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--fg)" }}
```

And for the primary (e.g. Export selected) action:

```tsx
style={{
  background: "var(--accent)",
  color: "var(--accent-fg)",
  boxShadow: "0 1px 0 color-mix(in srgb, white 30%, transparent) inset, 0 6px 14px -6px color-mix(in srgb, var(--accent) 55%, transparent)",
}}
```

- [ ] **Step 2: Add Esc-to-clear**

Inside `action-bar.tsx`, add:

```tsx
useEffect(() => {
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClear(); };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}, [onClear]);
```

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/library/action-bar.tsx
git commit -m "slice2: restyle selection action bar + Esc clears selection"
```

### Task 2.8: LibraryView — URL-persisted view, toolbar wiring

**Files:**
- Modify: `web/components/library/library-view.tsx`
- Modify: `web/app/(app)/library/page.tsx`

Switch `view` persistence from localStorage to the URL query param (`?view=cards|table`) per spec acceptance. Keep localStorage as a fallback for first-visit.

- [ ] **Step 1: Update `library-view.tsx`** — replace the existing view-state block with URL-driven logic:

```tsx
// Near the top of web/components/library/library-view.tsx, inside LibraryView()
const router = useRouter();
const pathname = usePathname();
const searchParams = useSearchParams();

const viewParam = (searchParams.get("view") as View | null) ?? null;
const [view, setViewState] = useState<View>(() => {
  if (viewParam === "cards" || viewParam === "table") return viewParam;
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    if (v === "cards" || v === "table") return v;
  } catch {}
  return "table";
});

const changeView = (v: View) => {
  setViewState(v);
  try { window.localStorage.setItem(VIEW_KEY, v); } catch {}
  const sp = new URLSearchParams(searchParams.toString());
  sp.set("view", v);
  router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
};
```

And add the additional `usePathname` + `useSearchParams` imports at the top.

- [ ] **Step 2: Ensure `LibraryView` passes `onBulkToggle` + `onNew` (already present) and removes the old `folderIdHidden` prop on the toolbar** (it's no longer needed — folderId lives in the URL).

- [ ] **Step 3: Ensure `LibraryToolbar` receives `onBulkToggle` matching the new signature.**

- [ ] **Step 4: Build + manual QA**

Run: `cd web && npm run build`

QA:
- `/library?view=cards` → cards.
- `/library?view=table` → table.
- Refresh after toggling — URL matches.

- [ ] **Step 5: Commit**

```bash
git add web/components/library/library-view.tsx
git commit -m "slice2: persist library view in URL query param"
```

### Task 2.9: New-modal components — SourceTabs, DropZone, LangPopover, ModelCard, OptionChip, Meter

**Files:**
- Create: `web/components/new-modal/source-tabs.tsx`
- Create: `web/components/new-modal/drop-zone.tsx`
- Create: `web/components/new-modal/language-popover.tsx`
- Create: `web/components/new-modal/model-card.tsx`
- Create: `web/components/new-modal/option-chip.tsx`
- Create: `web/components/new-modal/meter.tsx`

Ports the five subcomponents from `.design-ref/.../project/src/new-modal.jsx`.

- [ ] **Step 1: `source-tabs.tsx`**

```tsx
// web/components/new-modal/source-tabs.tsx
"use client";

import { Link2, UploadCloud } from "lucide-react";

type Mode = "upload" | "youtube";

export function SourceTabs({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const tabs: { id: Mode; Icon: typeof UploadCloud; label: string }[] = [
    { id: "upload",  Icon: UploadCloud, label: "Upload file" },
    { id: "youtube", Icon: Link2,       label: "YouTube URL" },
  ];
  return (
    <div
      className="flex p-1 rounded-xl"
      style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
    >
      {tabs.map(({ id, Icon, label }) => {
        const active = mode === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className="flex-1 h-9 flex items-center justify-center gap-2 rounded-lg text-[12.5px] font-semibold transition-all"
            style={{
              background: active ? "var(--surface)" : "transparent",
              color: active ? "var(--fg)" : "var(--muted)",
              boxShadow: active ? "0 1px 3px rgba(0,0,0,0.2)" : "none",
              border: active ? "1px solid var(--border)" : "1px solid transparent",
            }}
          >
            <Icon size={14} style={{ color: active ? "var(--accent)" : "var(--muted)" }} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: `drop-zone.tsx`**

```tsx
// web/components/new-modal/drop-zone.tsx
"use client";

import { UploadCloud } from "lucide-react";
import { useState } from "react";

export function DropZone({
  file,
  onFile,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      className="block rounded-xl cursor-pointer transition-all"
      style={{
        border: `1.5px dashed ${dragging ? "var(--accent)" : "var(--border)"}`,
        background: dragging
          ? "color-mix(in srgb, var(--accent) 7%, transparent)"
          : "color-mix(in srgb, var(--surface-2) 50%, transparent)",
        padding: "28px 20px",
      }}
    >
      <input
        type="file"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      <div className="flex flex-col items-center text-center">
        <div
          className="h-11 w-11 rounded-xl flex items-center justify-center mb-3"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            color: dragging ? "var(--accent)" : "var(--muted)",
          }}
        >
          <UploadCloud size={20} />
        </div>
        <div className="text-[14px] font-semibold" style={{ color: "var(--fg)" }}>
          {file ? (
            <span style={{ color: "var(--accent)" }}>{file.name}</span>
          ) : (
            "Drop an audio file or click to browse"
          )}
        </div>
        <div
          className="mt-1 font-mono text-[10.5px] tracking-wide"
          style={{ color: "var(--muted)" }}
        >
          WAV · MP3 · M4A · OGG · FLAC · OPUS · WEBM · MP4
        </div>
      </div>
    </label>
  );
}
```

- [ ] **Step 3: `language-popover.tsx`**

```tsx
// web/components/new-modal/language-popover.tsx
"use client";

import { ChevronDown, Globe } from "lucide-react";
import { Popover } from "@/components/ui/popover";
import { LANGUAGE_LABELS } from "@/lib/asr-catalog";

export function LanguagePopover({
  value,
  onChange,
  supported,
}: {
  value: string;
  onChange: (v: string) => void;
  supported: string[];
}) {
  const items = supported.map((code) => ({ code, label: LANGUAGE_LABELS[code] ?? code }));
  const current = items.find((i) => i.code === value) ?? items[0];

  return (
    <Popover
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className="w-full h-10 px-3 flex items-center gap-2 rounded-lg text-[12.5px] font-medium"
          style={{
            background: "var(--surface-2)",
            border: "1px solid var(--border)",
            color: "var(--fg)",
          }}
        >
          <Globe size={13} style={{ color: "var(--muted)" }} />
          {current?.label ?? "Auto-detect"}
          <ChevronDown size={13} className="ml-auto" style={{ color: "var(--muted)" }} />
        </button>
      )}
      content={({ close }) => (
        <div className="max-h-[300px] overflow-y-auto min-w-[240px]">
          {items.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => { onChange(l.code); close(); }}
              className="w-full text-left px-3 py-2 text-[12.5px] hover:bg-[var(--surface-2)]"
              style={{ color: l.code === value ? "var(--accent)" : "var(--fg)" }}
            >
              {l.label}
            </button>
          ))}
        </div>
      )}
      placement="bottom-start"
    />
  );
}
```

- [ ] **Step 4: `meter.tsx`**

```tsx
// web/components/new-modal/meter.tsx
export function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-0.5">
      <span className="text-[8.5px] mr-0.5" style={{ color: "var(--muted)" }}>{label}</span>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className="h-1 w-1 rounded-full"
          style={{
            background:
              i <= value
                ? "var(--accent)"
                : "color-mix(in srgb, var(--fg) 12%, transparent)",
          }}
        />
      ))}
    </div>
  );
}
```

- [ ] **Step 5: `model-card.tsx`**

```tsx
// web/components/new-modal/model-card.tsx
"use client";

import type { AsrModel } from "@/lib/asr-catalog";
import { Meter } from "./meter";

export function ModelCard({
  model,
  active,
  onClick,
}: {
  model: AsrModel;
  active: boolean;
  onClick: () => void;
}) {
  const disabled = !model.available;
  return (
    <button
      type="button"
      onClick={() => !disabled && onClick()}
      disabled={disabled}
      className="text-left p-3 rounded-xl transition-all relative disabled:cursor-not-allowed"
      style={{
        background: active
          ? "color-mix(in srgb, var(--accent) 10%, var(--surface-2))"
          : "var(--surface-2)",
        border: active
          ? "1px solid color-mix(in srgb, var(--accent) 55%, transparent)"
          : "1px solid var(--border)",
        boxShadow: active
          ? "0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent)"
          : "none",
        opacity: disabled ? 0.55 : 1,
      }}
    >
      {model.badge ? (
        <span
          className="absolute -top-1.5 right-2 font-mono text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider"
          style={{
            background: model.badge === "New" ? "var(--lilac)" : "var(--accent)",
            color: model.badge === "New" ? "#1a1528" : "var(--accent-fg)",
          }}
        >
          {disabled ? "Soon" : model.badge}
        </span>
      ) : null}
      <div className="flex items-center gap-1.5 mb-1.5">
        <div
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: active ? "var(--accent)" : "var(--muted)" }}
        />
        <div className="text-[12px] font-semibold" style={{ color: "var(--fg)" }}>
          {model.short}
        </div>
      </div>
      <div
        className="text-[10.5px] leading-tight mb-2"
        style={{ color: "var(--muted)" }}
      >
        {model.tagline}
      </div>
      <div className="flex items-center gap-2">
        <Meter label="⚡" value={model.speed} />
        <Meter label="◎" value={model.quality} />
      </div>
    </button>
  );
}
```

- [ ] **Step 6: `option-chip.tsx`**

```tsx
// web/components/new-modal/option-chip.tsx
"use client";

import { Languages, Users } from "lucide-react";

type Kind = "translate" | "diarize";

export function OptionChip({
  kind,
  checked,
  onClick,
  disabled,
  label,
}: {
  kind: Kind;
  checked: boolean;
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  const Icon = kind === "translate" ? Languages : Users;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex-1 h-10 px-3 flex items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold transition-all disabled:opacity-35 disabled:cursor-not-allowed"
      style={{
        background: checked
          ? "color-mix(in srgb, var(--accent) 14%, transparent)"
          : "var(--surface-2)",
        border: checked
          ? "1px solid color-mix(in srgb, var(--accent) 50%, transparent)"
          : "1px solid var(--border)",
        color: checked ? "var(--accent)" : "var(--muted)",
      }}
    >
      <Icon size={12} />
      {label}
    </button>
  );
}
```

- [ ] **Step 7: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/new-modal
git commit -m "slice2: new-modal subcomponents (tabs, drop, model card, lang, chip, meter)"
```

### Task 2.10: New-modal root — compose + wire existing submit handler

**Files:**
- Create: `web/components/new-modal/new-modal.tsx`
- Modify: `web/components/library/library-view.tsx` (replace existing `<Modal>` block)

Ports the body of `NewModal` from `.design-ref/.../project/src/new-modal.jsx` (lines 4–204). Reuse existing submit logic from `web/components/new-form.tsx` — call its `createTranscription` helper (extract it if inline).

- [ ] **Step 1: Extract shared submit logic**

Scan `web/components/new-form.tsx`. If it contains a `submit()` function that handles both upload + YouTube, extract it into `web/lib/new-transcription.ts`:

```ts
// web/lib/new-transcription.ts
// Thin wrapper around the existing submit flow. Callers pass the shape below;
// the implementation is the same POST /api/upload + POST /api/transcriptions
// that web/components/new-form.tsx already performs. Move the body from
// new-form.tsx into startNewTranscription() and have new-form.tsx call it.

import type { AsrModelId } from "./asr-catalog";

export type NewTranscriptionRequest =
  | {
      mode: "upload";
      file: File;
      language: string;
      translate: boolean;
      diarize: boolean;
      asrModel: AsrModelId;
      folderId?: string | null;
    }
  | {
      mode: "youtube";
      url: string;
      language: string;
      translate: boolean;
      diarize: boolean;
      asrModel: AsrModelId;
      folderId?: string | null;
    };

export type NewTranscriptionResult = { id: string };

export async function startNewTranscription(
  req: NewTranscriptionRequest,
): Promise<NewTranscriptionResult> {
  // Paste existing submit flow from new-form.tsx here.
  // The function returns the created transcript id.
  // On network error, throw.
  // TODO: body to be copied from current new-form.tsx submit() when executing.
  throw new Error("implement: move submit() body from new-form.tsx");
}
```

Then modify `new-form.tsx` to call `startNewTranscription()` rather than doing the work inline. This is a pure refactor; behaviour is unchanged.

- [ ] **Step 2: Write `new-modal.tsx`**

```tsx
// web/components/new-modal/new-modal.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { Info, Play, X, Plus } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { SourceTabs } from "./source-tabs";
import { DropZone } from "./drop-zone";
import { ModelCard } from "./model-card";
import { LanguagePopover } from "./language-popover";
import { OptionChip } from "./option-chip";
import { ASR_MODELS, getModel, type AsrModelId } from "@/lib/asr-catalog";
import { usePreferences } from "@/components/shell/preferences-provider";
import { startNewTranscription } from "@/lib/new-transcription";

type Mode = "upload" | "youtube";

export function NewModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (id: string) => void;
}) {
  const { prefs } = usePreferences();

  const [mode, setMode] = useState<Mode>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [modelId, setModelId] = useState<AsrModelId>(prefs.defaultAsrModel);
  const [lang, setLang] = useState<string>(prefs.defaultLanguage);
  const [translate, setTranslate] = useState<boolean>(prefs.autoTranslateToEn);
  const [diarize, setDiarize] = useState<boolean>(prefs.defaultDiarize);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const model = useMemo(() => getModel(modelId), [modelId]);

  // Enforce model capabilities.
  useEffect(() => {
    if (!model.supportsTranslate) setTranslate(false);
    if (!model.supportsDiarization) setDiarize(false);
    // Reset language if the new model doesn't support the current pick.
    if (!model.languages.includes(lang)) setLang(model.languages[0] ?? "multi");
  }, [modelId, model, lang]);

  // Reset on close.
  useEffect(() => {
    if (open) return;
    setFile(null);
    setUrl("");
    setError(null);
  }, [open]);

  const canSubmit =
    !submitting && ((mode === "upload" && file) || (mode === "youtube" && url.trim()));

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const req =
        mode === "upload"
          ? { mode: "upload" as const, file: file!, language: lang, translate, diarize, asrModel: modelId }
          : { mode: "youtube" as const, url: url.trim(), language: lang, translate, diarize, asrModel: modelId };
      const { id } = await startNewTranscription(req);
      onSuccess(id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start transcription");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} labelledBy="new-modal-title" maxWidth={560}>
      {/* Header */}
      <div
        className="flex items-start justify-between px-6 pt-5 pb-4"
        style={{ borderBottom: "1px solid var(--border)" }}
      >
        <div className="flex items-start gap-3">
          <div
            className="h-9 w-9 rounded-xl flex items-center justify-center"
            style={{
              background: "color-mix(in srgb, var(--accent) 14%, transparent)",
              color: "var(--accent)",
            }}
          >
            <Plus size={18} strokeWidth={2.4} />
          </div>
          <div>
            <div
              id="new-modal-title"
              className="font-serif text-[22px] leading-tight"
              style={{ color: "var(--fg)" }}
            >
              New transcription
            </div>
            <div className="text-[12.5px]" style={{ color: "var(--muted)" }}>
              Upload a file or paste a YouTube URL.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          aria-label="Close"
        >
          <X size={16} />
        </button>
      </div>

      {/* Body */}
      <div className="px-6 pt-5 pb-6 space-y-5">
        <SourceTabs mode={mode} onChange={setMode} />

        {mode === "upload" ? (
          <DropZone file={file} onFile={setFile} />
        ) : (
          <div className="relative">
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              className="w-full pl-10 pr-3 h-11 rounded-xl text-[13px] outline-none transition-all focus:ring-2"
              style={{
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
                color: "var(--fg)",
                ["--tw-ring-color" as string]: "color-mix(in srgb, var(--accent) 40%, transparent)",
              } as React.CSSProperties}
            />
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-2">
            <span
              className="text-[10.5px] font-semibold uppercase tracking-[0.12em]"
              style={{ color: "var(--muted)" }}
            >
              AI Model
            </span>
            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
              {ASR_MODELS.length} available
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {ASR_MODELS.map((m) => (
              <ModelCard
                key={m.id}
                model={m}
                active={modelId === m.id}
                onClick={() => setModelId(m.id)}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <div
              className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2"
              style={{ color: "var(--muted)" }}
            >
              Source language
            </div>
            <LanguagePopover value={lang} onChange={setLang} supported={model.languages} />
          </div>
          <div>
            <div
              className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2"
              style={{ color: "var(--muted)" }}
            >
              Output
            </div>
            <div className="flex gap-2">
              <OptionChip
                kind="translate"
                label="Translate to EN"
                checked={translate}
                onClick={() => setTranslate((v) => !v)}
                disabled={!model.supportsTranslate}
              />
              <OptionChip
                kind="diarize"
                label="Diarize"
                checked={diarize}
                onClick={() => setDiarize((v) => !v)}
                disabled={!model.supportsDiarization}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div
        className="px-6 py-4 flex items-center gap-3"
        style={{
          borderTop: "1px solid var(--border)",
          background: "color-mix(in srgb, var(--surface-2) 40%, transparent)",
        }}
      >
        <div className="text-[11.5px]" style={{ color: "var(--muted)" }}>
          <Info size={12} style={{ marginRight: 4, marginBottom: -1 }} />
          Est. {mode === "upload" ? "1–2 min" : "3–5 min"} for a 10-min clip
        </div>
        <div className="flex-1" />
        {error ? (
          <span className="text-[12px]" style={{ color: "var(--danger)" }}>{error}</span>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="h-10 px-4 rounded-lg text-[13px] font-medium transition-colors hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={onSubmit}
          className="h-10 px-4 rounded-lg text-[13px] font-semibold flex items-center gap-2 transition-all disabled:opacity-40"
          style={{
            background: "var(--accent)",
            color: "var(--accent-fg)",
            boxShadow:
              "0 1px 0 color-mix(in srgb, white 30%, transparent) inset, 0 6px 14px -6px color-mix(in srgb, var(--accent) 55%, transparent)",
          }}
        >
          <Play size={13} strokeWidth={2.5} />
          {submitting ? "Starting…" : "Start transcription"}
        </button>
      </div>
    </Dialog>
  );
}
```

- [ ] **Step 3: Replace the existing new-form modal in `library-view.tsx`**

Remove the `<Modal>…<NewTranscriptionForm>…</Modal>` block (and its discard-confirm sibling) and render `<NewModal open={newOpen} onClose={tryClose} onSuccess={handleSuccess} />` instead. Leave `handleSuccess` unchanged.

- [ ] **Step 4: Build**

Run: `cd web && npm run build`
Expected: green. (If `startNewTranscription` isn't extracted yet the build fails — finish Step 1's refactor.)

- [ ] **Step 5: Manual QA**

1. Press `N` on `/library` → new-modal opens.
2. Drop an audio file → filename appears.
3. Switch to YouTube, paste URL → Start enables.
4. Select Parakeet → Translate-to-EN disabled.
5. Select Scribe Turbo → "Soon" badge; can't be activated.
6. Start → transcript appears in library list.

- [ ] **Step 6: Commit**

```bash
git add web/components/new-modal/new-modal.tsx web/components/library/library-view.tsx web/lib/new-transcription.ts web/components/new-form.tsx
git commit -m "slice2: compose new-modal root + replace old new-form modal"
```

### Task 2.11: Remove deprecated library pieces

**Files:**
- Delete: `web/components/library/transcript-row.tsx` (folded into `table-view.tsx`)
- Delete: `web/components/new-form.tsx` (replaced by `new-modal.tsx`)

- [ ] **Step 1: Delete old files**

```bash
git rm web/components/library/transcript-row.tsx
git rm web/components/new-form.tsx
```

- [ ] **Step 2: Verify no remaining imports**

```bash
grep -rn '"@/components/new-form"\|"@/components/library/transcript-row"' web/ || echo "OK: no references"
```
Expected: `OK: no references`.

- [ ] **Step 3: Build**

Run: `cd web && npm run build`
Expected: green.

- [ ] **Step 4: Commit**

```bash
git commit -m "slice2: remove deprecated transcript-row + new-form"
```

### Task 2.12: Slice 2 smoke + commit marker

- [ ] **Step 1: Full verification**

```bash
cd web && npm run lint && npx tsc --noEmit && npm run build
```

- [ ] **Step 2: Manual QA**

1. `/library` → cards + table both render.
2. URL persistence on view switch.
3. Folder click in sidebar filters correctly.
4. Bulk mode + Esc clears.
5. New-modal round-trips a real transcript.

- [ ] **Step 3: Commit marker**

```bash
git commit --allow-empty -m "slice2: library + new-modal complete"
```

---

## Slice 3 — Detail + Player + Export

**Dependencies:** slice 1. **Blocks:** slice 4 (summary lives inside detail shell).

**Exit criteria:**
- Every clickable surface from the mock works.
- Quick-export popover round-trips through existing `POST /api/transcriptions/[id]/export` with byte-identical output on the Original path.
- Zip-bundle modal keeps working.
- Move-to-folder reuses existing logic.

### Task 3.1: Transport button + dot helper

**Files:**
- Create: `web/components/detail/player/transport-button.tsx`
- Create: `web/components/detail/player/dot.tsx`

- [ ] **Step 1: TransportButton**

```tsx
// web/components/detail/player/transport-button.tsx
"use client";

export function TransportButton({
  icon,
  onClick,
  title,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="h-9 w-9 flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--surface-2)]"
      style={{ color: "var(--muted)" }}
    >
      {icon}
    </button>
  );
}
```

- [ ] **Step 2: Dot**

```tsx
// web/components/detail/player/dot.tsx
export function Dot() {
  return (
    <span
      className="h-1 w-1 rounded-full inline-block"
      style={{ background: "var(--border)" }}
    />
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add web/components/detail/player/transport-button.tsx web/components/detail/player/dot.tsx
git commit -m "slice3: add transport button + dot helpers"
```

### Task 3.2: SpeedControl (popover)

**Files:**
- Create: `web/components/detail/player/speed-control.tsx`

- [ ] **Step 1: Create**

```tsx
// web/components/detail/player/speed-control.tsx
"use client";

import { ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/popover";

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
type Speed = typeof SPEEDS[number];

export function SpeedControl({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: Speed) => void;
}) {
  const formatted = value.toFixed(2).replace(/\.?0+$/, "");
  return (
    <Popover
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className="h-9 px-2.5 rounded-lg text-[12px] font-mono font-semibold tabular-nums flex items-center gap-1 transition-colors"
          style={{
            background: "var(--surface-2)",
            border: "1px solid var(--border)",
            color: "var(--fg)",
          }}
        >
          {formatted}×
          <ChevronDown size={11} style={{ color: "var(--muted)" }} />
        </button>
      )}
      content={({ close }) => (
        <div>
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { onChange(s); close(); }}
              className="block w-[72px] text-right px-3 py-1.5 text-[12px] font-mono hover:bg-[var(--surface-2)]"
              style={{ color: s === value ? "var(--accent)" : "var(--fg)" }}
            >
              {s}×
            </button>
          ))}
        </div>
      )}
    />
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/detail/player/speed-control.tsx
git commit -m "slice3: add speed control popover"
```

### Task 3.3: Waveform shell (uses existing wavesurfer ref)

**Files:**
- Create: `web/components/detail/player/waveform.tsx`

We keep the existing wavesurfer.js integration from `web/components/waveform-player.tsx` but wrap it in the new visual shell. The wrapper receives the wavesurfer ref from `use-detail-state.ts` via `waveRef`.

- [ ] **Step 1: Create the visual wrapper**

```tsx
// web/components/detail/player/waveform.tsx
"use client";

import { useEffect, useRef } from "react";
import WaveSurfer from "wavesurfer.js";
import type { MutableRefObject } from "react";

type Ctl = {
  play: () => void;
  pause: () => void;
  seekTo: (ratio: number) => void;
  setSpeed: (r: number) => void;
};

export function Waveform({
  src,
  onReady,
  onTimeUpdate,
  onPlayStateChange,
  waveRef,
  speed,
}: {
  src: string;
  onReady: (durationSec: number) => void;
  onTimeUpdate: (sec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  waveRef: MutableRefObject<Ctl | null>;
  speed: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const ws = WaveSurfer.create({
      container: containerRef.current,
      height: 44,
      waveColor: "color-mix(in srgb, var(--accent) 22%, transparent)",
      progressColor: "var(--accent)",
      cursorColor: "var(--fg)",
      barWidth: 1.8,
      barRadius: 1,
      barGap: 1.2,
      normalize: true,
      url: src,
    });
    wsRef.current = ws;

    ws.on("ready", () => {
      onReady(ws.getDuration());
    });
    ws.on("audioprocess", () => onTimeUpdate(ws.getCurrentTime()));
    ws.on("seeking", () => onTimeUpdate(ws.getCurrentTime()));
    ws.on("play", () => onPlayStateChange(true));
    ws.on("pause", () => onPlayStateChange(false));
    ws.on("finish", () => onPlayStateChange(false));

    waveRef.current = {
      play: () => ws.play(),
      pause: () => ws.pause(),
      seekTo: (r) => ws.seekTo(r),
      setSpeed: (r) => ws.setPlaybackRate(r, false),
    };

    return () => {
      waveRef.current = null;
      ws.destroy();
      wsRef.current = null;
    };
  }, [src, onReady, onTimeUpdate, onPlayStateChange, waveRef]);

  useEffect(() => {
    wsRef.current?.setPlaybackRate(speed, false);
  }, [speed]);

  return <div ref={containerRef} className="relative h-[44px] cursor-pointer" />;
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/detail/player/waveform.tsx
git commit -m "slice3: add wavesurfer.js waveform with new token styling"
```

### Task 3.4: PlayerBar root — title row + transport row

**Files:**
- Create: `web/components/detail/player/player-bar.tsx`
- Delete at end of slice: `web/components/detail/player-bar.tsx` and `web/components/detail/detail-header.tsx` (do this in the cleanup task)

Ports `Player` from `.design-ref/.../project/src/player.jsx` (lines 4–107). Uses the existing export modal for zip/bundle (Task 3.7) and a new quick-export popover (Task 3.6). Uses existing `move-to-folder.tsx` for the Move button.

- [ ] **Step 1: Create `player-bar.tsx`**

```tsx
// web/components/detail/player/player-bar.tsx
"use client";

import Link from "next/link";
import { ArrowLeft, Cpu, MoreHorizontal, Pause, Play, RotateCcw, RotateCw, FolderInput } from "lucide-react";
import type { MutableRefObject } from "react";
import { Dot } from "./dot";
import { Waveform } from "./waveform";
import { TransportButton } from "./transport-button";
import { SpeedControl } from "./speed-control";
import { OverflowMenu } from "./overflow-menu";
import { ExportQuickPopover } from "../export/export-popover";
import { MoveToFolderButton } from "@/components/move-to-folder";
import { formatDuration } from "@/lib/format";

type Ctl = {
  play: () => void;
  pause: () => void;
  seekTo: (ratio: number) => void;
  setSpeed: (r: number) => void;
};

export function PlayerBar({
  transcriptId,
  title,
  lang,
  model,
  duration,
  durationSec,
  currentTime,
  playing,
  speed,
  waveRef,
  src,
  folderId,
  onBack,
  onTogglePlay,
  onSkip,
  onSpeedChange,
  onTimeUpdate,
  onPlayStateChange,
  onOpenBundleExport,
  onRegenerate,
  onRename,
  onDelete,
}: {
  transcriptId: string;
  title: string;
  lang: string | null;
  model: string;
  duration: string;
  durationSec: number;
  currentTime: number;
  playing: boolean;
  speed: number;
  waveRef: MutableRefObject<Ctl | null>;
  src: string;
  folderId: string | null;
  onBack?: () => void;
  onTogglePlay: () => void;
  onSkip: (delta: number) => void;
  onSpeedChange: (s: number) => void;
  onTimeUpdate: (sec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onOpenBundleExport: () => void;
  onRegenerate: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const remaining = Math.max(0, durationSec - currentTime);

  return (
    <div
      className="px-6 pt-4 pb-3 sticky top-0 z-10"
      style={{
        background: "var(--surface)",
        borderBottom: "1px solid var(--border)",
      }}
    >
      {/* Row 1: title + meta + actions */}
      <div className="flex items-center gap-3 mb-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
            aria-label="Back"
          >
            <ArrowLeft size={15} />
          </button>
        ) : (
          <Link
            href="/library"
            className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
            aria-label="Back to library"
          >
            <ArrowLeft size={15} />
          </Link>
        )}
        <div className="min-w-0">
          <div
            className="font-serif text-[19px] leading-tight truncate"
            style={{ color: "var(--fg)" }}
          >
            {title}
          </div>
          <div
            className="flex items-center gap-2.5 mt-0.5 text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span className="font-mono">{(lang ?? "—").toUpperCase()}</span>
            <Dot />
            <span className="font-mono tabular-nums">{duration}</span>
            <Dot />
            <span className="font-mono truncate max-w-[260px]" title={model}>
              <Cpu size={10} style={{ marginRight: 4, marginBottom: -1, display: "inline-block" }} />
              {model}
            </span>
          </div>
        </div>
        <div className="flex-1" />
        <ExportQuickPopover transcriptId={transcriptId} />
        <MoveToFolderButton transcriptId={transcriptId} currentFolderId={folderId}>
          {(openMove) => (
            <button
              type="button"
              onClick={openMove}
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[12px] font-medium transition-colors hover:bg-[var(--surface-2)]"
              style={{
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
                color: "var(--fg)",
              }}
            >
              <FolderInput size={13} style={{ color: "var(--muted)" }} />
              Move
            </button>
          )}
        </MoveToFolderButton>
        <OverflowMenu
          onRename={onRename}
          onDelete={onDelete}
          onRegenerate={onRegenerate}
          onOpenBundleExport={onOpenBundleExport}
        />
      </div>

      {/* Row 2: transport + waveform + speed */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1 shrink-0">
          <TransportButton icon={<RotateCcw size={14} />} onClick={() => onSkip(-10)} title="Back 10s" />
          <button
            type="button"
            onClick={onTogglePlay}
            className="h-11 w-11 flex items-center justify-center rounded-full transition-all hover:scale-105 active:scale-95"
            style={{
              background: "var(--accent)",
              color: "var(--accent-fg)",
              boxShadow:
                "0 1px 0 rgba(255,255,255,0.2) inset, 0 6px 16px -6px color-mix(in srgb, var(--accent) 60%, transparent)",
            }}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause size={16} strokeWidth={2.5} /> : <Play size={16} strokeWidth={2.5} style={{ marginLeft: 2 }} />}
          </button>
          <TransportButton icon={<RotateCw size={14} />} onClick={() => onSkip(10)} title="Forward 10s" />
        </div>

        <div className="flex-1 min-w-0">
          <Waveform
            src={src}
            speed={speed}
            waveRef={waveRef}
            onReady={() => {}}
            onTimeUpdate={onTimeUpdate}
            onPlayStateChange={onPlayStateChange}
          />
          <div
            className="flex items-center mt-1.5 font-mono text-[10.5px] tabular-nums"
            style={{ color: "var(--muted)" }}
          >
            <span>{formatDuration(currentTime)}</span>
            <div className="flex-1 text-center">
              <span
                className="px-2 py-0.5 rounded"
                style={{ background: "var(--surface-2)" }}
              >
                {playing ? (
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full mr-1.5 pulse-dot"
                    style={{ background: "var(--accent)" }}
                  />
                ) : null}
                {formatDuration(remaining)} remaining
              </span>
            </div>
            <span>{formatDuration(durationSec)}</span>
          </div>
        </div>

        <div className="shrink-0">
          <SpeedControl value={speed} onChange={onSpeedChange} />
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Ensure `move-to-folder.tsx` exposes a children-render-prop**

If the existing component doesn't accept `{ children: (open: () => void) => ReactNode }`, wrap or extend it. Concrete shape:

```tsx
// web/components/move-to-folder.tsx (extend existing)
export function MoveToFolderButton({
  transcriptId,
  currentFolderId,
  children,
}: {
  transcriptId: string;
  currentFolderId: string | null;
  children: (open: () => void) => React.ReactNode;
}) {
  // existing state for the picker modal…
  return (
    <>
      {children(openPicker)}
      {/* existing picker modal JSX */}
    </>
  );
}
```

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/detail/player/player-bar.tsx web/components/move-to-folder.tsx
git commit -m "slice3: new player bar with transport, waveform, speed, export, move, overflow"
```

### Task 3.5: Overflow menu

**Files:**
- Create: `web/components/detail/player/overflow-menu.tsx`

- [ ] **Step 1: Create**

```tsx
// web/components/detail/player/overflow-menu.tsx
"use client";

import { Copy, FileArchive, MoreHorizontal, Pencil, RefreshCw, Share2, Trash2 } from "lucide-react";
import { Dropdown } from "@/components/ui/dropdown";

export function OverflowMenu({
  onRename,
  onDelete,
  onRegenerate,
  onOpenBundleExport,
}: {
  onRename: () => void;
  onDelete: () => void;
  onRegenerate: () => void;
  onOpenBundleExport: () => void;
}) {
  return (
    <Dropdown
      width={220}
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className="h-8 w-8 flex items-center justify-center rounded-lg transition-colors"
          style={{
            background: "var(--surface-2)",
            border: "1px solid var(--border)",
            color: "var(--muted)",
          }}
          aria-label="More actions"
          title="More actions"
        >
          <MoreHorizontal size={13} />
        </button>
      )}
      items={[
        { id: "rename",       label: "Rename",              icon: <Pencil size={13} />,       onClick: onRename },
        { id: "regen",        label: "Regenerate summary",  icon: <RefreshCw size={13} />,    onClick: onRegenerate },
        { id: "bundle",       label: "Export bundle…",      icon: <FileArchive size={13} />,  onClick: onOpenBundleExport },
        { id: "del",          label: "Delete",              icon: <Trash2 size={13} />,       onClick: onDelete, danger: true },
      ]}
    />
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/detail/player/overflow-menu.tsx
git commit -m "slice3: add overflow menu (rename/regen/bundle/delete)"
```

### Task 3.6: ExportQuickPopover — format + content + options, per-format download

**Files:**
- Create: `web/components/detail/export/export-popover.tsx`

Ports `ExportMenu` from `.design-ref/.../project/src/player.jsx` (lines 111–215). Wires to existing `POST /api/transcriptions/[id]/export`.

- [ ] **Step 1: Create**

```tsx
// web/components/detail/export/export-popover.tsx
"use client";

import { Braces, Captions, ChevronDown, Download, FileCode2, FileText, File as FileIcon } from "lucide-react";
import { useState } from "react";
import { Popover } from "@/components/ui/popover";

type ContentMode = "original" | "translation" | "both";
type ExportFormat = "txt" | "srt" | "vtt" | "md" | "pdf" | "docx" | "json";

export function ExportQuickPopover({ transcriptId }: { transcriptId: string }) {
  const [content, setContent] = useState<ContentMode>("original");
  const [includeTimestamps, setIncludeTimestamps] = useState(true);
  const [includeSpeakers, setIncludeSpeakers] = useState(false);

  const items: { id: ExportFormat; label: string; ext: string; Icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }> }[] = [
    { id: "txt",  label: "Plain text",    ext: ".txt",  Icon: FileText },
    { id: "srt",  label: "Subtitles",     ext: ".srt",  Icon: Captions },
    { id: "vtt",  label: "WebVTT",        ext: ".vtt",  Icon: Captions },
    { id: "md",   label: "Markdown",      ext: ".md",   Icon: FileCode2 },
    { id: "pdf",  label: "PDF",           ext: ".pdf",  Icon: FileIcon },
    { id: "docx", label: "Word document", ext: ".docx", Icon: FileText },
    { id: "json", label: "JSON (raw)",    ext: ".json", Icon: Braces },
  ];

  async function download(fmt: ExportFormat) {
    const optsB64 = btoa(JSON.stringify({
      timestamps: includeTimestamps,
      speakers: includeSpeakers,
      chapters: true,
      summary: false,
      highlights: false,
    }));
    const res = await fetch(
      `/api/transcriptions/${transcriptId}/export?fmt=${fmt}&content=${content}&opts=${optsB64}`,
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    const cd = res.headers.get("content-disposition") ?? "";
    const match = /filename="?([^"]+)"?/.exec(cd);
    a.download = match?.[1] ?? `transcript.${fmt}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Popover
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className="h-8 flex items-center gap-1.5 rounded-lg text-[12px] font-semibold px-2.5 transition-all"
          style={{
            background: open
              ? "var(--accent)"
              : "color-mix(in srgb, var(--accent) 12%, var(--surface-2))",
            border: open
              ? "1px solid var(--accent)"
              : "1px solid color-mix(in srgb, var(--accent) 35%, var(--border))",
            color: open ? "var(--accent-fg)" : "var(--accent)",
            boxShadow: open
              ? "0 1px 0 color-mix(in srgb, white 25%, transparent) inset, 0 4px 12px -4px color-mix(in srgb, var(--accent) 55%, transparent)"
              : "none",
          }}
        >
          <Download size={12} strokeWidth={2.5} />
          Export
          <ChevronDown
            size={11}
            style={{
              transform: open ? "rotate(180deg)" : "none",
              transition: "transform .15s",
            }}
          />
        </button>
      )}
      content={() => (
        <div className="w-[300px] p-1.5">
          <div
            className="px-2.5 pt-1.5 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em]"
            style={{ color: "var(--muted)" }}
          >
            Content
          </div>
          <div
            className="flex p-0.5 mx-1 mb-1 rounded-md"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
          >
            {[
              { id: "original",    label: "Original",    sub: "" },
              { id: "translation", label: "Translation", sub: "EN" },
              { id: "both",        label: "Both",        sub: "" },
            ].map((t) => {
              const active = content === (t.id as ContentMode);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setContent(t.id as ContentMode)}
                  className="flex-1 h-7 rounded text-[11px] font-semibold transition-all flex items-center justify-center gap-1"
                  style={{
                    background: active ? "var(--surface)" : "transparent",
                    color: active ? "var(--fg)" : "var(--muted)",
                  }}
                >
                  {t.label}
                  {t.sub ? (
                    <span
                      className="font-mono text-[9px] px-1 py-px rounded"
                      style={{
                        background: active
                          ? "color-mix(in srgb, var(--accent) 15%, transparent)"
                          : "transparent",
                        color: active ? "var(--accent)" : "var(--muted)",
                      }}
                    >
                      {t.sub}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div
            className="px-2.5 pt-2 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em]"
            style={{ color: "var(--muted)" }}
          >
            Format
          </div>
          {items.map(({ id, label, ext, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => download(id)}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] hover:bg-[var(--surface-2)] transition-colors"
              style={{ color: "var(--fg)" }}
            >
              <Icon size={13} style={{ color: "var(--muted)" }} />
              <span>{label}</span>
              <span className="ml-auto font-mono text-[10.5px]" style={{ color: "var(--muted)" }}>
                {ext}
              </span>
            </button>
          ))}

          <div className="h-px my-1.5 mx-2" style={{ background: "var(--border)" }} />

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
        </div>
      )}
      placement="bottom-end"
    />
  );
}
```

- [ ] **Step 2: Ensure `POST /api/transcriptions/[id]/export` accepts `content=original|translation|both`**

Open `web/app/api/transcriptions/[id]/export/route.ts`. Pipeline already accepts `fmt` + `opts`. Accept a new query param `content`:

```ts
const content = (new URL(req.url).searchParams.get("content") as
  | "original"
  | "translation"
  | "both") ?? "original";
```

Thread `content` through to the exporter. **In slice 3 the translation branches are stubbed** — if `content !== "original"` and the transcript has no cached translation, respond `409 Conflict` with `{ error: "no_translation" }`. Slice 5 fills in the translation-aware export.

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/detail/export/export-popover.tsx web/app/api/transcriptions/\[id\]/export/route.ts
git commit -m "slice3: export popover with content+format+options (translation stubbed 409)"
```

### Task 3.7: Export modal restyle (zip/bundle path)

**Files:**
- Modify: `web/components/detail/export-modal/export-modal.tsx`
- Modify: `web/components/detail/export-modal/export-format-sidebar.tsx`
- Modify: `web/components/detail/export-modal/export-options.tsx`
- Modify: `web/components/detail/export-modal/export-preview.tsx`

Keep functionality identical. Replace existing Tailwind + CSS-var combos so every `--border`, `--surface`, `--muted`, `--accent`, `--accent-foreground`, `--danger`, `--background` usage reads the new tokens (now aliased in `globals.css`). No component restructure.

- [ ] **Step 1: Swap modal wrapper to `<Dialog>`**

Inside `export-modal.tsx`, replace the top-level `<Modal>` (from `@/components/ui/modal`) wrapper with:

```tsx
import { Dialog } from "@/components/ui/dialog";

<Dialog open={open} onClose={onClose} labelledBy="export-modal-title" maxWidth={720}>
  {/* …header with id="export-modal-title" + existing body & footer… */}
</Dialog>
```

Delete any reference to `ModalHeader`/`ModalBody`/`ModalFooter` within this file; render header/body/footer inline inside the dialog.

- [ ] **Step 2: Retoken every inline style**

Across the four files, replace:
- `var(--overlay-1)` / `var(--overlay-2)` — keep (aliased in `globals.css`).
- `bg-surface` → keep (Tailwind token resolves via `@theme inline`).
- `bg-accent/15` → keep.
- Anything using the legacy mesh gradient on the modal background — remove (tokens now handle it).

- [ ] **Step 3: Build + manual QA**

Run: `cd web && npm run build` → green.

QA (manual):
1. Open bundle modal via Overflow menu.
2. Toggle formats in sidebar → preview updates.
3. Click "Export bundle" → download fires.

- [ ] **Step 4: Commit**

```bash
git add web/components/detail/export-modal
git commit -m "slice3: restyle export/bundle modal with new tokens"
```

### Task 3.8: TabRail (underline variant)

**Files:**
- Rewrite: `web/components/detail/tab-rail.tsx`

Ports the tab rail from `.design-ref/.../project/src/detail.jsx` (lines 17–51). Uses the `Tabs` primitive from Task 1.13.

- [ ] **Step 1: Rewrite**

```tsx
// web/components/detail/tab-rail.tsx
"use client";

import { List, Sparkles, Star, Text } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";

export type DetailTab = "summary" | "transcript" | "chapters" | "highlights";

export function TabRail({
  active,
  counts,
  onChange,
}: {
  active: DetailTab;
  counts: { transcript: number; chapters: number; highlights: number };
  onChange: (t: DetailTab) => void;
}) {
  const items: TabItem<DetailTab>[] = [
    { id: "summary",    label: "Summary",    icon: <Sparkles size={13} /> },
    { id: "transcript", label: "Transcript", icon: <Text size={13} />,  count: counts.transcript },
    { id: "chapters",   label: "Chapters",   icon: <List size={13} />,  count: counts.chapters },
    { id: "highlights", label: "Highlights", icon: <Star size={13} />,  count: counts.highlights },
  ];
  return (
    <div className="px-8 pt-4" style={{ background: "var(--bg)" }}>
      <Tabs items={items} active={active} onChange={onChange} variant="underline" />
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/detail/tab-rail.tsx
git commit -m "slice3: tab-rail uses new Tabs primitive"
```

### Task 3.9: Chapters + Highlights tab empty-states

**Files:**
- Modify: `web/components/detail/chapters-tab.tsx`
- Modify: `web/components/detail/highlights-tab.tsx`

- [ ] **Step 1: Chapters empty-state**

Keep existing logic. Swap the empty-state block to match mock (`.design-ref/.../project/src/detail.jsx` has a chapters card style around line 65 — use the mock's `ChaptersTab`). For the *empty* branch, render:

```tsx
<div className="flex flex-col items-center justify-center py-24 text-center">
  <div
    className="h-14 w-14 rounded-2xl flex items-center justify-center mb-4"
    style={{
      background: "var(--surface)",
      border: "1px dashed var(--border)",
      color: "var(--muted)",
    }}
  >
    <List size={20} />
  </div>
  <div className="font-serif text-[22px]" style={{ color: "var(--fg)" }}>
    No chapters yet
  </div>
  <div className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
    Click <span style={{ color: "var(--accent)" }}>Regenerate</span> to let the summarizer pick them.
  </div>
</div>
```

- [ ] **Step 2: Highlights empty-state**

Same pattern — replace existing empty state with mock's copy:

```tsx
<div className="flex flex-col items-center justify-center py-24 text-center">
  <div
    className="h-14 w-14 rounded-2xl flex items-center justify-center mb-4"
    style={{
      background: "var(--surface)",
      border: "1px dashed var(--border)",
      color: "var(--muted)",
    }}
  >
    <Star size={20} />
  </div>
  <div className="font-serif text-[22px]" style={{ color: "var(--fg)" }}>
    No highlights yet
  </div>
  <div className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
    Click <span style={{ color: "var(--accent)" }}>Regenerate</span> to let the summarizer pick standout quotes.
  </div>
</div>
```

- [ ] **Step 3: Commit**

```bash
git add web/components/detail/chapters-tab.tsx web/components/detail/highlights-tab.tsx
git commit -m "slice3: update chapters+highlights empty-states"
```

### Task 3.10: Rewire DetailShell to new PlayerBar + new TabRail

**Files:**
- Modify: `web/components/detail/detail-shell.tsx`
- Delete (later): `web/components/detail/detail-header.tsx`, `web/components/detail/player-bar.tsx` (old)

- [ ] **Step 1: Update imports + JSX**

Replace the `<DetailHeader>` + old `<PlayerBar>` + `<ExportModal>` block in `detail-shell.tsx` with:

```tsx
import { PlayerBar } from "./player/player-bar";
import { TabRail } from "./tab-rail";
import { ExportModal } from "./export-modal/export-modal";
// ...

const modelLabel = getModel(transcript.asrModel).label;
const duration = transcript.durationSec ? formatDuration(transcript.durationSec) : "—";

return (
  <div className="flex flex-1 flex-col">
    <PlayerBar
      transcriptId={transcript.id}
      title={transcript.title}
      lang={transcript.language}
      model={modelLabel}
      duration={duration}
      durationSec={transcript.durationSec ?? 0}
      currentTime={state.currentTime}
      playing={state.playing}
      speed={speed}
      waveRef={state.waveRef}
      src={`/api/transcriptions/${transcript.id}/audio`}
      folderId={transcript.folderId}
      onTogglePlay={() => {
        const ref = state.waveRef.current;
        if (!ref) return;
        if (state.playing) ref.pause(); else ref.play();
      }}
      onSkip={(delta) => state.seekAndPlay(Math.max(0, state.currentTime + delta))}
      onSpeedChange={(s) => {
        setSpeed(s);
        try { window.localStorage.setItem("scribe.detail.speed", String(s)); } catch {}
        state.waveRef.current?.setSpeed(s);
      }}
      onTimeUpdate={state.setCurrentTime}
      onPlayStateChange={(p) => state.setPlaying(p)}
      onOpenBundleExport={() => setExportOpen(true)}
      onRegenerate={() => stream.regenerate("big_summary")}
      onRename={/* existing rename handler */ () => {}}
      onDelete={/* existing delete handler */ () => {}}
    />

    {stream.asrFallback ? (
      <FallbackBanner requested={requestedAsrModel} used={stream.asrModel} reason={stream.fallbackReason} />
    ) : null}

    {/* existing progress / failure panels */}

    <TabRail
      active={state.activeTab}
      counts={{
        transcript: stream.segments.length,
        chapters: stream.chapters.length,
        highlights: stream.highlights.length,
      }}
      onChange={state.setActiveTab}
    />

    <section className="flex-1 px-8 py-6 pb-24">
      <div className="max-w-[1120px] mx-auto">
        {/* existing tab content */}
      </div>
    </section>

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
  </div>
);
```

- [ ] **Step 2: Ensure `state.setPlaying` exists**

Open `web/components/detail/use-detail-state.ts`. Add `setPlaying: (p: boolean) => void` if missing — thin wrapper around `setPlayingState`.

- [ ] **Step 3: Remove the old sticky player bar div**

Delete the `<div className="sticky z-10 border-b border-[var(--overlay-1)] px-6 py-3 backdrop-blur-xl">…</div>` wrapper and the old `<DetailHeader>`.

- [ ] **Step 4: Build**

Run: `cd web && npm run build`
Expected: green.

- [ ] **Step 5: Manual QA**

1. Open a finished transcript `/t/<id>`.
2. Play / pause / skip / speed all work.
3. Tab rail counts match actual segments/chapters/highlights.
4. Export popover downloads all format options (txt/srt/vtt/md/json work; pdf/docx download binary).
5. Overflow → bundle opens modal; bundle export downloads zip.
6. Move → picker modal.
7. Rename / Delete wired to existing handlers.

- [ ] **Step 6: Commit**

```bash
git add web/components/detail/detail-shell.tsx web/components/detail/use-detail-state.ts
git commit -m "slice3: rewire DetailShell to new PlayerBar + TabRail"
```

### Task 3.11: Remove deprecated detail components

**Files:**
- Delete: `web/components/detail/player-bar.tsx` (old)
- Delete: `web/components/detail/detail-header.tsx`

- [ ] **Step 1: Delete**

```bash
git rm web/components/detail/player-bar.tsx
git rm web/components/detail/detail-header.tsx
```

- [ ] **Step 2: Verify no imports remain**

```bash
grep -rn '"./detail-header"\|"./player-bar"' web/components/detail/ || echo "OK"
```

Expected: `OK`.

- [ ] **Step 3: Build**

Run: `cd web && npm run build`
Expected: green.

- [ ] **Step 4: Commit**

```bash
git commit -m "slice3: remove deprecated detail-header + old player-bar"
```

### Task 3.12: Slice 3 regression bar — export byte-diff

- [ ] **Step 1: Pre-slice baseline (skip if branch is not yet green)**

Before Slice 3's final push, generate a golden export on main branch:

```bash
# Skipped if pre-slice baseline already captured
# Example (run from a separate checkout on main@pre-slice-3):
# curl -o /tmp/golden.docx 'http://localhost:3000/api/transcriptions/<id>/export?fmt=docx&opts=<b64>'
```

- [ ] **Step 2: Post-slice check**

With slice 3 applied, regenerate the same export:

```bash
curl -o /tmp/current.docx 'http://localhost:3000/api/transcriptions/<id>/export?fmt=docx&opts=<same-b64>'
cmp /tmp/golden.docx /tmp/current.docx && echo "BYTE-IDENTICAL"
```

Expected: `BYTE-IDENTICAL`. If diff, investigate — must be identical on the Original content path.

- [ ] **Step 3: Slice 3 commit marker**

```bash
git commit --allow-empty -m "slice3: detail + player + export complete"
```

---

## Slice 4 — Summary rework

**Dependencies:** slices 1, 3. **Blocks:** slice 5 (translation wires into summary tab via the EN toggle stubbed here).

**Exit criteria:**
- New transcripts get `tldr_long` via single LLM call.
- Legacy transcripts without `tldr_long` render the 2-mode TldrCard (no switcher).
- Regenerate summary end-to-end on both legacy + new.
- Sub-tab switching smooth; `actionsState` persistence unchanged.

### Task 4.1: TDD — `test_big_summary_tldr_long`

**Files:**
- Create: `api/tests/test_big_summary_tldr_long.py`

- [ ] **Step 1: Write failing test**

```python
# api/tests/test_big_summary_tldr_long.py
from __future__ import annotations

from unittest.mock import patch

from api.asr import Segment
from api.insights import BigSummary, big_summary


FAKE_RESPONSE = {
    "tldr": "Short summary, three sentences.",
    "tldr_long": (
        "First paragraph of the long summary.\n\n"
        "Second paragraph of the long summary.\n\n"
        "Third paragraph of the long summary."
    ),
    "key_points": [
        {"title": "Intro",   "detail": "Intro detail.",   "time": 0.0},
        {"title": "Middle",  "detail": "Middle detail.",  "time": 10.0},
        {"title": "Closing", "detail": "Closing detail.", "time": 20.0},
    ],
    "actions":   [{"text": "Do X"}],
    "questions": ["What is X?"],
}


def _fake_chat(_prompt: str, *, strict: bool = False) -> str:  # noqa: ARG001
    import json
    return json.dumps(FAKE_RESPONSE)


def _segs() -> list[Segment]:
    return [
        Segment(start=0.0,  end=5.0,  text="Intro text.",   words=[]),
        Segment(start=10.0, end=15.0, text="Middle text.",  words=[]),
        Segment(start=20.0, end=25.0, text="Closing text.", words=[]),
    ]


def test_big_summary_includes_tldr_long():
    with patch("api.insights._chat", _fake_chat):
        out: BigSummary | None = big_summary(_segs())
    assert out is not None
    assert out.tldr_long is not None
    assert out.tldr_long.count("\n\n") == 2


def test_legacy_big_summary_without_tldr_long_still_parses():
    legacy = {**FAKE_RESPONSE}
    legacy.pop("tldr_long")
    def _chat(_p: str, *, strict: bool = False) -> str:  # noqa: ARG001
        import json
        return json.dumps(legacy)
    with patch("api.insights._chat", _chat):
        out = big_summary(_segs())
    assert out is not None
    assert out.tldr_long is None
```

- [ ] **Step 2: Run — expect fail**

Run: `cd api && pytest tests/test_big_summary_tldr_long.py -v`
Expected: `FAILED` — `BigSummary` does not yet have `tldr_long`.

### Task 4.2: Extend Pydantic `BigSummary` + prompt

**Files:**
- Modify: `api/insights.py`

- [ ] **Step 1: Add `tldr_long` field**

In `api/insights.py`, inside `class BigSummary`:

```python
class BigSummary(BaseModel):
    tldr: str = Field(min_length=1)
    tldr_long: str | None = None
    key_points: list[KeyPoint] = Field(min_length=3, max_length=7)
    actions: list[ActionItem] = Field(max_length=10)
    questions: list[str] = Field(max_length=8)
```

- [ ] **Step 2: Extend the prompt**

Inside `big_summary()`, replace the prompt block with:

```python
prompt = (
    "Read this transcript outline and produce a big summary.\n\n"
    "TL;DR: 3–6 sentences in the source language, no editorialization.\n"
    "tldr_long: a longer 3–6 PARAGRAPH narrative in the source language. "
    "Separate paragraphs with a blank line (\\n\\n). "
    "Do NOT repeat the TL;DR verbatim; expand on context, reasoning, and nuance. "
    "Each paragraph 2–5 sentences.\n"
    "key_points: 3–7 items. Each has title (<=120 chars), detail (1–3 sentences), "
    "and time (seconds) that MUST equal one of the listed segment starts. "
    "Order chronologically.\n"
    "actions: up to 10 commitments inferred from speakers. Empty list OK.\n"
    "questions: up to 8 core questions the discussion addressed. "
    "Empty list for monologues.\n\n"
    'Respond as JSON: {"tldr":"...","tldr_long":"p1\\n\\np2\\n\\np3",'
    '"key_points":[{"title":"...","detail":"...","time":N}], '
    '"actions":[{"text":"..."}], "questions":["..."]}\n\n'
    "Outline (index | start | end | text):\n"
    + "\n".join(f"{o['i']} | {o['start']} | {o['end']} | {o['text']}" for o in outline)
)
```

- [ ] **Step 3: Preserve `tldr_long` through post-processing**

Inside the retry loop where `snapped: list[KeyPoint] = []` is built, when constructing the final `BigSummary`, pass through `parsed.tldr_long`:

```python
if 3 <= len(snapped) <= 7:
    return BigSummary(
        tldr=parsed.tldr,
        tldr_long=parsed.tldr_long,   # NEW
        key_points=snapped,
        actions=parsed.actions,
        questions=parsed.questions,
    )
```

- [ ] **Step 4: Run tests**

```bash
cd api && pytest tests/test_big_summary_tldr_long.py -v
```

Expected: both tests PASS.

- [ ] **Step 5: Commit**

```bash
git add api/insights.py api/tests/test_big_summary_tldr_long.py
git commit -m "slice4: BigSummary gains tldr_long (optional), prompt extended"
```

### Task 4.3: TypeScript type + parser for `tldr_long`

**Files:**
- Modify: `web/lib/big-summary.ts`

- [ ] **Step 1: Extend types**

```ts
// Append/modify in web/lib/big-summary.ts
export type BigSummary = {
  tldr: string;
  tldrLong?: string | null;   // NEW — optional, may be missing on legacy rows
  keyPoints: KeyPoint[];
  actions: ActionItem[];
  questions: string[];
};
```

- [ ] **Step 2: Extend the Zod-style parser**

Find `parseBigSummary()`. Add the field:

```ts
function isBigSummaryShape(v: unknown): v is RawBigSummary {
  // ...existing checks...
  // tldr_long optional — accept string | null | undefined
  if (v && typeof v === "object" && "tldr_long" in (v as Record<string, unknown>)) {
    const tl = (v as Record<string, unknown>).tldr_long;
    if (tl !== null && tl !== undefined && typeof tl !== "string") return false;
  }
  return true; // keep existing checks chained
}
```

And in the mapper:

```ts
return {
  tldr: raw.tldr,
  tldrLong: typeof raw.tldr_long === "string" ? raw.tldr_long : null,
  keyPoints: raw.key_points.map(...),
  actions: raw.actions.map(...),
  questions: raw.questions,
};
```

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/lib/big-summary.ts
git commit -m "slice4: TS BigSummary gains tldrLong"
```

### Task 4.4: TldrCard — 3-mode switcher

**Files:**
- Create: `web/components/detail/summary/tldr-card.tsx`

Ports `TldrCard` from `.design-ref/.../project/src/summary.jsx` (lines 80–192).

- [ ] **Step 1: Create**

```tsx
// web/components/detail/summary/tldr-card.tsx
"use client";

import { ChevronDown, ChevronUp, Copy, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";

type Mode = "tldr" | "brief" | "full";

export function TldrCard({
  short,
  long,
}: {
  short: string;
  long?: string | null;
}) {
  const hasLong = !!long && long.trim().length > 0;
  const [mode, setMode] = useState<Mode>("tldr");

  const paragraphs = useMemo(
    () => (hasLong ? (long as string).split(/\n\n+/) : [short]),
    [long, hasLong, short],
  );
  const briefCutoff = 2;
  const briefText = paragraphs.slice(0, briefCutoff).join("\n\n");
  const text = mode === "tldr" ? short : mode === "brief" ? briefText : (long as string);
  const isClamped = mode === "brief" && paragraphs.length > briefCutoff;
  const wordCount = text.trim().split(/\s+/).length;

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {}
  };

  return (
    <div
      className="relative rounded-2xl overflow-hidden"
      style={{
        background: "color-mix(in srgb, var(--accent) 6%, var(--surface))",
        border: "1px solid color-mix(in srgb, var(--accent) 25%, var(--border))",
      }}
    >
      <div
        className="absolute top-0 right-0 w-48 h-48 rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--accent) 18%, transparent) 0%, transparent 70%)",
          transform: "translate(30%, -40%)",
        }}
      />

      <div className="relative px-5 pt-5 pb-0">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Sparkles size={13} style={{ color: "var(--accent)" }} />
          <span
            className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: "var(--accent)" }}
          >
            Summary
          </span>
          {hasLong ? (
            <div
              className="ml-2 inline-flex p-0.5 rounded-md"
              style={{
                background: "color-mix(in srgb, var(--bg) 40%, transparent)",
                border: "1px solid color-mix(in srgb, var(--accent) 20%, var(--border))",
              }}
            >
              <LenTab active={mode === "tldr"}  onClick={() => setMode("tldr")}  label="TL;DR" />
              <LenTab active={mode === "brief"} onClick={() => setMode("brief")} label="Brief" />
              <LenTab active={mode === "full"}  onClick={() => setMode("full")}  label="Full" />
            </div>
          ) : null}
          <span
            className="ml-auto text-[10.5px] font-mono"
            style={{ color: "var(--muted)" }}
          >
            {wordCount} words · ~{Math.max(1, Math.round(wordCount / 220))} min
          </span>
        </div>
      </div>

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
        {isClamped ? (
          <div
            className="pointer-events-none absolute left-0 right-0 bottom-0 h-16"
            style={{
              background:
                "linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--accent) 6%, var(--surface)) 100%)",
            }}
          />
        ) : null}
      </div>

      <div className="relative px-5 pt-3 pb-4 flex items-center gap-2">
        {hasLong && mode !== "full" ? (
          <button
            type="button"
            onClick={() => setMode("full")}
            className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors"
            style={{
              background: "color-mix(in srgb, var(--accent) 14%, transparent)",
              color: "var(--accent)",
            }}
          >
            <ChevronDown size={11} />
            Read full summary
          </button>
        ) : null}
        {hasLong && mode === "full" ? (
          <button
            type="button"
            onClick={() => setMode("tldr")}
            className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <ChevronUp size={11} />
            Collapse
          </button>
        ) : null}
        <div className="flex-1" />
        <button
          type="button"
          onClick={copy}
          className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          title="Copy"
          aria-label="Copy summary"
        >
          <Copy size={12} />
        </button>
      </div>
    </div>
  );
}

function LenTab({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-6 px-2.5 rounded text-[10.5px] font-semibold font-mono uppercase tracking-wider transition-all"
      style={{
        background: active ? "var(--accent)" : "transparent",
        color: active ? "var(--accent-fg)" : "var(--muted)",
      }}
    >
      {label}
    </button>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/detail/summary/tldr-card.tsx
git commit -m "slice4: TldrCard with TL;DR/Brief/Full switcher"
```

### Task 4.5: KeyPointCard + Overview

**Files:**
- Create: `web/components/detail/summary/key-point-card.tsx`
- Create: `web/components/detail/summary/overview.tsx`

Ports `KeyPoint` + `Overview` from `.design-ref/.../project/src/summary.jsx` (lines 195–257).

- [ ] **Step 1: KeyPointCard**

```tsx
// web/components/detail/summary/key-point-card.tsx
"use client";

import { Play } from "lucide-react";
import { formatDuration } from "@/lib/format";
import type { KeyPoint } from "@/lib/big-summary";

export function KeyPointCard({
  k,
  index,
  translated,
  translatedTitle,
  onSeek,
}: {
  k: KeyPoint;
  index: number;
  translated: boolean;
  translatedTitle?: string;
  onSeek: (sec: number) => void;
}) {
  const n = String(index + 1).padStart(2, "0");
  const showTitle = translated && translatedTitle ? translatedTitle : k.title;
  const showBilingual = translated && translatedTitle && translatedTitle !== k.title;
  return (
    <div
      className="group flex gap-4 p-4 rounded-xl transition-all"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <div
        className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg font-mono text-[11px] font-bold"
        style={{
          background: "color-mix(in srgb, var(--accent) 12%, transparent)",
          color: "var(--accent)",
        }}
      >
        {n}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="font-semibold text-[14px]" style={{ color: "var(--fg)" }}>
            {showTitle}
          </span>
          {showBilingual ? (
            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
              · {k.title}
            </span>
          ) : null}
        </div>
        <p className="text-[13px] leading-relaxed" style={{ color: "var(--muted)" }}>
          {k.detail}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onSeek(k.time)}
        className="shrink-0 self-start h-7 px-2 flex items-center gap-1 rounded-md text-[11px] font-mono tabular-nums opacity-60 group-hover:opacity-100 transition-opacity"
        style={{ background: "var(--surface-2)", color: "var(--accent)" }}
        aria-label={`Jump to ${formatDuration(k.time)}`}
      >
        <Play size={10} />
        {formatDuration(k.time)}
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Overview**

```tsx
// web/components/detail/summary/overview.tsx
"use client";

import { List } from "lucide-react";
import { TldrCard } from "./tldr-card";
import { KeyPointCard } from "./key-point-card";
import type { BigSummary } from "@/lib/big-summary";

export function Overview({
  summary,
  translated,
  translatedTldrShort,
  translatedTldrLong,
  translatedKeyPointTitles,
  onSeek,
}: {
  summary: BigSummary;
  translated: boolean;
  translatedTldrShort?: string | null;
  translatedTldrLong?: string | null;
  translatedKeyPointTitles?: Record<number, string>;
  onSeek: (sec: number) => void;
}) {
  const short = translated && translatedTldrShort ? translatedTldrShort : summary.tldr;
  const long =
    translated && translatedTldrLong
      ? translatedTldrLong
      : !translated
      ? summary.tldrLong ?? null
      : null;

  return (
    <div className="space-y-6">
      <TldrCard short={short} long={long} />
      <div>
        <div className="flex items-center gap-2 mb-3">
          <List size={12} style={{ color: "var(--muted)" }} />
          <span
            className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: "var(--muted)" }}
          >
            Key points · {summary.keyPoints.length}
          </span>
          <div className="flex-1 h-px" style={{ background: "var(--border)" }} />
        </div>
        <div className="space-y-2">
          {summary.keyPoints.map((k, i) => (
            <KeyPointCard
              key={i}
              k={k}
              index={i}
              translated={translated}
              translatedTitle={translatedKeyPointTitles?.[i]}
              onSeek={onSeek}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add web/components/detail/summary/key-point-card.tsx web/components/detail/summary/overview.tsx
git commit -m "slice4: Overview + KeyPointCard with translate-aware titles"
```

### Task 4.6: Actions + Q&A + Quotes

**Files:**
- Create: `web/components/detail/summary/actions.tsx`
- Create: `web/components/detail/summary/qa.tsx`
- Create: `web/components/detail/summary/quotes.tsx`

- [ ] **Step 1: Actions**

Preserve `actionsState` behavior from the existing `actions-section.tsx`. Rewrite with new tokens:

```tsx
// web/components/detail/summary/actions.tsx
"use client";

import { Check } from "lucide-react";
import type { BigSummary } from "@/lib/big-summary";

export function Actions({
  summary,
  actionsState,
  onToggle,
}: {
  summary: BigSummary;
  actionsState: Record<string, boolean>;
  onToggle: (index: number, next: boolean) => void;
}) {
  return (
    <div className="space-y-2">
      {summary.actions.map((a, i) => {
        const done = !!actionsState[String(i)];
        return (
          <div
            key={i}
            className="flex items-start gap-3 p-4 rounded-xl"
            style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
          >
            <button
              type="button"
              onClick={() => onToggle(i, !done)}
              className="h-5 w-5 shrink-0 mt-0.5 rounded flex items-center justify-center"
              style={{
                border: done
                  ? "1.5px solid var(--accent)"
                  : "1.5px solid var(--border)",
                background: done ? "var(--accent)" : "transparent",
                color: done ? "var(--accent-fg)" : "transparent",
              }}
              aria-pressed={done}
              aria-label={done ? "Mark not done" : "Mark done"}
            >
              <Check size={11} />
            </button>
            <span
              className="text-[13.5px] leading-relaxed"
              style={{
                color: "var(--fg)",
                textDecoration: done ? "line-through" : "none",
                opacity: done ? 0.6 : 1,
              }}
            >
              {a.text}
            </span>
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Q&A**

```tsx
// web/components/detail/summary/qa.tsx
import type { BigSummary } from "@/lib/big-summary";

export function QA({ summary }: { summary: BigSummary }) {
  // BigSummary.questions is a list of strings today.
  // We render each as a question card with the verbatim text, no separate A.
  return (
    <div className="space-y-3">
      {summary.questions.map((q, i) => (
        <div
          key={i}
          className="p-4 rounded-xl"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <div className="flex items-start gap-2.5 mb-2">
            <span
              className="font-mono text-[10px] font-bold mt-1 px-1.5 py-0.5 rounded"
              style={{
                background: "color-mix(in srgb, var(--lilac) 20%, transparent)",
                color: "var(--lilac)",
              }}
            >
              Q
            </span>
            <span className="font-semibold text-[13.5px]" style={{ color: "var(--fg)" }}>
              {q}
            </span>
          </div>
        </div>
      ))}
      {summary.questions.length === 0 ? (
        <EmptyPanel label="No questions captured for this transcript." />
      ) : null}
    </div>
  );
}

function EmptyPanel({ label }: { label: string }) {
  return (
    <div
      className="p-6 rounded-xl text-center text-[12.5px]"
      style={{
        background: "var(--surface)",
        border: "1px dashed var(--border)",
        color: "var(--muted)",
      }}
    >
      {label}
    </div>
  );
}
```

- [ ] **Step 3: Quotes**

Use `highlights` as the Quotes source (LLM-picked quotes — aligns with spec §2 decision to keep LLM highlights).

```tsx
// web/components/detail/summary/quotes.tsx
import { Quote as QuoteIcon } from "lucide-react";
import type { Highlight } from "@/lib/insights";
import { formatDuration } from "@/lib/format";

export function Quotes({ highlights }: { highlights: Highlight[] }) {
  if (highlights.length === 0) {
    return (
      <div
        className="p-6 rounded-xl text-center text-[12.5px]"
        style={{
          background: "var(--surface)",
          border: "1px dashed var(--border)",
          color: "var(--muted)",
        }}
      >
        No quotes yet. Click Regenerate on the Highlights tab.
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {highlights.map((q, i) => (
        <div
          key={i}
          className="p-5 rounded-xl relative"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <QuoteIcon
            size={20}
            style={{
              color: "color-mix(in srgb, var(--accent) 50%, transparent)",
              position: "absolute",
              top: 14,
              left: 14,
            }}
          />
          <p
            className="font-serif italic text-[18px] leading-snug pl-7"
            style={{ color: "var(--fg)" }}
          >
            “{q.text}”
          </p>
          <div
            className="pl-7 mt-2 font-mono text-[11px]"
            style={{ color: "var(--accent)" }}
          >
            {formatDuration(q.start)}
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add web/components/detail/summary/actions.tsx web/components/detail/summary/qa.tsx web/components/detail/summary/quotes.tsx
git commit -m "slice4: Actions, QA, Quotes sub-tab contents"
```

### Task 4.7: SideRail — At a glance + Full quotes

**Files:**
- Create: `web/components/detail/summary/side-rail.tsx`

Ports `Glance` + `FullQuotes` from `.design-ref/.../project/src/summary.jsx` (lines 326–376).

- [ ] **Step 1: Create**

```tsx
// web/components/detail/summary/side-rail.tsx
import type { BigSummary } from "@/lib/big-summary";
import type { Highlight } from "@/lib/insights";
import { formatDuration } from "@/lib/format";

export function SideRail({
  summary,
  highlights,
  durationSec,
  language,
  speakerCount,
  chapterCount,
}: {
  summary: BigSummary;
  highlights: Highlight[];
  durationSec: number | null;
  language: string | null;
  speakerCount: number;
  chapterCount: number;
}) {
  const words = (summary.tldrLong ?? summary.tldr).trim().split(/\s+/).length;
  const readingMin = Math.max(1, Math.round(words / 220));
  const stats: { label: string; value: string; mono: boolean }[] = [
    { label: "Duration",     value: durationSec ? formatDuration(durationSec) : "—", mono: true },
    { label: "Words",        value: words.toLocaleString(),                            mono: true },
    { label: "Speakers",     value: String(speakerCount),                              mono: true },
    { label: "Language",     value: (language ?? "—").toUpperCase(),                   mono: true },
    { label: "Chapters",     value: String(chapterCount),                              mono: true },
    { label: "Reading time", value: `~${readingMin} min`,                              mono: false },
  ];

  return (
    <aside className="w-[260px] shrink-0 space-y-4">
      <div
        className="p-4 rounded-xl"
        style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
      >
        <div
          className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-3"
          style={{ color: "var(--muted)" }}
        >
          At a glance
        </div>
        <div className="space-y-2">
          {stats.map((s) => (
            <div key={s.label} className="flex items-baseline justify-between">
              <span className="text-[12px]" style={{ color: "var(--muted)" }}>
                {s.label}
              </span>
              <span
                className={`text-[12.5px] ${s.mono ? "font-mono tabular-nums" : ""} font-semibold`}
                style={{ color: "var(--fg)" }}
              >
                {s.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {highlights.length > 0 ? (
        <div
          className="p-4 rounded-xl"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <div
            className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-3"
            style={{ color: "var(--muted)" }}
          >
            Full quotes
          </div>
          <div className="space-y-3">
            {highlights.map((h, i) => (
              <div key={i} className="text-[12px] leading-relaxed">
                <div className="font-serif italic" style={{ color: "var(--fg)" }}>
                  “{h.text}”
                </div>
                <div
                  className="mt-0.5 font-mono text-[10.5px]"
                  style={{ color: "var(--accent)" }}
                >
                  {formatDuration(h.start)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/detail/summary/side-rail.tsx
git commit -m "slice4: SideRail (At a glance + Full quotes)"
```

### Task 4.8: Summary tab — compose + sub-tabs + translate toggle stub

**Files:**
- Rewrite: `web/components/detail/summary-tab.tsx` → `web/components/detail/summary/tab.tsx`

Ports `Summary` wrapper from `.design-ref/.../project/src/summary.jsx` (lines 1–78).

- [ ] **Step 1: Create the new tab**

```tsx
// web/components/detail/summary/tab.tsx
"use client";

import { CheckCircle, FileText, Languages, MessageCircleQuestion, Quote, RefreshCw } from "lucide-react";
import { useState } from "react";
import type { BigSummary } from "@/lib/big-summary";
import type { Chapter, Highlight } from "@/lib/insights";
import type { Segment } from "@/lib/segments";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { Overview } from "./overview";
import { Actions } from "./actions";
import { QA } from "./qa";
import { Quotes } from "./quotes";
import { SideRail } from "./side-rail";

type Sub = "overview" | "actions" | "qa" | "quotes";

export function SummaryTab({
  summary,
  actionsState,
  state,
  segments,
  chapters,
  highlights,
  language,
  durationSec,
  onJump,
  onRegenerate,
  onToggleAction,
}: {
  summary: BigSummary | null;
  actionsState: Record<string, boolean>;
  state: "idle" | "loading" | "error";
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  language: string | null;
  durationSec: number | null;
  onJump: (sec: number) => void;
  onRegenerate: () => void;
  onToggleAction: (index: number, next: boolean) => void;
}) {
  const [sub, setSub] = useState<Sub>("overview");
  const [translated, setTranslated] = useState(false);  // stub: enabled in slice 5

  if (!summary) {
    return (
      <EmptyOrLoading state={state} onRegenerate={onRegenerate} />
    );
  }

  const speakerCount = new Set(segments.map((s) => s.speaker).filter(Boolean) as string[]).size;

  const items: TabItem<Sub>[] = [
    { id: "overview", label: "Overview", icon: <FileText size={12} /> },
    { id: "actions",  label: "Actions",  icon: <CheckCircle size={12} /> },
    { id: "qa",       label: "Q&A",      icon: <MessageCircleQuestion size={12} /> },
    { id: "quotes",   label: "Quotes",   icon: <Quote size={12} /> },
  ];

  return (
    <div className="flex gap-6">
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-5">
          <Tabs items={items} active={sub} onChange={setSub} variant="segment" />
          <div className="flex items-center gap-2">
            <Tooltip label="Translation lands in the next slice" side="bottom">
              <button
                type="button"
                disabled
                onClick={() => setTranslated((v) => !v)}
                className="h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[11.5px] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                style={{
                  background: translated
                    ? "color-mix(in srgb, var(--accent) 14%, transparent)"
                    : "var(--surface)",
                  border: "1px solid var(--border)",
                  color: translated ? "var(--accent)" : "var(--muted)",
                }}
              >
                <Languages size={12} />
                {translated ? "EN" : "Original"}
              </button>
            </Tooltip>
            <button
              type="button"
              onClick={onRegenerate}
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[11.5px] font-medium hover:bg-[var(--surface-2)]"
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--muted)",
              }}
            >
              <RefreshCw size={11} />
              Regenerate
            </button>
          </div>
        </div>

        {sub === "overview" ? (
          <Overview summary={summary} translated={translated} onSeek={onJump} />
        ) : sub === "actions" ? (
          <Actions summary={summary} actionsState={actionsState} onToggle={onToggleAction} />
        ) : sub === "qa" ? (
          <QA summary={summary} />
        ) : (
          <Quotes highlights={highlights} />
        )}
      </div>

      <SideRail
        summary={summary}
        highlights={highlights}
        durationSec={durationSec}
        language={language}
        speakerCount={speakerCount}
        chapterCount={chapters.length}
      />
    </div>
  );
}

function EmptyOrLoading({
  state,
  onRegenerate,
}: {
  state: "idle" | "loading" | "error";
  onRegenerate: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div
        className="h-14 w-14 rounded-2xl flex items-center justify-center mb-4"
        style={{
          background: "var(--surface)",
          border: "1px dashed var(--border)",
          color: "var(--muted)",
        }}
      >
        <FileText size={20} />
      </div>
      <div className="font-serif text-[22px]" style={{ color: "var(--fg)" }}>
        {state === "loading" ? "Summarizing…" : state === "error" ? "Summary unavailable" : "No summary yet"}
      </div>
      <div className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
        {state === "loading"
          ? "Hold tight — the model is thinking."
          : "Click Regenerate to build a summary from the transcript."}
      </div>
      <button
        type="button"
        onClick={onRegenerate}
        className="mt-4 h-9 px-3.5 rounded-lg text-[13px] font-semibold"
        style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
      >
        Regenerate
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Rewire DetailShell to new SummaryTab path**

Update import in `web/components/detail/detail-shell.tsx`:

```tsx
import { SummaryTab } from "./summary/tab";
```

And pass `onToggleAction` (wired to existing `stream.toggleAction(i, next)` — if that method doesn't exist in `use-transcription-stream.ts`, add it as a wrapper around the existing PATCH to `/api/transcriptions/[id]` with `actionsState`).

- [ ] **Step 3: Delete old files**

```bash
git rm web/components/detail/summary-tab.tsx
git rm web/components/detail/summary/actions-section.tsx 2>/dev/null || true
git rm web/components/detail/summary/key-point-card.tsx.bak 2>/dev/null || true
git rm web/components/detail/summary/questions-section.tsx 2>/dev/null || true
git rm web/components/detail/summary/summary-side-rail.tsx 2>/dev/null || true
git rm web/components/detail/summary/tldr-block.tsx 2>/dev/null || true
```

Then verify no imports remain:

```bash
grep -rn 'summary-tab\|actions-section\|questions-section\|summary-side-rail\|tldr-block' web/ || echo "OK"
```

- [ ] **Step 4: Build**

Run: `cd web && npm run build`
Expected: green.

- [ ] **Step 5: Manual QA**

1. Open a transcript with existing summary — Overview renders.
2. Click Actions → checkboxes work, state persists after reload.
3. Click Q&A → lists questions.
4. Click Quotes → shows LLM highlights.
5. TL;DR/Brief/Full switcher works on a new transcript with `tldr_long`; on a legacy one, switcher is hidden.
6. Regenerate triggers existing `/insights/big_summary` path.
7. EN toggle is visible but disabled with tooltip.

- [ ] **Step 6: Commit**

```bash
git add web/components/detail/summary web/components/detail/detail-shell.tsx web/components/detail/use-transcription-stream.ts
git commit -m "slice4: SummaryTab rewritten with sub-tabs + translate toggle stubbed"
```

### Task 4.9: Slice 4 smoke + commit marker

- [ ] **Step 1: Build + backend tests**

```bash
cd web && npm run lint && npx tsc --noEmit && npm run build
cd ../api && pytest -v
```

- [ ] **Step 2: Commit marker**

```bash
cd .. && git commit --allow-empty -m "slice4: summary rework complete"
```

---

## Slice 5 — Translation subsystem

**Dependencies:** slices 1, 3, 4. **Blocks:** slice 6 (Settings Defaults section shows translation-provider picker).

**Exit criteria:**
- Russian transcript → switching to Translation streams + caches.
- Reload → hits cache instantly.
- Retranslate → deletes row, re-streams.
- Summary EN toggle wired.
- Side-by-side: two columns, timestamps aligned.
- Force LLM unreachable → red banner, Original still works.
- Retranscribe deletes stale translation rows.

### Task 5.1: Prisma migration — `Translation` table

**Files:**
- Modify: `web/prisma/schema.prisma`
- Create: `web/prisma/migrations/20260421010000_translation_cache/migration.sql`

- [ ] **Step 1: Add model**

Append to `web/prisma/schema.prisma`:

```prisma
model Translation {
  id           String   @id @default(cuid())
  transcriptId String
  transcript   Transcript @relation(fields: [transcriptId], references: [id], onDelete: Cascade)

  targetLang   String
  provider     String
  sourceLang   String

  segmentsJson Json

  tldrShort      String?
  tldrLong       String?
  keyPointTitles Json?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([transcriptId, targetLang, provider])
  @@index([transcriptId])
}
```

And add relation on `Transcript`:

```prisma
model Transcript {
  // …existing fields…
  translations Translation[]
}
```

- [ ] **Step 2: Generate + apply**

```bash
cd web && npx prisma migrate dev --name translation_cache
```

Expected: migration file created, DB updated, client regenerated.

- [ ] **Step 3: Validate**

```bash
cd web && npx prisma validate
```
Expected: valid.

- [ ] **Step 4: Commit**

```bash
git add web/prisma/schema.prisma web/prisma/migrations/20260421010000_translation_cache
git commit -m "slice5: add Translation cache table"
```

### Task 5.2: Translator Protocol + registry

**Files:**
- Create: `api/translators/__init__.py`
- Create: `api/translators/base.py`

- [ ] **Step 1: base.py**

```python
# api/translators/base.py
from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass
class TranslateItem:
    id: int
    text: str
    failed: bool = False


class BackendError(RuntimeError):
    """Raised when a translation backend fails after its internal retries."""


class TranslationBackend(Protocol):
    id: str
    label: str
    # list of (source, target) language codes the backend supports
    supported_pairs: list[tuple[str, str]]

    def translate_batch(
        self,
        items: list[TranslateItem],
        source_lang: str,
        target_lang: str,
    ) -> list[TranslateItem]:
        ...
```

- [ ] **Step 2: __init__.py (registry)**

```python
# api/translators/__init__.py
from __future__ import annotations

from . import llm as _llm, riva as _riva
from .base import BackendError, TranslateItem, TranslationBackend

_REGISTRY: dict[str, TranslationBackend] = {}


def register(backend: TranslationBackend) -> None:
    _REGISTRY[backend.id] = backend


def get(backend_id: str) -> TranslationBackend:
    try:
        return _REGISTRY[backend_id]
    except KeyError as exc:
        raise BackendError(f"Unknown translation backend: {backend_id}") from exc


def catalog() -> list[TranslationBackend]:
    return list(_REGISTRY.values())


def list_providers() -> list[dict]:
    import os
    out: list[dict] = []
    for b in _REGISTRY.values():
        # Riva NMT hidden unless explicitly enabled.
        if b.id == "riva" and os.getenv("RIVA_NMT_ENABLED") != "1":
            continue
        out.append({
            "id": b.id,
            "label": b.label,
            "supported_pairs": [{"from": s, "to": t} for (s, t) in b.supported_pairs],
        })
    return out


# Register built-in backends on import.
register(_llm.LLMBackend())
register(_riva.RivaNMTBackend())

__all__ = [
    "BackendError",
    "TranslateItem",
    "TranslationBackend",
    "register",
    "get",
    "catalog",
    "list_providers",
]
```

- [ ] **Step 3: Commit after next two tasks** (backend files are needed to import successfully).

### Task 5.3: LLM backend

**Files:**
- Create: `api/translators/llm.py`

- [ ] **Step 1: Implement**

```python
# api/translators/llm.py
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

    _MAX_BATCH_CHARS = 3500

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
```

- [ ] **Step 2: Commit later** (with riva.py).

### Task 5.4: Riva NMT stub

**Files:**
- Create: `api/translators/riva.py`

- [ ] **Step 1: Stub body**

```python
# api/translators/riva.py
from __future__ import annotations

from .base import TranslateItem


class RivaNMTBackend:
    id = "riva"
    label = "NVIDIA Riva NMT (riva-translate-1.6b)"
    # Values are placeholders that match the public NIM function signature.
    function_id = "0778f2eb-b64d-45e7-acae-7dd9b9b35b4d"
    endpoint = "grpc.nvcf.nvidia.com:443"

    supported_pairs: list[tuple[str, str]] = [
        ("en", "de"), ("en", "fr"), ("en", "es"), ("en", "ru"),
        ("de", "en"), ("fr", "en"), ("es", "en"), ("ru", "en"),
    ]

    def translate_batch(
        self,
        items: list[TranslateItem],
        source_lang: str,
        target_lang: str,
    ) -> list[TranslateItem]:
        raise NotImplementedError(
            "Riva NMT backend is stubbed; enable in a future slice via RIVA_NMT_ENABLED=1.",
        )
```

- [ ] **Step 2: Commit**

```bash
git add api/translators
git commit -m "slice5: translator Protocol + LLM backend + Riva stub + registry"
```

### Task 5.5: TDD — `test_translator_protocol`

**Files:**
- Create: `api/tests/test_translator_protocol.py`

- [ ] **Step 1: Write test**

```python
# api/tests/test_translator_protocol.py
from __future__ import annotations

from api import translators as T
from api.translators.base import TranslateItem


def test_catalog_includes_llm_and_riva():
    ids = {b.id for b in T.catalog()}
    assert "llm" in ids
    assert "riva" in ids


def test_get_roundtrip():
    assert T.get("llm").id == "llm"
    assert T.get("riva").id == "riva"


def test_list_providers_hides_riva_by_default(monkeypatch):
    monkeypatch.delenv("RIVA_NMT_ENABLED", raising=False)
    ids = {p["id"] for p in T.list_providers()}
    assert "llm" in ids
    assert "riva" not in ids


def test_list_providers_shows_riva_when_enabled(monkeypatch):
    monkeypatch.setenv("RIVA_NMT_ENABLED", "1")
    ids = {p["id"] for p in T.list_providers()}
    assert "riva" in ids


def test_register_fake_backend():
    class Fake:
        id = "fake-xyz"
        label = "Fake"
        supported_pairs = [("ru", "en")]

        def translate_batch(self, items, source_lang, target_lang):
            return [TranslateItem(id=it.id, text=it.text.upper()) for it in items]

    T.register(Fake())
    assert T.get("fake-xyz").id == "fake-xyz"
    out = T.get("fake-xyz").translate_batch(
        [TranslateItem(id=1, text="hi")], "ru", "en",
    )
    assert out[0].text == "HI"
```

- [ ] **Step 2: Run — expect PASS**

```bash
cd api && pytest tests/test_translator_protocol.py -v
```

Expected: all tests green.

- [ ] **Step 3: Commit**

```bash
git add api/tests/test_translator_protocol.py
git commit -m "slice5: translator protocol/registry tests"
```

### Task 5.6: TDD — LLM backend retry

**Files:**
- Create: `api/tests/test_llm_backend_retry.py`

- [ ] **Step 1: Write test**

```python
# api/tests/test_llm_backend_retry.py
from __future__ import annotations

from unittest.mock import patch

import pytest

from api.translators.base import BackendError, TranslateItem
from api.translators.llm import LLMBackend


def test_second_attempt_recovers_invalid_json():
    calls = {"n": 0}

    def fake_chat(_self, _prompt, *, strict):  # noqa: ARG001
        calls["n"] += 1
        if calls["n"] == 1:
            return "not json"
        return '{"items":[{"id":1,"text":"translated"}]}'

    backend = LLMBackend()
    with patch.object(LLMBackend, "_chat", fake_chat):
        out = backend.translate_batch(
            [TranslateItem(id=1, text="оригинал")], "ru", "en",
        )
    assert out[0].text == "translated"
    assert out[0].failed is False
    assert calls["n"] == 2


def test_three_total_failures_raises():
    def fake_chat(_self, _prompt, *, strict):  # noqa: ARG001
        return "still not json"

    backend = LLMBackend()
    with patch.object(LLMBackend, "_chat", fake_chat):
        with pytest.raises(BackendError):
            backend.translate_batch(
                [TranslateItem(id=1, text="x")], "ru", "en",
            )


def test_missing_id_marked_failed_keeps_original():
    def fake_chat(_self, _prompt, *, strict):  # noqa: ARG001
        # Returns valid JSON but omits id=2.
        return '{"items":[{"id":1,"text":"one"}]}'

    backend = LLMBackend()
    with patch.object(LLMBackend, "_chat", fake_chat):
        out = backend.translate_batch(
            [
                TranslateItem(id=1, text="один"),
                TranslateItem(id=2, text="два"),
            ],
            "ru",
            "en",
        )
    assert out[0].text == "one"
    assert out[0].failed is False
    assert out[1].text == "два"
    assert out[1].failed is True
```

- [ ] **Step 2: Run — expect PASS**

```bash
cd api && pytest tests/test_llm_backend_retry.py -v
```

Expected: all green.

- [ ] **Step 3: Commit**

```bash
git add api/tests/test_llm_backend_retry.py
git commit -m "slice5: LLM backend retry + missing-id behaviour tests"
```

### Task 5.7: Orchestrator + batching (`api/translate.py`)

**Files:**
- Create: `api/translate.py`

- [ ] **Step 1: Create**

```python
# api/translate.py
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Iterator

from . import translators as T
from .translators.base import BackendError, TranslateItem, TranslationBackend


MAX_BATCH_CHARS = 3500


@dataclass
class BatchProgress:
    done: int
    total: int


def make_batches(items: list[TranslateItem], max_chars: int = MAX_BATCH_CHARS) -> list[list[TranslateItem]]:
    """Pack items into batches under `max_chars`. Never splits an item mid-sentence.

    A single item exceeding `max_chars` goes in its own batch (we do not chunk
    text). Empty items pass through unchanged.
    """
    batches: list[list[TranslateItem]] = []
    current: list[TranslateItem] = []
    current_chars = 0
    for it in items:
        w = len(it.text)
        if current and current_chars + w > max_chars:
            batches.append(current)
            current, current_chars = [], 0
        current.append(it)
        current_chars += w
    if current:
        batches.append(current)
    return batches


def translate_segments(
    segments: Iterable[dict],
    *,
    provider: str,
    source_lang: str,
    target_lang: str,
) -> Iterator[dict]:
    """Yield progress + result events as dicts (SSE serialisation done in main.py).

    Input `segments` are dicts shaped `{id, text}`. Extra keys are preserved on
    the output.
    """
    backend: TranslationBackend = T.get(provider)
    seg_list = list(segments)
    items = [TranslateItem(id=int(s["id"]), text=str(s.get("text", ""))) for s in seg_list]
    batches = make_batches(items)
    total = sum(len(b) for b in batches)

    yield {"type": "progress", "done": 0, "total": total}

    try:
        translated: dict[int, TranslateItem] = {}
        done_count = 0
        for batch in batches:
            result = backend.translate_batch(batch, source_lang, target_lang)
            for r in result:
                translated[r.id] = r
            done_count += len(batch)
            yield {"type": "progress", "done": done_count, "total": total}

        out_segments: list[dict] = []
        for src, item in zip(seg_list, items):
            r = translated.get(item.id)
            if r is None:
                out_segments.append({**src, "text": src.get("text", ""), "failed": True})
            else:
                out_segments.append({**src, "text": r.text, "failed": r.failed})
        yield {"type": "result", "segments": out_segments}
    except BackendError as exc:
        yield {"type": "error", "fatal": True, "message": str(exc)}


def translate_insights(
    *,
    provider: str,
    source_lang: str,
    target_lang: str,
    tldr: str,
    tldr_long: str | None,
    key_points: list[dict],  # [{idx, title}]
) -> Iterator[dict]:
    """Translate tldr + tldr_long + key point titles in a single batch."""
    backend: TranslationBackend = T.get(provider)
    items: list[TranslateItem] = [TranslateItem(id=0, text=tldr)]
    if tldr_long is not None and tldr_long.strip():
        items.append(TranslateItem(id=1, text=tldr_long))
    for kp in key_points:
        items.append(TranslateItem(id=2 + int(kp["idx"]), text=str(kp["title"])))

    yield {"type": "progress", "done": 0, "total": len(items)}
    try:
        results = backend.translate_batch(items, source_lang, target_lang)
    except BackendError as exc:
        yield {"type": "error", "fatal": True, "message": str(exc)}
        return

    by_id = {r.id: r for r in results}
    out_tldr = by_id[0].text if 0 in by_id else tldr
    out_tldr_long: str | None = by_id[1].text if 1 in by_id else tldr_long
    out_titles: list[dict] = []
    for kp in key_points:
        rid = 2 + int(kp["idx"])
        r = by_id.get(rid)
        out_titles.append({
            "idx": int(kp["idx"]),
            "title": r.text if r else str(kp["title"]),
        })

    yield {"type": "progress", "done": len(items), "total": len(items)}
    yield {
        "type": "result",
        "tldr": out_tldr,
        "tldr_long": out_tldr_long,
        "key_point_titles": out_titles,
    }
```

- [ ] **Step 2: Commit later** (with tests).

### Task 5.8: TDD — `test_translate_batching`

**Files:**
- Create: `api/tests/test_translate_batching.py`

- [ ] **Step 1: Write tests**

```python
# api/tests/test_translate_batching.py
from __future__ import annotations

from api.translate import MAX_BATCH_CHARS, make_batches
from api.translators.base import TranslateItem


def test_empty_input_returns_no_batches():
    assert make_batches([]) == []


def test_batches_respect_max_chars():
    items = [TranslateItem(id=i, text="x" * 1000) for i in range(10)]
    batches = make_batches(items, max_chars=3500)
    assert all(sum(len(it.text) for it in b) <= 3500 for b in batches)


def test_no_item_is_split_across_batches():
    items = [TranslateItem(id=i, text="x" * 1000) for i in range(10)]
    batches = make_batches(items, max_chars=3500)
    flat = [it.id for b in batches for it in b]
    assert flat == list(range(10))


def test_oversize_item_gets_its_own_batch():
    items = [TranslateItem(id=0, text="y" * (MAX_BATCH_CHARS + 1000))]
    batches = make_batches(items)
    assert len(batches) == 1
    assert batches[0][0].id == 0


def test_sum_of_batches_equals_input():
    items = [TranslateItem(id=i, text="abcdef") for i in range(50)]
    batches = make_batches(items, max_chars=30)
    assert sum(len(b) for b in batches) == 50
```

- [ ] **Step 2: Run**

```bash
cd api && pytest tests/test_translate_batching.py -v
```

Expected: all green.

- [ ] **Step 3: Commit**

```bash
git add api/translate.py api/tests/test_translate_batching.py
git commit -m "slice5: translation orchestrator + batching + batching tests"
```

### Task 5.9: TDD — `test_translate_end_to_end`

**Files:**
- Create: `api/tests/test_translate_end_to_end.py`

- [ ] **Step 1: Write test**

```python
# api/tests/test_translate_end_to_end.py
from __future__ import annotations

from api import translators as T
from api.translate import translate_segments
from api.translators.base import TranslateItem


class FakeUpperBackend:
    id = "fake-upper"
    label = "Fake (upper)"
    supported_pairs = [("ru", "en")]

    def translate_batch(self, items, source_lang, target_lang):
        return [TranslateItem(id=it.id, text=it.text.upper()) for it in items]


def test_translate_segments_streams_progress_and_result(monkeypatch):
    T.register(FakeUpperBackend())
    segments = [
        {"id": 1, "text": "one", "start": 0.0, "end": 1.0},
        {"id": 2, "text": "two", "start": 1.0, "end": 2.0},
        {"id": 3, "text": "three", "start": 2.0, "end": 3.0},
    ]
    events = list(translate_segments(
        segments, provider="fake-upper", source_lang="ru", target_lang="en",
    ))

    progress = [e for e in events if e["type"] == "progress"]
    results = [e for e in events if e["type"] == "result"]
    assert len(progress) >= 2                   # at least start + end
    assert progress[0] == {"type": "progress", "done": 0, "total": 3}
    assert progress[-1] == {"type": "progress", "done": 3, "total": 3}
    assert len(results) == 1
    assert [s["text"] for s in results[0]["segments"]] == ["ONE", "TWO", "THREE"]
    # Ensure extra keys pass through.
    assert results[0]["segments"][0]["start"] == 0.0
```

- [ ] **Step 2: Run — expect PASS**

```bash
cd api && pytest tests/test_translate_end_to_end.py -v
```

- [ ] **Step 3: Commit**

```bash
git add api/tests/test_translate_end_to_end.py
git commit -m "slice5: translate_segments end-to-end streaming test"
```

### Task 5.10: FastAPI endpoints — `/translate/segments`, `/translate/insights`, `/translate/models`

**Files:**
- Modify: `api/main.py`

- [ ] **Step 1: Add request bodies**

Add near the existing `class InsightBody` in `api/main.py`:

```python
class TranslateSegmentsBody(BaseModel):
    transcript_id: str
    target_lang: str = "en"
    source_lang: str = "multi"
    provider: str = "llm"
    segments: list[dict]


class TranslateInsightsBody(BaseModel):
    transcript_id: str
    target_lang: str = "en"
    source_lang: str = "multi"
    provider: str = "llm"
    tldr: str
    tldr_long: str | None = None
    key_points: list[dict]  # [{idx, title}]
```

- [ ] **Step 2: Import translate module**

```python
from . import translate as translate_mod
from . import translators as translators_mod
```

- [ ] **Step 3: Add routes (append below existing routes)**

```python
@app.post("/translate/segments")
def translate_segments_route(body: TranslateSegmentsBody) -> StreamingResponse:
    def gen():
        try:
            for ev in translate_mod.translate_segments(
                body.segments,
                provider=body.provider,
                source_lang=body.source_lang,
                target_lang=body.target_lang,
            ):
                yield _sse(ev)
            yield _sse({"type": "done"})
        except Exception as exc:  # noqa: BLE001
            yield _sse({"type": "error", "fatal": True, "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")


@app.post("/translate/insights")
def translate_insights_route(body: TranslateInsightsBody) -> StreamingResponse:
    def gen():
        try:
            for ev in translate_mod.translate_insights(
                provider=body.provider,
                source_lang=body.source_lang,
                target_lang=body.target_lang,
                tldr=body.tldr,
                tldr_long=body.tldr_long,
                key_points=body.key_points,
            ):
                yield _sse(ev)
            yield _sse({"type": "done"})
        except Exception as exc:  # noqa: BLE001
            yield _sse({"type": "error", "fatal": True, "message": str(exc)})

    return StreamingResponse(gen(), media_type="text/event-stream")


@app.get("/translate/models")
def translate_models_route() -> dict:
    return {"providers": translators_mod.list_providers()}
```

- [ ] **Step 4: Extend `/health`**

```python
# inside def health(): -> dict
return {
    # …existing keys…
    "translate_providers": [p["id"] for p in translators_mod.list_providers()],
    "translation_ready": len(translators_mod.list_providers()) > 0,
}
```

- [ ] **Step 5: Smoke-test**

Start: `uvicorn api.main:app --reload --port 8000`

```bash
curl -sS -X POST http://localhost:8000/translate/segments \
  -H "Content-Type: application/json" \
  -d '{"transcript_id":"t1","target_lang":"en","source_lang":"ru","provider":"llm","segments":[{"id":1,"text":"Привет","start":0,"end":1}]}' \
  | head -c 500
```

Expected: SSE events `progress`, `result`, `done`.

- [ ] **Step 6: Commit**

```bash
git add api/main.py
git commit -m "slice5: FastAPI translate routes + /health translation keys"
```

### Task 5.11: Next.js proxy for `/api/translate/segments`

**Files:**
- Create: `web/app/api/translate/segments/route.ts`

- [ ] **Step 1: Create**

```ts
// web/app/api/translate/segments/route.ts
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseSegments } from "@/lib/segments";
import { API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";

type Body = { transcriptId: string; targetLang?: string; provider?: string };

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const { transcriptId, targetLang = "en", provider = "llm" } = (await req.json()) as Body;

  const t = await prisma.transcript.findFirst({
    where: { id: transcriptId, userId: user.id },
    select: {
      id: true,
      segments: true,
      language: true,
    },
  });
  if (!t) return new Response("not found", { status: 404 });

  const cached = await prisma.translation.findUnique({
    where: {
      transcriptId_targetLang_provider: {
        transcriptId: t.id,
        targetLang,
        provider,
      },
    },
  });

  if (cached) {
    // Return cache-hit SSE (single event) for a consistent client contract.
    return sseSingle({
      type: "done",
      cache: true,
      row: serialize(cached),
    });
  }

  const segments = parseSegments(t.segments).map((s, i) => ({
    id: i,
    text: s.text,
    start: s.start,
    end: s.end,
  }));

  const upstream = await fetch(`${API_BASE_URL}/translate/segments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      transcript_id: t.id,
      target_lang: targetLang,
      source_lang: t.language ?? "multi",
      provider,
      segments,
    }),
  });

  if (!upstream.ok || !upstream.body) {
    return new Response(
      sseLine({ type: "error", fatal: true, message: `upstream_${upstream.status}` }),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }

  // Proxy the stream. Intercept the final "result" event to write the cache.
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let bufferText = "";
  let resultPayload: { segments: unknown } | null = null;

  (async () => {
    const reader = upstream.body!.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bufferText += decoder.decode(value, { stream: true });
        // Each SSE event is `data: <json>\n\n` — split on double-newline.
        const chunks = bufferText.split("\n\n");
        bufferText = chunks.pop() ?? "";
        for (const c of chunks) {
          const line = c.replace(/^data:\s*/, "").trim();
          if (!line) continue;
          try {
            const obj = JSON.parse(line) as Record<string, unknown>;
            if (obj.type === "result" && Array.isArray(obj.segments)) {
              resultPayload = { segments: obj.segments };
            }
          } catch {}
          await writer.write(encoder.encode(`data: ${line}\n\n`));
        }
      }

      if (resultPayload) {
        await prisma.translation.upsert({
          where: {
            transcriptId_targetLang_provider: {
              transcriptId: t.id,
              targetLang,
              provider,
            },
          },
          create: {
            transcriptId: t.id,
            targetLang,
            provider,
            sourceLang: t.language ?? "multi",
            segmentsJson: resultPayload.segments as object,
          },
          update: {
            sourceLang: t.language ?? "multi",
            segmentsJson: resultPayload.segments as object,
          },
        });
      }
    } finally {
      await writer.close().catch(() => {});
    }
  })();

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}

function sseLine(obj: unknown): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

function sseSingle(obj: unknown): Response {
  return new Response(sseLine(obj), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

function serialize(t: {
  segmentsJson: unknown;
  tldrShort: string | null;
  tldrLong: string | null;
  keyPointTitles: unknown;
  sourceLang: string;
  targetLang: string;
  provider: string;
}) {
  return {
    segments: t.segmentsJson,
    tldrShort: t.tldrShort,
    tldrLong: t.tldrLong,
    keyPointTitles: t.keyPointTitles,
    sourceLang: t.sourceLang,
    targetLang: t.targetLang,
    provider: t.provider,
  };
}
```

- [ ] **Step 2: Commit**

```bash
git add web/app/api/translate/segments/route.ts
git commit -m "slice5: Next.js proxy /api/translate/segments with cache-first + upsert"
```

### Task 5.12: Next.js proxy for `/api/translate/insights`

**Files:**
- Create: `web/app/api/translate/insights/route.ts`

- [ ] **Step 1: Create (mirrors segments proxy)**

```ts
// web/app/api/translate/insights/route.ts
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseBigSummary } from "@/lib/big-summary";
import { API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";

type Body = { transcriptId: string; targetLang?: string; provider?: string };

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const { transcriptId, targetLang = "en", provider = "llm" } = (await req.json()) as Body;

  const t = await prisma.transcript.findFirst({
    where: { id: transcriptId, userId: user.id },
    select: { id: true, summaryJson: true, language: true },
  });
  if (!t) return new Response("not found", { status: 404 });

  const summary = parseBigSummary(t.summaryJson);
  if (!summary) return new Response("no summary", { status: 409 });

  const cached = await prisma.translation.findUnique({
    where: {
      transcriptId_targetLang_provider: {
        transcriptId: t.id, targetLang, provider,
      },
    },
  });
  if (cached && cached.tldrShort) {
    return new Response(
      `data: ${JSON.stringify({ type: "done", cache: true, row: {
        tldrShort: cached.tldrShort,
        tldrLong: cached.tldrLong,
        keyPointTitles: cached.keyPointTitles,
      }})}\n\n`,
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }

  const keyPoints = summary.keyPoints.map((k, idx) => ({ idx, title: k.title }));

  const upstream = await fetch(`${API_BASE_URL}/translate/insights`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      transcript_id: t.id,
      target_lang: targetLang,
      source_lang: t.language ?? "multi",
      provider,
      tldr: summary.tldr,
      tldr_long: summary.tldrLong ?? null,
      key_points: keyPoints,
    }),
  });

  if (!upstream.ok || !upstream.body) {
    return new Response(
      `data: ${JSON.stringify({ type: "error", fatal: true, message: `upstream_${upstream.status}` })}\n\n`,
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let bufferText = "";
  let resultPayload: {
    tldr: string; tldr_long: string | null; key_point_titles: { idx: number; title: string }[];
  } | null = null;

  (async () => {
    const reader = upstream.body!.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bufferText += decoder.decode(value, { stream: true });
        const chunks = bufferText.split("\n\n");
        bufferText = chunks.pop() ?? "";
        for (const c of chunks) {
          const line = c.replace(/^data:\s*/, "").trim();
          if (!line) continue;
          try {
            const obj = JSON.parse(line) as Record<string, unknown>;
            if (obj.type === "result") {
              resultPayload = {
                tldr: String(obj.tldr ?? ""),
                tldr_long: (obj.tldr_long as string | null) ?? null,
                key_point_titles: (obj.key_point_titles as { idx: number; title: string }[]) ?? [],
              };
            }
          } catch {}
          await writer.write(encoder.encode(`data: ${line}\n\n`));
        }
      }

      if (resultPayload) {
        const titles: Record<number, string> = {};
        for (const k of resultPayload.key_point_titles) titles[k.idx] = k.title;
        await prisma.translation.upsert({
          where: {
            transcriptId_targetLang_provider: {
              transcriptId: t.id, targetLang, provider,
            },
          },
          create: {
            transcriptId: t.id,
            targetLang,
            provider,
            sourceLang: t.language ?? "multi",
            segmentsJson: cached?.segmentsJson ?? [],
            tldrShort: resultPayload.tldr,
            tldrLong: resultPayload.tldr_long,
            keyPointTitles: titles,
          },
          update: {
            tldrShort: resultPayload.tldr,
            tldrLong: resultPayload.tldr_long,
            keyPointTitles: titles,
          },
        });
      }
    } finally {
      await writer.close().catch(() => {});
    }
  })();

  return new Response(readable, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add web/app/api/translate/insights/route.ts
git commit -m "slice5: Next.js proxy /api/translate/insights with cache-first + upsert"
```

### Task 5.13: Extend `GET /api/transcriptions/[id]` to include translations

**Files:**
- Modify: `web/app/api/transcriptions/[id]/route.ts`
- Modify: `web/app/(app)/t/[id]/page.tsx`

- [ ] **Step 1: Extend route GET**

Inside the existing `GET` handler, change `findFirst` to include translations:

```ts
const t = await prisma.transcript.findFirst({
  where: { id, userId: user.id },
  include: {
    translations: {
      orderBy: { createdAt: "desc" },
    },
  },
});
```

And return it in the response shape.

- [ ] **Step 2: Pass translations through to DetailShell**

In `web/app/(app)/t/[id]/page.tsx`, add translations to the initial data object:

```tsx
const raw = await prisma.transcript.findFirst({
  where: { id, userId: user.id },
  include: { translations: true },
});
// ...
return (
  <DetailShell
    transcript={{ /* existing */ }}
    initial={{ ...initial, translations: raw.translations }}
    requestedAsrModel={t.requestedAsrModel}
  />
);
```

Update the `initial` type on `DetailShell` to include `translations: Translation[]`.

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/app/api/transcriptions/\[id\]/route.ts web/app/\(app\)/t/\[id\]/page.tsx web/components/detail/detail-shell.tsx
git commit -m "slice5: hydrate detail page with translations[]"
```

### Task 5.14: Invalidate translation cache on retranscribe

**Files:**
- Modify: `web/app/api/transcriptions/[id]/stream/route.ts`

Add: when the upstream SSE emits `{"type":"result",...}`, delete translation rows for this transcript before forwarding.

- [ ] **Step 1: Modify stream route**

Inside the existing fetch-and-forward loop (where events from upstream FastAPI are parsed), add:

```ts
// when parsing each event:
if (obj.type === "result") {
  await prisma.translation.deleteMany({ where: { transcriptId: id } }).catch(() => {});
}
```

- [ ] **Step 2: Commit**

```bash
git add web/app/api/transcriptions/\[id\]/stream/route.ts
git commit -m "slice5: retranscribe invalidates translation cache"
```

### Task 5.15: `lib/translation.ts` — `useTranslation` hook

**Files:**
- Create: `web/lib/translation.ts`

- [ ] **Step 1: Create hook**

```ts
// web/lib/translation.ts
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type TranslatedSegment = {
  id: number;
  text: string;
  start?: number;
  end?: number;
  failed?: boolean;
};

type State = "idle" | "loading" | "streaming" | "done" | "error";

export type TranslationHook = {
  segments: TranslatedSegment[] | null;
  tldr: string | null;
  tldrLong: string | null;
  keyPointTitles: Record<number, string> | null;
  state: State;
  progress: { done: number; total: number } | null;
  error: string | null;
  ensureSegments: () => Promise<void>;
  ensureInsights: () => Promise<void>;
  retranslate: () => Promise<void>;
};

type Initial = {
  segmentsJson?: unknown;
  tldrShort?: string | null;
  tldrLong?: string | null;
  keyPointTitles?: unknown;
};

export function useTranslation(
  transcriptId: string,
  targetLang: string,
  initial: Initial | null,
): TranslationHook {
  const [segments, setSegments] = useState<TranslatedSegment[] | null>(() => {
    const raw = initial?.segmentsJson;
    return Array.isArray(raw) ? (raw as TranslatedSegment[]) : null;
  });
  const [tldr, setTldr] = useState<string | null>(initial?.tldrShort ?? null);
  const [tldrLong, setTldrLong] = useState<string | null>(initial?.tldrLong ?? null);
  const [keyPointTitles, setKeyPointTitles] = useState<Record<number, string> | null>(() => {
    const raw = initial?.keyPointTitles;
    return raw && typeof raw === "object" ? (raw as Record<number, string>) : null;
  });
  const [state, setState] = useState<State>("idle");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const runStream = useCallback(async (
    url: string,
    body: Record<string, unknown>,
    onResult: (row: Record<string, unknown>) => void,
  ) => {
    abortRef.current?.abort();
    const ctl = new AbortController();
    abortRef.current = ctl;
    setState("streaming");
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const chunks = buf.split("\n\n");
        buf = chunks.pop() ?? "";
        for (const c of chunks) {
          const line = c.replace(/^data:\s*/, "").trim();
          if (!line) continue;
          let obj: Record<string, unknown>;
          try { obj = JSON.parse(line); } catch { continue; }
          if (obj.type === "progress") {
            setProgress({ done: Number(obj.done ?? 0), total: Number(obj.total ?? 0) });
          } else if (obj.type === "result") {
            onResult(obj);
          } else if (obj.type === "done") {
            if (obj.cache === true && obj.row) onResult({ type: "result", ...(obj.row as object) });
            setState("done");
          } else if (obj.type === "error") {
            setError(String(obj.message ?? "translation_failed"));
            setState("error");
          }
        }
      }
      if (state !== "error") setState("done");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError((e as Error).message);
      setState("error");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureSegments = useCallback(async () => {
    if (segments && segments.length > 0) return;
    await runStream(
      "/api/translate/segments",
      { transcriptId, targetLang },
      (obj) => {
        const segs = obj.segments as TranslatedSegment[] | undefined;
        if (segs) setSegments(segs);
      },
    );
  }, [segments, runStream, transcriptId, targetLang]);

  const ensureInsights = useCallback(async () => {
    if (tldr) return;
    await runStream(
      "/api/translate/insights",
      { transcriptId, targetLang },
      (obj) => {
        if (typeof obj.tldr === "string") setTldr(obj.tldr);
        if (typeof obj.tldr_long === "string" || obj.tldr_long === null) {
          setTldrLong(obj.tldr_long as string | null);
        }
        const titles = obj.key_point_titles;
        if (Array.isArray(titles)) {
          const rec: Record<number, string> = {};
          for (const t of titles as { idx: number; title: string }[]) {
            rec[t.idx] = t.title;
          }
          setKeyPointTitles(rec);
        } else if (obj.keyPointTitles && typeof obj.keyPointTitles === "object") {
          setKeyPointTitles(obj.keyPointTitles as Record<number, string>);
        }
      },
    );
  }, [tldr, runStream, transcriptId, targetLang]);

  const retranslate = useCallback(async () => {
    // Fire DELETE then re-run both streams.
    await fetch(`/api/translate/cache?transcriptId=${transcriptId}&targetLang=${targetLang}`, {
      method: "DELETE",
    });
    setSegments(null);
    setTldr(null);
    setTldrLong(null);
    setKeyPointTitles(null);
    await ensureSegments();
    await ensureInsights();
  }, [transcriptId, targetLang, ensureSegments, ensureInsights]);

  useEffect(() => () => abortRef.current?.abort(), []);

  return useMemo(
    () => ({
      segments,
      tldr,
      tldrLong,
      keyPointTitles,
      state,
      progress,
      error,
      ensureSegments,
      ensureInsights,
      retranslate,
    }),
    [segments, tldr, tldrLong, keyPointTitles, state, progress, error, ensureSegments, ensureInsights, retranslate],
  );
}
```

- [ ] **Step 2: Add DELETE route for cache**

Create `web/app/api/translate/cache/route.ts`:

```ts
// web/app/api/translate/cache/route.ts
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function DELETE(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const url = new URL(req.url);
  const transcriptId = url.searchParams.get("transcriptId");
  const targetLang = url.searchParams.get("targetLang") ?? "en";
  if (!transcriptId) return NextResponse.json({ error: "transcriptId" }, { status: 400 });

  const t = await prisma.transcript.findFirst({
    where: { id: transcriptId, userId: user.id },
    select: { id: true },
  });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });

  await prisma.translation.deleteMany({
    where: { transcriptId: t.id, targetLang },
  });
  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 3: Commit**

```bash
git add web/lib/translation.ts web/app/api/translate/cache/route.ts
git commit -m "slice5: useTranslation hook + DELETE cache route"
```

### Task 5.16: Translation banner + segment component

**Files:**
- Create: `web/components/detail/transcript/translation-banner.tsx`
- Create: `web/components/detail/transcript/segment.tsx`

Ports banner + Segment from `.design-ref/.../project/src/transcript.jsx`.

- [ ] **Step 1: Banner**

```tsx
// web/components/detail/transcript/translation-banner.tsx
"use client";

import { Languages } from "lucide-react";

export function TranslationBanner({
  provider,
  fromLang,
  toLang,
  state,
  progress,
  error,
  onRetranslate,
}: {
  provider: string;
  fromLang: string;
  toLang: string;
  state: "idle" | "loading" | "streaming" | "done" | "error";
  progress: { done: number; total: number } | null;
  error: string | null;
  onRetranslate: () => void;
}) {
  const streaming = state === "streaming" || state === "loading";
  const errored = state === "error";
  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null;
  return (
    <div
      className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg text-[11.5px]"
      style={{
        background: errored
          ? "color-mix(in srgb, var(--danger) 10%, var(--surface))"
          : "color-mix(in srgb, var(--lilac) 8%, var(--surface))",
        border: errored
          ? "1px solid color-mix(in srgb, var(--danger) 35%, var(--border))"
          : "1px solid color-mix(in srgb, var(--lilac) 25%, var(--border))",
        color: "var(--muted)",
      }}
    >
      <Languages size={12} style={{ color: errored ? "var(--danger)" : "var(--lilac)" }} />
      {errored ? (
        <span>Translation failed · <span style={{ color: "var(--danger)" }}>{error}</span></span>
      ) : (
        <span>
          Machine translated {fromLang.toUpperCase()} → {toLang.toUpperCase()} ·{" "}
          <span style={{ color: "var(--fg)" }}>{provider}</span>
          {streaming && pct !== null ? <> · {pct}%</> : null}
        </span>
      )}
      <span className="flex-1" />
      <button
        type="button"
        onClick={onRetranslate}
        className="font-semibold hover:underline"
        style={{ color: errored ? "var(--danger)" : "var(--lilac)" }}
      >
        Retranslate
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Segment**

```tsx
// web/components/detail/transcript/segment.tsx
"use client";

import { Copy, MessageSquare, Play } from "lucide-react";
import { formatDuration } from "@/lib/format";

type View = "original" | "translated" | "sidebyside";

export function TranscriptSegment({
  index,
  original,
  translated,
  translatedFailed,
  speaker,
  start,
  view,
  onSeek,
}: {
  index: number;
  original: string;
  translated: string | null;
  translatedFailed: boolean;
  speaker: string | null;
  start: number;
  view: View;
  onSeek: (sec: number) => void;
}) {
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); } catch {} };
  return (
    <div className="group flex gap-3 p-3 rounded-lg transition-colors hover:bg-[var(--surface)]">
      <button
        type="button"
        onClick={() => onSeek(start)}
        className="shrink-0 font-mono text-[10.5px] tabular-nums h-6 px-2 flex items-center gap-1 rounded self-start transition-colors"
        style={{ background: "var(--surface-2)", color: "var(--accent)" }}
        aria-label={`Jump to ${formatDuration(start)}`}
      >
        <Play size={9} />
        {formatDuration(start)}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-0.5">
          {speaker ? (
            <span
              className="text-[10.5px] font-mono font-semibold"
              style={{ color: "var(--muted)" }}
            >
              {speaker}
            </span>
          ) : null}
        </div>

        {view === "original" ? (
          <p className="text-[14px] leading-[1.65]" style={{ color: "var(--fg)" }}>
            {original}
          </p>
        ) : null}

        {view === "translated" ? (
          <p
            className="text-[14px] leading-[1.65]"
            style={{
              color: translatedFailed ? "var(--muted)" : "var(--fg)",
              fontStyle: translatedFailed ? "italic" : "normal",
            }}
          >
            {translated ?? original}
          </p>
        ) : null}

        {view === "sidebyside" ? (
          <div className="grid grid-cols-2 gap-4">
            <p className="text-[13px] leading-[1.6]" style={{ color: "var(--fg)" }}>{original}</p>
            <p
              className="text-[13px] leading-[1.6] italic"
              style={{ color: translatedFailed ? "var(--danger)" : "var(--muted)" }}
            >
              {translated ?? (translatedFailed ? "Translation failed for this segment" : "—")}
            </p>
          </div>
        ) : null}
      </div>

      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
        <button
          type="button"
          onClick={() => copy(view === "translated" ? (translated ?? original) : original)}
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          title="Copy"
          aria-label="Copy segment"
        >
          <Copy size={11} />
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add web/components/detail/transcript/translation-banner.tsx web/components/detail/transcript/segment.tsx
git commit -m "slice5: transcript banner + segment (side-by-side aware)"
```

### Task 5.17: Transcript tab — tri-mode

**Files:**
- Rewrite: `web/components/detail/transcript-tab.tsx` → `web/components/detail/transcript/tab.tsx`

- [ ] **Step 1: Create new tab**

```tsx
// web/components/detail/transcript/tab.tsx
"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { Segment } from "@/lib/segments";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { TranslationBanner } from "./translation-banner";
import { TranscriptSegment } from "./segment";
import { useTranslation, type TranslatedSegment } from "@/lib/translation";

type ViewMode = "original" | "translated" | "sidebyside";

export function TranscriptTab({
  transcriptId,
  segments,
  sourceLang,
  onSeek,
  initialTranslation,
  targetLang = "en",
}: {
  transcriptId: string;
  segments: Segment[];
  sourceLang: string | null;
  onSeek: (sec: number) => void;
  initialTranslation: {
    segmentsJson?: unknown;
    tldrShort?: string | null;
    tldrLong?: string | null;
    keyPointTitles?: unknown;
    sourceLang?: string;
    provider?: string;
  } | null;
  targetLang?: string;
}) {
  const [view, setView] = useState<ViewMode>("original");
  const [query, setQuery] = useState("");

  const tr = useTranslation(transcriptId, targetLang, initialTranslation);

  // Lazily kick off the translation fetch when the user opens a non-original view.
  const ensureIfNeeded = (next: ViewMode) => {
    setView(next);
    if (next !== "original") void tr.ensureSegments();
  };

  const filtered = useMemo(() => {
    if (!query) return segments;
    const q = query.toLowerCase();
    return segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [segments, query]);

  const translatedByIndex = useMemo(() => {
    const m = new Map<number, TranslatedSegment>();
    if (tr.segments) {
      for (const t of tr.segments) m.set(t.id, t);
    }
    return m;
  }, [tr.segments]);

  const items: TabItem<ViewMode>[] = [
    { id: "original",   label: "Original",     sub: (sourceLang ?? "—").toUpperCase() },
    { id: "translated", label: "Translation",  sub: targetLang.toUpperCase() },
    { id: "sidebyside", label: "Side-by-side", sub: `${(sourceLang ?? "—").toUpperCase()} · ${targetLang.toUpperCase()}` },
  ];

  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <Tabs items={items} active={view} onChange={ensureIfNeeded} variant="segment-sub" />
        <div className="flex-1" />
        <div
          className="flex items-center gap-2 h-8 px-3 rounded-lg w-[220px]"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <Search size={13} style={{ color: "var(--muted)" }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search transcript…"
            className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px]"
            style={{ color: "var(--fg)" }}
          />
        </div>
      </div>

      {view !== "original" ? (
        <TranslationBanner
          provider={(initialTranslation?.provider ?? "llm")}
          fromLang={sourceLang ?? "multi"}
          toLang={targetLang}
          state={tr.state}
          progress={tr.progress}
          error={tr.error}
          onRetranslate={() => void tr.retranslate()}
        />
      ) : null}

      <div className="space-y-1">
        {filtered.map((s, i) => {
          const originalIndex = segments.indexOf(s);
          const t = translatedByIndex.get(originalIndex);
          return (
            <TranscriptSegment
              key={`${originalIndex}-${s.start}`}
              index={originalIndex}
              original={s.text}
              translated={t?.text ?? null}
              translatedFailed={!!t?.failed}
              speaker={s.speaker ?? null}
              start={s.start}
              view={view}
              onSeek={onSeek}
            />
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Rewire DetailShell**

Replace import + usage in `web/components/detail/detail-shell.tsx`:

```tsx
import { TranscriptTab } from "./transcript/tab";

// In the render:
<TranscriptTab
  transcriptId={transcript.id}
  segments={stream.segments}
  sourceLang={transcript.language}
  onSeek={state.seekAndPlay}
  initialTranslation={firstTranslation(initial.translations, "en", "llm")}
/>
```

Add a helper:

```ts
function firstTranslation<T extends { targetLang: string; provider: string }>(
  list: T[] | undefined | null,
  targetLang: string,
  provider: string,
): T | null {
  return list?.find((t) => t.targetLang === targetLang && t.provider === provider) ?? null;
}
```

- [ ] **Step 3: Delete old transcript tab**

```bash
git rm web/components/detail/transcript-tab.tsx
```

- [ ] **Step 4: Commit**

```bash
git add web/components/detail/transcript web/components/detail/detail-shell.tsx
git commit -m "slice5: transcript tab tri-mode wired via useTranslation"
```

### Task 5.18: Wire Summary EN toggle

**Files:**
- Modify: `web/components/detail/summary/tab.tsx`
- Modify: `web/components/detail/detail-shell.tsx` — pass translation down to SummaryTab.

- [ ] **Step 1: Accept translation props on SummaryTab**

Add to `SummaryTab`'s props:

```tsx
translation: {
  tldr: string | null;
  tldrLong: string | null;
  keyPointTitles: Record<number, string> | null;
  state: "idle" | "loading" | "streaming" | "done" | "error";
  ensureInsights: () => Promise<void>;
  retranslate: () => Promise<void>;
  error: string | null;
};
```

Replace the disabled tooltip around the EN toggle with an active button. On click, toggle `translated` + call `translation.ensureInsights()` when switching ON.

```tsx
<button
  type="button"
  onClick={async () => {
    const next = !translated;
    setTranslated(next);
    if (next) await translation.ensureInsights();
  }}
  className="h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[11.5px] font-semibold transition-colors"
  style={{
    background: translated ? "color-mix(in srgb, var(--accent) 14%, transparent)" : "var(--surface)",
    border: "1px solid var(--border)",
    color: translated ? "var(--accent)" : "var(--muted)",
  }}
>
  <Languages size={12} />
  {translated ? "EN" : "Original"}
</button>
```

Pass through `translation.tldr`, `translation.tldrLong`, `translation.keyPointTitles` to `Overview`:

```tsx
<Overview
  summary={summary}
  translated={translated}
  translatedTldrShort={translation.tldr}
  translatedTldrLong={translation.tldrLong}
  translatedKeyPointTitles={translation.keyPointTitles ?? undefined}
  onSeek={onJump}
/>
```

- [ ] **Step 2: Wire `DetailShell`**

In `detail-shell.tsx`, create a top-level `useTranslation` call for target `"en"` and pass its relevant slice as `translation` prop to SummaryTab (SummaryTab and TranscriptTab share the same hook instance):

```tsx
const translation = useTranslation(transcript.id, "en", firstTranslation(initial.translations, "en", "llm"));

// pass translation to both SummaryTab and TranscriptTab (TranscriptTab already
// has its own; wire them to share — hoist the hook here and pass down to Transcript).
```

Update TranscriptTab signature to accept an externally-provided hook (optional), or share the hook instance via a context. Simplest: hoist `useTranslation` into DetailShell and pass down.

- [ ] **Step 3: Typecheck + commit**

```bash
cd web && npx tsc --noEmit
cd .. && git add web/components/detail/summary/tab.tsx web/components/detail/detail-shell.tsx web/components/detail/transcript/tab.tsx
git commit -m "slice5: wire Summary EN toggle through useTranslation"
```

### Task 5.19: Export popover honors `content=translation|both`

**Files:**
- Modify: `web/app/api/transcriptions/[id]/export/route.ts`

- [ ] **Step 1: Load the translation**

Inside the route, after loading the transcript, when `content !== "original"`:

```ts
const translation = await prisma.translation.findUnique({
  where: {
    transcriptId_targetLang_provider: {
      transcriptId: t.id,
      targetLang: "en",
      provider: "llm",
    },
  },
});
if (!translation) {
  return NextResponse.json({ error: "no_translation" }, { status: 409 });
}
```

- [ ] **Step 2: Build segments for export**

```ts
const baseSegs = parseSegments(t.segments);
const translatedByIdx = Array.isArray(translation?.segmentsJson)
  ? (translation!.segmentsJson as { id: number; text: string; failed?: boolean }[])
  : [];
const tMap = new Map<number, string>(translatedByIdx.map((s) => [s.id, s.text]));

let exportSegs: Segment[];
if (content === "translation") {
  exportSegs = baseSegs.map((s, i) => ({ ...s, text: tMap.get(i) ?? s.text }));
} else if (content === "both") {
  exportSegs = baseSegs.map((s, i) => {
    const tr = tMap.get(i);
    return { ...s, text: tr ? `${s.text}\n${tr}` : s.text };
  });
} else {
  exportSegs = baseSegs;
}
```

Pass `exportSegs` to the existing exporter call instead of `baseSegs`.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/transcriptions/\[id\]/export/route.ts
git commit -m "slice5: export route honors content=translation|both"
```

### Task 5.20: TDD — `test_cache_retranslate`

**Files:**
- Create: `api/tests/test_cache_retranslate.py`

This test exercises the **FastAPI `/translate/segments`** flow only — Next.js proxy caching lives in web code. Covers: two back-to-back streams always succeed and yield valid JSON. Redundant writes are a Next.js proxy concern validated manually.

- [ ] **Step 1: Write test**

```python
# api/tests/test_cache_retranslate.py
from __future__ import annotations

from api import translators as T
from api.translate import translate_segments
from api.translators.base import TranslateItem


class _Echo:
    id = "fake-echo"
    label = "Echo"
    supported_pairs = [("ru", "en")]

    def translate_batch(self, items, source_lang, target_lang):
        return [TranslateItem(id=it.id, text=it.text + "!") for it in items]


def test_multiple_sequential_runs_return_same_shape():
    T.register(_Echo())
    segs = [{"id": i, "text": f"t{i}", "start": 0, "end": 1} for i in range(3)]
    first = list(translate_segments(segs, provider="fake-echo", source_lang="ru", target_lang="en"))
    second = list(translate_segments(segs, provider="fake-echo", source_lang="ru", target_lang="en"))
    assert [e["type"] for e in first] == [e["type"] for e in second]
    r1 = [e for e in first if e["type"] == "result"][0]
    r2 = [e for e in second if e["type"] == "result"][0]
    assert [s["text"] for s in r1["segments"]] == [s["text"] for s in r2["segments"]]
    assert all(s["text"].endswith("!") for s in r1["segments"])
```

- [ ] **Step 2: Run + commit**

```bash
cd api && pytest tests/test_cache_retranslate.py -v
cd .. && git add api/tests/test_cache_retranslate.py
git commit -m "slice5: retranslate idempotency test at orchestrator level"
```

### Task 5.21: Slice 5 smoke + commit marker

- [ ] **Step 1: Full verification**

```bash
cd web && npm run lint && npx tsc --noEmit && npm run build
cd ../api && pytest -v
```

- [ ] **Step 2: Manual QA — the full spec §3 slice-5 list**

1. Russian transcript → Translation tab → streams, progress, cache row written. Check DB: `SELECT COUNT(*) FROM "Translation" WHERE "transcriptId" = ...` returns 1.
2. Reload → Translation renders instantly.
3. Retranslate → banner resets, cache row replaced.
4. Summary EN toggle → TL;DR + key-point titles flip to English; side-rail "Language" stays at source.
5. Side-by-side → two columns, timestamps aligned.
6. Invalid `LLM_BASE_URL` → banner red, Original still works.
7. Retranscribe → `SELECT COUNT(*) FROM "Translation" WHERE "transcriptId" = ...` returns 0.

- [ ] **Step 3: Commit marker**

```bash
git commit --allow-empty -m "slice5: translation subsystem complete"
```

---

## Slice 6 — Settings completion

**Dependencies:** slices 1, 2, 5.

**Exit criteria:**
- New transcriptions pre-fill from user defaults.
- Typed "DELETE" confirm unlocks destructive button.
- Bulk delete is atomic on DB side; orphan storage logged non-fatal.
- Translation provider select shows only providers from `/translate/models`.

### Task 6.1: Bulk delete route

**Files:**
- Create: `web/app/api/transcriptions/bulk/route.ts`

- [ ] **Step 1: Create**

```ts
// web/app/api/transcriptions/bulk/route.ts
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteTranscriptObjects } from "@/lib/storage";

export const runtime = "nodejs";

export async function DELETE(): Promise<Response> {
  const user = await getCurrentUser();

  const list = await prisma.transcript.findMany({
    where: { userId: user.id },
    select: { id: true, sourcePath: true, audioPath: true },
  });

  const errors: string[] = [];
  for (const t of list) {
    try {
      await deleteTranscriptObjects({ sourcePath: t.sourcePath, audioPath: t.audioPath });
    } catch (e) {
      errors.push(t.id);
      console.error(`[bulk-delete] storage cleanup failed for ${t.id}`, e);
    }
  }

  const del = await prisma.transcript.deleteMany({ where: { userId: user.id } });

  return NextResponse.json({ count: del.count, errors });
}
```

- [ ] **Step 2: Smoke (manual)**

```bash
curl -sS -X DELETE http://localhost:3000/api/transcriptions/bulk
```

Expected (with dev session): `{"count":N,"errors":[]}`.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/transcriptions/bulk/route.ts
git commit -m "slice6: DELETE /api/transcriptions/bulk (transactional delete + storage cleanup)"
```

### Task 6.2: Danger zone — typed confirm

**Files:**
- Create: `web/components/settings/danger-zone.tsx`

- [ ] **Step 1: Create**

```tsx
// web/components/settings/danger-zone.tsx
"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Row, Section } from "./section";

export function DangerZone() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const canConfirm = confirm === "DELETE" && !submitting;

  const run = async () => {
    if (!canConfirm) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/transcriptions/bulk", { method: "DELETE" });
      const data = await res.json();
      setResult(`Deleted ${data.count} transcripts${data.errors?.length ? ` · ${data.errors.length} storage errors` : ""}`);
      setOpen(false);
      setConfirm("");
      router.push("/library");
      router.refresh();
    } catch (e) {
      setResult((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Section title="Danger zone">
      <Row
        label="Delete all transcripts"
        help="Permanently removes every transcript, its audio file, and all derived insights. Cannot be undone."
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-9 px-3 rounded-lg text-[12px] font-medium flex items-center gap-1.5"
          style={{
            background: "color-mix(in srgb, var(--danger) 10%, transparent)",
            border: "1px solid color-mix(in srgb, var(--danger) 35%, transparent)",
            color: "var(--danger)",
          }}
        >
          <Trash2 size={11} />
          Delete all transcripts
        </button>
        {result ? (
          <div className="mt-2 text-[12px]" style={{ color: "var(--muted)" }}>
            {result}
          </div>
        ) : null}
      </Row>

      <Dialog open={open} onClose={() => setOpen(false)} labelledBy="danger-title" maxWidth={420}>
        <div className="p-5">
          <div
            id="danger-title"
            className="font-serif text-[22px] leading-tight mb-1"
            style={{ color: "var(--fg)" }}
          >
            Delete all transcripts?
          </div>
          <div className="text-[12.5px] mb-4" style={{ color: "var(--muted)" }}>
            This removes every transcript you've created and all of their audio files. This action cannot be undone.
          </div>
          <label
            className="text-[11.5px] font-semibold uppercase tracking-[0.12em] block mb-1.5"
            style={{ color: "var(--muted)" }}
          >
            Type <span style={{ color: "var(--danger)" }}>DELETE</span> to confirm
          </label>
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="w-full h-10 px-3 rounded-lg text-[13px] font-mono outline-none"
            style={{
              background: "var(--surface-2)",
              border: "1px solid var(--border)",
              color: "var(--fg)",
            }}
            autoFocus
          />
          <div className="flex items-center gap-3 mt-5">
            <button
              type="button"
              onClick={() => { setOpen(false); setConfirm(""); }}
              className="h-10 px-4 rounded-lg text-[13px] font-medium transition-colors hover:bg-[var(--surface-2)]"
              style={{ color: "var(--muted)" }}
            >
              Cancel
            </button>
            <div className="flex-1" />
            <button
              type="button"
              disabled={!canConfirm}
              onClick={run}
              className="h-10 px-4 rounded-lg text-[13px] font-semibold transition-all disabled:opacity-40"
              style={{
                background: "var(--danger)",
                color: "var(--accent-fg)",
              }}
            >
              {submitting ? "Deleting…" : "Delete all"}
            </button>
          </div>
        </div>
      </Dialog>
    </Section>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/settings/danger-zone.tsx
git commit -m "slice6: danger zone with typed-DELETE confirm"
```

### Task 6.3: Defaults section — model / language / diarize / auto-translate / provider

**Files:**
- Create: `web/components/settings/defaults-section.tsx`

- [ ] **Step 1: Create**

```tsx
// web/components/settings/defaults-section.tsx
"use client";

import { useEffect, useState } from "react";
import { usePreferences } from "@/components/shell/preferences-provider";
import { ASR_MODELS, LANGUAGE_LABELS, type AsrModelId } from "@/lib/asr-catalog";
import { Toggle } from "@/components/ui/toggle";
import { Row, Section } from "./section";

type Provider = { id: string; label: string };

export function DefaultsSection() {
  const { prefs, patch } = usePreferences();
  const [providers, setProviders] = useState<Provider[]>([]);

  useEffect(() => {
    fetch("/api/translate/models")
      .then((r) => r.json())
      .then((d: { providers: { id: string; label: string }[] }) => {
        setProviders(d.providers.map((p) => ({ id: p.id, label: p.label })));
      })
      .catch(() => setProviders([{ id: "llm", label: "LLM" }]));
  }, []);

  const modelLanguages = ASR_MODELS.find((m) => m.id === prefs.defaultAsrModel)?.languages ?? ["multi"];

  return (
    <Section
      title="Transcription defaults"
      subtitle="Pre-filled when you start a new transcription."
    >
      <Row label="Default model" help="Can be overridden per transcription.">
        <div className="grid grid-cols-3 gap-2 max-w-md">
          {ASR_MODELS.map((m) => {
            const disabled = !m.available;
            const active = prefs.defaultAsrModel === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => { void patch({ defaultAsrModel: m.id as AsrModelId }); }}
                className="text-left p-2.5 rounded-lg transition-all disabled:opacity-55 disabled:cursor-not-allowed"
                style={{
                  background: active
                    ? "color-mix(in srgb, var(--accent) 10%, var(--surface))"
                    : "var(--surface)",
                  border: active
                    ? "1px solid color-mix(in srgb, var(--accent) 50%, transparent)"
                    : "1px solid var(--border)",
                }}
              >
                <div className="text-[12px] font-semibold" style={{ color: "var(--fg)" }}>
                  {m.short}
                </div>
                <div className="text-[10.5px] mt-0.5" style={{ color: "var(--muted)" }}>
                  {disabled ? "Coming soon" : m.tagline}
                </div>
              </button>
            );
          })}
        </div>
      </Row>

      <Row
        label="Default language"
        help="Source language to assume when auto-detect is off."
      >
        <select
          value={prefs.defaultLanguage}
          onChange={(e) => { void patch({ defaultLanguage: e.target.value }); }}
          className="h-9 px-3 pr-8 rounded-lg text-[12.5px] outline-none min-w-[200px]"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            color: "var(--fg)",
            appearance: "none",
          }}
        >
          {modelLanguages.map((code) => (
            <option key={code} value={code}>
              {LANGUAGE_LABELS[code] ?? code}
            </option>
          ))}
        </select>
      </Row>

      <Row
        label="Speaker diarization by default"
        help="Label who said what — only works with Parakeet and Whisper."
      >
        <Toggle
          checked={prefs.defaultDiarize}
          onChange={(v) => { void patch({ defaultDiarize: v }); }}
        />
      </Row>

      <Row
        label="Auto-translate to English"
        help="Fire the English translation as soon as a transcript finishes."
      >
        <Toggle
          checked={prefs.autoTranslateToEn}
          onChange={(v) => { void patch({ autoTranslateToEn: v }); }}
        />
      </Row>

      <Row
        label="Translation provider"
        help="Pick a provider. Only enabled providers appear here."
      >
        <select
          value={prefs.translationProvider}
          onChange={(e) => { void patch({ translationProvider: e.target.value as "llm" }); }}
          className="h-9 px-3 pr-8 rounded-lg text-[12.5px] outline-none min-w-[200px]"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            color: "var(--fg)",
            appearance: "none",
          }}
        >
          {providers.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
      </Row>
    </Section>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/settings/defaults-section.tsx
git commit -m "slice6: defaults section (model, language, diarize, auto-translate, provider)"
```

### Task 6.4: Account section

**Files:**
- Create: `web/components/settings/account-section.tsx`

- [ ] **Step 1: Create**

```tsx
// web/components/settings/account-section.tsx
import { Row, Section } from "./section";

export function AccountSection({ email }: { email: string | null }) {
  return (
    <Section title="Account">
      <Row label="Email">
        <span className="text-[13px] font-mono" style={{ color: "var(--muted)" }}>
          {email ?? "—"}
        </span>
      </Row>
      <Row label="Plan">
        <div className="flex items-center gap-2">
          <span
            className="px-2 py-0.5 rounded text-[10.5px] font-mono font-semibold uppercase tracking-wider"
            style={{
              background: "color-mix(in srgb, var(--accent) 14%, transparent)",
              color: "var(--accent)",
            }}
          >
            Free
          </span>
          <span className="text-[11.5px]" style={{ color: "var(--muted)" }}>
            Billing lives elsewhere — this is a placeholder until the plan feature lands.
          </span>
        </div>
      </Row>
    </Section>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/components/settings/account-section.tsx
git commit -m "slice6: account section placeholder"
```

### Task 6.5: Compose full Settings page

**Files:**
- Modify: `web/app/(app)/settings/page.tsx`

- [ ] **Step 1: Swap in the full composition**

```tsx
// web/app/(app)/settings/page.tsx
import { getCurrentUser } from "@/lib/auth";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { ProfileSection } from "@/components/settings/profile-section";
import { DefaultsSection } from "@/components/settings/defaults-section";
import { AccountSection } from "@/components/settings/account-section";
import { DangerZone } from "@/components/settings/danger-zone";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  return (
    <div className="flex flex-1 flex-col" style={{ background: "var(--bg)" }}>
      <header className="px-8 pt-7 pb-2">
        <div
          className="text-[12px] font-semibold uppercase tracking-[0.14em]"
          style={{ color: "var(--muted)" }}
        >
          Preferences
        </div>
        <h1
          className="font-serif text-[34px] leading-tight tracking-tight mt-1"
          style={{ color: "var(--fg)" }}
        >
          Settings
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-8 pb-12">
        <div className="max-w-[760px] space-y-8 pt-6">
          <AppearanceSection />
          <DefaultsSection />
          <ProfileSection name={user.name} email={user.email} image={user.image} />
          <AccountSection email={user.email} />
          <DangerZone />
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Build + manual QA**

Run: `cd web && npm run build`

QA:
- Change each default → persists → new-modal reflects defaults.
- "Delete all transcripts" requires "DELETE" typed exactly.
- Deletion succeeds and redirects to `/library` (empty).

- [ ] **Step 3: Commit**

```bash
git add web/app/\(app\)/settings/page.tsx
git commit -m "slice6: full Settings page composition"
```

### Task 6.6: Sync new-modal with user defaults

**Files:**
- Verify: `web/components/new-modal/new-modal.tsx`

Already prefills from `prefs.defaultAsrModel / defaultLanguage / defaultDiarize / autoTranslateToEn` (Task 2.10). Nothing to do here unless the refactor missed any field.

- [ ] **Step 1: Audit**

Run: `grep -n "prefs\." web/components/new-modal/new-modal.tsx`
Expected: four hits — `defaultAsrModel`, `defaultLanguage`, `autoTranslateToEn`, `defaultDiarize`.

- [ ] **Step 2: If any missing, add them per Task 2.10's shape**

- [ ] **Step 3: Commit only if changed**

```bash
git add web/components/new-modal/new-modal.tsx
git commit -m "slice6: confirm new-modal pre-fills from user defaults"
```

(If nothing changed, skip the commit.)

### Task 6.7: Slice 6 smoke + commit marker

- [ ] **Step 1: Full verification**

```bash
cd web && npm run lint && npx tsc --noEmit && npm run build
cd ../api && pytest -v
```

- [ ] **Step 2: Manual QA**

1. `/settings` — all five sections present.
2. Change Default Model → open new-modal → that model is pre-selected.
3. Change Default Language → new-modal shows it.
4. Toggle Auto-translate → new-modal's Translate chip reflects.
5. Danger zone: typed "delet" → button disabled; typed "DELETE" → enabled.
6. Run delete-all from a scratch DB → transcripts emptied, library shows empty state.

- [ ] **Step 3: Commit marker**

```bash
cd .. && git commit --allow-empty -m "slice6: settings complete"
```

---

## Final pass

### Task F.1: Overall regression sweep

- [ ] **Step 1: Full clean build**

```bash
cd web && rm -rf .next && npm run lint && npx tsc --noEmit && npm run build
cd ../api && pytest -v
```

- [ ] **Step 2: Cross-slice QA**

Walk every acceptance criterion from spec §3 (also copied at the head of each slice in this plan). Any miss → add a task under the relevant slice and re-run.

- [ ] **Step 3: Push**

```bash
git push origin main
```

---

## Plan self-review

Ran the self-review checklist:

**1. Spec coverage.**

| Spec section | Plan task |
|---|---|
| §3 Slice 1 — Foundation | Tasks 1.1–1.17 |
| §3 Slice 2 — Library + New-modal | Tasks 2.1–2.12 |
| §3 Slice 3 — Detail + Player + Export | Tasks 3.1–3.12 |
| §3 Slice 4 — Summary rework | Tasks 4.1–4.9 |
| §3 Slice 5 — Translation subsystem | Tasks 5.1–5.21 |
| §3 Slice 6 — Settings completion | Tasks 6.1–6.7 |
| §5.1 `preferences Json` column | Task 1.1 |
| §5.2 `tldr_long` extension | Tasks 4.1–4.3 |
| §5.3 `Translation` table | Task 5.1 |
| §6.1 `/api/preferences` | Task 1.3 |
| §6.1 `/api/transcriptions/bulk` | Task 6.1 |
| §6.1 `/api/translate/segments` | Task 5.11 |
| §6.1 `/api/translate/insights` | Task 5.12 |
| §6.1 `GET /api/transcriptions/[id]` extended | Task 5.13 |
| §6.2 `/translate/segments` FastAPI | Task 5.10 |
| §6.2 `/translate/insights` FastAPI | Task 5.10 |
| §6.2 `/translate/models` FastAPI | Task 5.10 |
| §6.2 `/health` extension | Task 5.10 |
| §7.1 `TranslationBackend` Protocol | Task 5.2 |
| §7.2 Registry | Task 5.2 |
| §7.3 LLM backend | Task 5.3 |
| §7.4 Riva stub | Task 5.4 |
| §7.5 End-to-end flow | Tasks 5.7–5.15 |
| §7.6 `useTranslation` hook | Task 5.15 |
| §8 Error paths | Tasks 4.3 (legacy summary), 5.7 (batch failure), 5.14 (retranscribe invalidate), 5.17 (UI partial-failure), 6.1 (bulk partial errors) |
| §9 Backend unit tests | Tasks 4.1, 5.5, 5.6, 5.8, 5.9, 5.20 |
| §9.4 Byte-identical export regression | Task 3.12 |

Every spec requirement has at least one task.

**2. Placeholder scan.**

Remaining intentional leftover: `Task 2.10 Step 1` says "Paste existing submit flow from new-form.tsx here" — this is a **move** instruction with the source file named, not a TODO, so acceptable. All other steps show concrete code or concrete commands.

**3. Type consistency.**

- `Preferences` / `PreferencesPartial` / `getPreferences` / `setPreferences` consistent across Tasks 1.2 / 1.3 / 1.7 / 6.3.
- `AsrModelId` extended in Task 2.1 is consumed by Tasks 2.10 + 6.3 correctly.
- `BigSummary.tldrLong` — Pydantic field `tldr_long` in Task 4.2, TS field `tldrLong` in Task 4.3; UI consumes via `tldrLong` in Task 4.4 and `summary.tldrLong` in Task 4.7.
- `TranslateItem` shape identical across Tasks 5.2 / 5.3 / 5.7 / all tests.
- `useTranslation` hook shape matches spec §7.6; SummaryTab + TranscriptTab consume the same fields.

**4. Ambiguity.**

- Task 2.10 Step 1 flags the refactor required (move submit into `lib/new-transcription.ts`); explicit that `new-form.tsx` calls through.
- Task 5.18 Step 2 names the exact hoist pattern for `useTranslation`.
- Task 3.7 Step 2 explicitly says the modal wrapper becomes `<Dialog>`.

No remaining ambiguities.

---

## Execution handoff

Plan complete and saved to `docs/superpowers/plans/2026-04-20-scribe-more-improvement-plan.md`. Two execution options:

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration. Works well when each slice's tasks can be vetted independently.

**2. Inline Execution** — Execute tasks in this session using `superpowers:executing-plans`, batch execution with checkpoints for review. Better when you want to watch the work live.

Which approach?




