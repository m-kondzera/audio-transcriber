# Waveform effect stabilization implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop `web/components/detail/player/waveform.tsx` from tearing down and recreating its `WaveSurfer` instance on every parent re-render, which is currently spamming the dev console with `AbortError` and issuing many back-to-back `/api/transcriptions/:id/audio` requests for a single page view.

**Architecture:** Split the component's single creation effect into two effects. A `useLayoutEffect` mirrors the three callback props (`onReady`, `onTimeUpdate`, `onPlayStateChange`) into a ref on every render. The `WaveSurfer` lifecycle effect dispatches through that ref and only re-runs when `src` changes. Public API stays identical — callers keep passing inline callbacks.

**Tech Stack:** Next.js 16 (React 19), `wavesurfer.js` 7.12.6, TypeScript.

**Spec:** `docs/superpowers/specs/2026-04-21-waveform-effect-stabilization-design.md`

**Testing note:** The `web/` workspace has no unit-test framework (no jest/vitest, no testing-library). Verification is manual, exactly as the spec's `Testing (manual)` section describes. Do not add a test framework for this change — that is out of scope.

---

## File Structure

- **Modify:** `web/components/detail/player/waveform.tsx` — the only file this plan touches.

No new files, no caller changes. `web/components/detail/player/player-bar.tsx`, `web/components/detail/detail-shell.tsx`, and `web/components/detail/use-detail-state.ts` stay exactly as they are — the component is being made tolerant of their inline callbacks, not the other way around.

---

## Task 1: Refactor `Waveform` to callback-mirror pattern

**Files:**
- Modify: `web/components/detail/player/waveform.tsx` (lines 1–77, full rewrite of the function body — same public signature)

- [ ] **Step 1: Read the file and confirm current state**

Run the Read tool on `web/components/detail/player/waveform.tsx`. Confirm:
- The file is 77 lines.
- The creation effect's dependency array on line 70 is exactly `[src, onReady, onTimeUpdate, onPlayStateChange, waveRef]` — all five callbacks/refs.
- The cleanup on lines 65–69 calls `ws.destroy()` at line 67.

If any of those three checks don't match, stop and report — the spec's root cause analysis assumes this exact state.

- [ ] **Step 2: Rewrite the file**

Overwrite `web/components/detail/player/waveform.tsx` with the following content. The diff is:

1. Import `useLayoutEffect` alongside the existing `useEffect, useRef`.
2. Add a `Callbacks` type (internal to this file).
3. Add a `callbacksRef` that holds the latest callback props.
4. Add a `useLayoutEffect` (no deps array — runs every render) that refreshes `callbacksRef.current`.
5. Inside the existing creation effect, change each `ws.on(...)` handler to dispatch through `callbacksRef.current.*`.
6. Reduce the creation effect's dependency array from five entries to `[src]`.

Full file content:

```tsx
// web/components/detail/player/waveform.tsx
"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import WaveSurfer from "wavesurfer.js";
import type { MutableRefObject } from "react";

type Ctl = {
  play: () => void;
  pause: () => void;
  seekTo: (ratio: number) => void;
  setSpeed: (r: number) => void;
};

type Callbacks = {
  onReady: (durationSec: number) => void;
  onTimeUpdate: (sec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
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
  const callbacksRef = useRef<Callbacks>({ onReady, onTimeUpdate, onPlayStateChange });

  useLayoutEffect(() => {
    callbacksRef.current = { onReady, onTimeUpdate, onPlayStateChange };
  });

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

    ws.on("ready", () => callbacksRef.current.onReady(ws.getDuration()));
    ws.on("audioprocess", () => callbacksRef.current.onTimeUpdate(ws.getCurrentTime()));
    ws.on("seeking", () => callbacksRef.current.onTimeUpdate(ws.getCurrentTime()));
    ws.on("play", () => callbacksRef.current.onPlayStateChange(true));
    ws.on("pause", () => callbacksRef.current.onPlayStateChange(false));
    ws.on("finish", () => callbacksRef.current.onPlayStateChange(false));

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
  }, [src]);

  useEffect(() => {
    wsRef.current?.setPlaybackRate(speed, false);
  }, [speed]);

  return <div ref={containerRef} className="relative h-[44px] cursor-pointer" />;
}
```

Points to double-check against the file you just wrote:
- The `useLayoutEffect` has **no dependency array** (not `[]`, not `[onReady, ...]`). Omitting the array is intentional: it runs after every render so the ref is always fresh.
- The creation effect's dep array is exactly `[src]`.
- `callbacksRef` is initialized with the first-render callback values (so even if the ready/play events fire before the layout effect runs on mount, which they won't, the ref is populated).
- Every `ws.on(...)` handler reads through `callbacksRef.current.*` — none of them close over the raw prop.

- [ ] **Step 3: Lint the file**

From the repository root:

```bash
npm --prefix web run lint
```

Expected: clean exit (status 0). Warnings about unrelated files are fine; there must be no errors or warnings on `waveform.tsx`.

If `react-hooks/exhaustive-deps` flags the `[src]` array: add exactly this line immediately above `}, [src]);`:

```tsx
    // eslint-disable-next-line react-hooks/exhaustive-deps
```

Do not add any other eslint-disable comments. Do not widen the dep array — widening it re-introduces the bug.

- [ ] **Step 4: Start the dev server**

From the repository root:

```bash
npm run dev
```

This runs `web` and `api` concurrently. Wait until the console shows `web | ✓ Ready on http://localhost:3000` (or the Next.js equivalent). Keep this running for steps 5–8.

- [ ] **Step 5: Verify mount fetch count**

Open the browser to `http://localhost:3000/library`. Click any transcript to navigate to its detail page (`/t/<id>`). Open the browser DevTools Network panel **and** watch the server log.

Expected in the server log during and immediately after the page load:
- **Exactly one** `GET /api/transcriptions/:id/audio 302` line (or **exactly two** if React StrictMode double-invokes mount effects in dev — both are acceptable and documented in the spec).
- **Zero** `unhandledRejection: AbortError: signal is aborted without reason` lines.
- **Zero** `Progress tracking error: AbortError: BodyStreamBuffer was aborted` lines.

If you see three or more `/audio` requests, or any `AbortError` line: the refactor is not correct. Re-check Step 2 — the most likely cause is the creation effect's dep array still containing something besides `src`.

- [ ] **Step 6: Verify playback works**

On the same detail page:
1. Click the play button. The waveform cursor should advance, and the `"NN:NN remaining"` counter in the player bar should decrement in real time.
2. Let it play for ~15 seconds.
3. During playback, check the server log: **zero** additional `/api/transcriptions/:id/audio` requests beyond the initial one (or two in StrictMode) from Step 5, and **zero** `AbortError` lines.
4. Click pause. Play/pause icon toggles and the counter stops.
5. Click the back-10s transport button, then the forward-10s button. Cursor and counter reflect the jumps.
6. Click somewhere on the waveform. Cursor seeks there.
7. Change playback speed via the speed control to 0.75, 1.25, 1.5, back to 1. No errors, speed changes apply.

- [ ] **Step 7: Verify teardown on navigation**

1. Click the back-arrow in the top-left of the player bar to return to `/library`.
2. Server log: **zero** `AbortError` lines during or after the navigation.
3. Click back into the same transcript.
4. Server log: **one** (or two under StrictMode) fresh `/audio` request, no `AbortError`.

- [ ] **Step 8: Stop the dev server**

In the terminal running `npm run dev`, press `Ctrl+C`. Confirm both `web` and `api` shut down cleanly.

- [ ] **Step 9: Commit**

From the repository root:

```bash
git add web/components/detail/player/waveform.tsx
git commit -m "fix: stabilize Waveform effect lifecycle

Split the single creation effect into a layout-effect callback mirror
and a src-scoped lifecycle effect. Prevents destroy/recreate loop caused
by unstable inline callback props from parent components, eliminating
AbortError console spam and repeated /audio fetches."
```

Verify with `git log -1 --stat` that only `web/components/detail/player/waveform.tsx` was committed.
