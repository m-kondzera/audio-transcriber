# Transcript UX Improvements — Design

Date: 2026-04-21
Status: approved, pending implementation plan

## Problem

The transcript tab has four specific UX gaps:

1. **No indication of what's currently playing.** The user has no visual anchor linking audio position to transcript text.
2. **No autoscroll.** For long transcripts, the user must manually scroll to follow along with playback.
3. **Search filters segments instead of highlighting matches.** Typing in search hides non-matching segments, destroying context. Matches are not visually marked.
4. **Punctuation has leading spaces.** Stored text shows `"right now , this video"` and `"both of these tools ."` — obviously wrong.

Root cause of #4: NVIDIA Parakeet returns punctuation as **separate word tokens** (`,`, `.`, `?`). The backend joins every word with `" "` at `api/asr/base.py:125` (`text=" ".join(w.word for w in cur).strip()`), so standalone punctuation tokens end up space-separated from the word they should attach to. Confirmed by reading `segments_from_words` and `regroup_by_speaker`; both have the same bug.

## Goals

- Active segment is visually highlighted during playback.
- Autoscroll is available as an opt-in toggle (off by default, persisted).
- Search highlights matches inline with prev/next navigation and a match counter.
- Existing and future transcripts display clean punctuation.

## Non-goals

- Keyboard shortcuts (`Cmd+F`, `Enter`-to-next).
- Persisting the search query or active match across navigation.
- Highlighting search matches in translated/sidebyside views (first pass: original only).
- Deduplicating back-to-back punctuation tokens (`",,"`) — belongs to ASR quality, not this feature.
- Re-running detokenization on translated text — LLM output doesn't have the token-split problem.

## Decisions

- **Punctuation fix scope:** fix forward + backfill existing rows via one-shot migration.
- **Active-segment match rule:** sticky until next — `activeIndex = last i where segments[i].start <= currentTime`. No flicker in inter-segment gaps.
- **Autoscroll positioning:** fixed third — active segment pinned to ~1/3 from the top of the scroll container (YouTube-transcript pattern).
- **Autoscroll user-scroll handling:** temporary pause — user scroll pauses autoscroll; a "Resume autoscroll" pill appears and resumes on click.
- **Search behavior:** highlight-only with prev/next — all segments stay visible, matches get `<mark>` background, active match visually distinct, counter shows `N of M`.

## Architecture

Four changes across two processes; no new API routes, no schema changes.

### Backend (`api/`)

1. **`api/asr/base.py`** — introduce `detokenize(words: list[Word]) -> str` that joins word tokens while gluing punctuation tokens to adjacent words. Replace the two `" ".join(...)` call sites in `segments_from_words` and `regroup_by_speaker`. `SENT_END` splitting logic is unchanged — it only reads `word[-1]`, which still works on sentence-ending punctuation tokens.
2. **`web/scripts/migrate-detokenize.ts`** — one-shot TS script using Prisma (the Python backend doesn't touch the DB; Prisma lives in `web/`). For each `Transcript` row with segments JSON, re-run detokenization on the stored `words[]` to regenerate `text` per segment and the top-level `text`. For Whisper-produced rows where `words[]` is empty, fall back to a regex cleanup on the existing text. Idempotent. Invoked via `npx tsx web/scripts/migrate-detokenize.ts [--dry-run] [--only <id>] [--yes]`.

### Frontend (`web/components/detail/transcript/`)

3. **`tab.tsx`** — accept a `currentTime: number` prop from `DetailShell`. Derive `activeIndex` with the sticky-until-next rule. Add autoscroll toggle (persisted to localStorage as `scribe.detail.autoscroll`) and user-scroll interrupt logic. Replace filter-search with highlight-search: prev/next buttons, match counter, no segment hiding.
4. **`segment.tsx`** — new `isActive: boolean` and `matches: Array<{ start: number; length: number; isActiveMatch: boolean }>` props (the tab passes only the matches that fall inside this segment). Active row gets accent-tinted border/background (mirroring `chapters-tab.tsx:93-94`). Text renders with `<mark>` spans for search matches: inactive matches use a soft accent-tinted background; the active match adds a visible outline/ring on top of the same background.

### Data flow

- `useDetailState.currentTime` (already exists) → `DetailShell` → `TranscriptTab` → active-segment derivation.
- Autoscroll trigger: `useEffect` on `activeIndex` / `autoscrollOn` / `userScrollPaused`; reads the scroll container (the `<section>` in `detail-shell.tsx:152`, passed down as a ref).
- Scroll interrupt: `scroll` event listener on the same container. A `suppressNext` ref, held open for ~200ms after a programmatic scroll, distinguishes programmatic scrolls from user scrolls.

## Components & files changed

### New files

- `web/scripts/migrate-detokenize.ts` — migration script using Prisma. `--dry-run` prints first 5 before/after diffs and the total count, writes nothing. `--only <id>` runs one transcript. `--yes` skips interactive confirmation.
- `api/tests/test_detokenize.py` — unit tests for `detokenize()`.
- `web/components/detail/transcript/search-bar.tsx` — extracted search input + prev/next buttons + `N of M` counter.
- `web/components/detail/transcript/autoscroll-toggle.tsx` — icon toggle + "Resume autoscroll" pill.

### Changed files

- `api/asr/base.py` — add `detokenize`, replace two call sites.
- `api/tests/test_segments_from_words.py` — add one fixture with separate-token punctuation to prove the new path. Existing tests unchanged (they use already-joined tokens like `"world."`).
- `web/components/detail/detail-shell.tsx` — pass `currentTime` and the scroll-container ref into `TranscriptTab`.
- `web/components/detail/transcript/tab.tsx` — active-segment derivation, autoscroll effect, swap filter → highlight search.
- `web/components/detail/transcript/segment.tsx` — `isActive` and `matches` props, `<mark>` rendering with active-match outline.

## Key logic

### Active-segment derivation (`tab.tsx`)

```
activeIndex = last i where segments[i].start <= currentTime, else -1
```

Binary search. `useMemo` keyed on `currentTime` and `segments.length`. `-1` means "before the first segment" (e.g. `currentTime = 0` and first segment starts > 0) — nothing highlighted.

### Autoscroll effect (`tab.tsx`)

```
useEffect on (activeIndex, autoscrollOn, userScrollPaused):
  if !autoscrollOn || userScrollPaused || activeIndex < 0: return
  el = segmentRefs[activeIndex].current
  container = scrollContainerRef.current
  if !el || !container: return
  target = el.offsetTop - container.clientHeight / 3
  suppressNextScrollRef.current = Date.now()
  container.scrollTo({ top: target, behavior: "smooth" })
```

### User-scroll interrupt (`tab.tsx`)

```
onScroll:
  if Date.now() - suppressNextScrollRef.current < 200:
    return  // this event was triggered by our scrollTo
  setUserScrollPaused(true)
```

Smooth scroll fires multiple `scroll` events; a time window (~200ms) is used instead of a single-shot boolean. This means a user scroll within 200ms of an autoscroll is absorbed; worst case is a one-tick miss, not a stuck state.

### Search match highlighting

- `query` is lowercased, matched against lowercased segment text using `indexOf` in a loop (not regex — keeps special characters literal).
- Match ranges stored as flat `Array<{ segmentIndex: number; start: number; length: number }>`.
- `activeMatchIndex` into that flat list; prev/next cycle it (wrap-around at both ends). Changing `activeMatchIndex` scrolls the match into view (a one-off scroll, independent of playback autoscroll — search nav always wins).
- **Query → activeMatchIndex reset:** any change to `query` resets `activeMatchIndex` to `0` if matches exist, else `-1`. Typing does not auto-scroll to the first match — only pressing prev/next (or clearing+retyping and hitting next) does.
- **Search nav interaction with autoscroll:** clicking prev/next puts the transcript into the same `userScrollPaused` state as a manual scroll. This way the Resume pill appears, and playback autoscroll doesn't yank the user away from the match they just jumped to. Clicking Resume (or toggling autoscroll off/on) re-centers on the active segment.
- Render: segment text is split at match boundaries; non-matches rendered as text, matches as `<mark>` with a soft accent-tinted background. The active match adds a visible outline/ring on top, so it's distinguishable from inactive matches.

### Punctuation detokenizer (`api/asr/base.py`)

```python
import re

_TRAILING_PUNCT_RE = re.compile(r"\s+([,.!?;:\)\]\}»”’])")
_LEADING_PUNCT_RE  = re.compile(r"([\(\[\{«“‘])\s+")

def detokenize(words: list[Word]) -> str:
    if not words:
        return ""
    text = " ".join(w.word for w in words)
    text = _TRAILING_PUNCT_RE.sub(r"\1", text)
    text = _LEADING_PUNCT_RE.sub(r"\1", text)
    return text.strip()
```

Regex-based to stay portable (the TS migration mirrors this in one line per regex). Handles standalone trailing punctuation tokens (`,` `.` `?` etc.) and opening brackets (`(` `[` etc.). Backward-compatible with Whisper output: already-punctuated tokens like `"world."` contain no whitespace-before-punct, so they pass through unchanged.

## Error handling

### Migration

- Single transaction per transcript — failure mid-run leaves each row either fully old or fully new, never mixed.
- `--dry-run` writes nothing. Default mode requires explicit confirmation (`--yes` or interactive prompt).
- Idempotent: if `detokenize(words)` output equals stored text, the row is skipped. Safe to re-run.
- No schema-level backup column. DB is local-only per `project_stack.md`. Optional: user can `pg_dump` the table before running — documented in script header.

### Frontend

- `segments` empty (still processing) — transcript tab is not rendered (gated by `isReady` in `detail-shell.tsx:70`).
- `currentTime` updates before segments load — `activeIndex = -1`, nothing highlighted, no autoscroll.
- Search query matches zero segments — counter shows `0 of 0`, prev/next disabled. No empty-state UI.
- localStorage unavailable (private mode) — autoscroll toggle defaults to off and changes don't persist. Same try/catch pattern as `scribe.detail.speed` in `detail-shell.tsx:28-38`.
- `scrollTo` on unmounted container — guarded with `if (!container) return`.

### Known race

The `suppressNext` window (~200ms) can absorb a user scroll that happens within 200ms of a programmatic scroll. Worst case: user scrolls, nothing pauses; they scroll again, and the second scroll is registered (outside the window). Documented in code comment.

## Testing

### Backend — `api/tests/test_detokenize.py`

- `detokenize([])` → `""`.
- Standalone comma: `["hello", ",", "world", "."]` → `"hello, world."`.
- Double punctuation: `["yes", ",", ",", "no"]` → `"yes,, no"`.
- Opening bracket: `["(", "see", "above", ")"]` → `"(see above)"`.
- Whisper-path compat: `["Hello", "world."]` → `"Hello world."`.

### Backend — `api/tests/test_segments_from_words.py`

Existing tests unchanged. Add one new test with separate-token punctuation fixtures to prove the new join path.

### Frontend — manual in-browser

- Play transcript → active segment highlighted; highlight follows playback; no flicker in gaps.
- Toggle autoscroll on → active segment scrolls to ~1/3 from top smoothly.
- Scroll manually → autoscroll pauses; "Resume" pill appears; click → snaps back to active segment.
- Search `"the"` → all matches highlighted; counter shows `N of M`; prev/next cycles and scrolls; active match visually distinct from inactive matches.
- Regressions: translated view, sidebyside view, click segment to seek, click timestamp button to seek — all still work.
- Open multi-minute transcript post-migration → punctuation is clean.

### Migration test plan

1. `--dry-run` on full DB. Inspect 5 before/after samples printed to stdout.
2. `--dry-run --only <id>` on one known-bad transcript.
3. Full run. Open 2–3 transcripts in UI; verify text and active-segment highlight both work.

## Rollout

1. Land backend detokenize + tests.
2. Land frontend UX changes.
3. Run migration `--dry-run`, then full.
4. Verify in UI.

Each step is independently revertible. The migration is idempotent, so a re-run after any later fixes is safe.
