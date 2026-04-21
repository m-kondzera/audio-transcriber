# Waveform effect stabilization

**Date:** 2026-04-21
**Scope:** `web/components/detail/player/waveform.tsx`

## Problem

The dev console is flooded with two recurring errors on any transcript detail page:

```
[browser] Progress tracking error: AbortError: BodyStreamBuffer was aborted
    at Waveform.useEffect (components/detail/player/waveform.tsx:67:10)
```

```
[browser] ⨯ unhandledRejection: AbortError: signal is aborted without reason
    at Waveform.useEffect (components/detail/player/waveform.tsx:67:10)
```

Alongside the errors, the server log shows the same `/api/transcriptions/:id/audio` request being issued and 302-redirected many times in quick succession for a single page view.

## Root cause

`Waveform`'s creation effect has this dependency array:

```ts
}, [src, onReady, onTimeUpdate, onPlayStateChange, waveRef]);
```

Three of those four callback props are passed as fresh inline arrow functions on every render of the parent chain:

- `player-bar.tsx:175` — `onReady={() => {}}` (a no-op that exists only to satisfy the prop).
- `detail-shell.tsx:104` — `onPlayStateChange={(p) => state.setPlaying(p)}` (a pointless wrapper around a stable state setter).
- `onTimeUpdate` is actually stable (it's `state.setCurrentTime`), but that doesn't matter — any one unstable callback is enough.

`DetailShell` re-renders constantly: stream events, `currentTime` updates at roughly 10 Hz during playback, tab switches, etc. Each re-render produces new identities for those callbacks, which invalidates `Waveform`'s dep array, which tears down WaveSurfer via `ws.destroy()`. The destroy aborts WaveSurfer's in-flight audio fetch, and its internal progress reader surfaces the abort as an unhandled rejection. Immediately afterwards a new WaveSurfer is created and begins a fresh fetch — which is aborted again on the next render. The log pattern (many back-to-back `302`s interleaved with AbortErrors) matches this loop exactly.

## Design

### Goal

Stop tearing down WaveSurfer on every render without changing the public props of `Waveform` and without requiring callers to memoize anything.

### Mechanism

Split the current single effect into two:

1. **Callback mirror (runs every render).** A `useLayoutEffect` that copies the current callback props into a single `callbacksRef` of shape `{ onReady, onTimeUpdate, onPlayStateChange }`. No subscriptions, no cleanup — just `ref.current = { ... }`. Layout timing ensures the ref is fresh before any WaveSurfer event can fire on the next frame.
2. **WaveSurfer lifecycle (runs only when `src` changes).** The existing creation effect, but with its dependency array reduced to `[src]`. Its event handlers dispatch through `callbacksRef.current.*`, so they always call the latest closures without the effect re-running.

`waveRef` is already a stable React ref object and must not be in the dep array.

### Public API

Unchanged. Callers continue to pass whatever callbacks they want, memoized or not. The component tolerates inline functions by design.

### Data flow

- **Mount or `src` change** → create WaveSurfer, wire events through `callbacksRef`, assign `waveRef.current`.
- **Every subsequent render** → `callbacksRef` is refreshed before any event can observe a stale closure.
- **Unmount or `src` change** → `ws.destroy()`, null `waveRef.current` and `wsRef.current`.

### Error handling

No new swallowing code. Once the effect stops thrashing, the AbortError log spam disappears on its own. If `src` ever legitimately changes, WaveSurfer's internal fetch will abort exactly once, which is the correct expected behavior.

## Testing (manual)

- Load a transcript detail page in dev. Expect exactly one `GET /api/transcriptions/:id/audio` for the initial mount (two under React StrictMode double-invoke, which is expected and benign).
- Play for 15 seconds. Expect zero further `/audio` fetches and zero `AbortError` lines in the console.
- Verify play/pause, 10 s skip backward/forward, click-to-seek on the waveform, and the speed control (0.75× / 1× / 1.25× / 1.5×) all still work.
- Navigate away from the detail page and back. Expect clean teardown on exit and one fresh fetch on re-entry.

## Out of scope

- Callsite cleanup (`onReady={() => {}}`, the `onPlayStateChange` wrapper, etc.). The fix is deliberately localized; callers remain free to pass inline functions.
- Any change to the `/api/transcriptions/:id/audio` route, its 302 redirect, or WaveSurfer's fetch internals.
- `mini-waveform.tsx` and `waveform-player.tsx`. Not implicated in the reported errors.

## Files touched

- `web/components/detail/player/waveform.tsx` — the only file changed.
