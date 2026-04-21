# Transcript UX Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add active-segment highlight, opt-in autoscroll with temp-pause, highlight-only search with prev/next navigation, and fix the backend token-spacing bug across existing + future transcripts.

**Architecture:** Backend adds a regex-based `detokenize()` helper used at segment assembly time and also applied to top-level text in both ASR backends. A one-shot TS migration script re-runs the same logic (mirrored in TS) on stored segments. Frontend pipes `currentTime` and the scroll-container ref from `DetailShell` into `TranscriptTab`, which derives an active index, renders an active-segment highlight, runs an autoscroll effect with user-scroll interrupt, and replaces filter-search with highlight-only search with prev/next.

**Tech Stack:** Python 3.14 / FastAPI / nvidia-riva-client (backend); Next.js 16 App Router / React 19 / Tailwind v4 / Prisma 6 / PostgreSQL (frontend); wavesurfer.js (player); pytest (backend tests); no frontend test harness — manual in-browser verification.

**Prerequisite context (read before Task 1):** `docs/superpowers/specs/2026-04-21-transcript-ux-improvements-design.md`.

---

## Task 1: Add `detokenize()` helper to `api/asr/base.py`

**Files:**
- Create: `api/tests/test_detokenize.py`
- Modify: `api/asr/base.py` (add function only — not yet wired in)

- [ ] **Step 1: Write the failing test**

Create `api/tests/test_detokenize.py`:

```python
from api.asr.base import Word, detokenize


def w(word: str) -> Word:
    # start/end irrelevant for detokenize; use 0.0 defaults.
    return Word(start=0.0, end=0.0, word=word)


def test_empty_returns_empty():
    assert detokenize([]) == ""


def test_standalone_trailing_punctuation_glues():
    words = [w("hello"), w(","), w("world"), w(".")]
    assert detokenize(words) == "hello, world."


def test_double_comma_kept_verbatim():
    # We don't dedupe — that's an ASR-quality concern.
    words = [w("yes"), w(","), w(","), w("no")]
    assert detokenize(words) == "yes,, no"


def test_opening_bracket_glues_to_following_word():
    words = [w("("), w("see"), w("above"), w(")")]
    assert detokenize(words) == "(see above)"


def test_whisper_compat_already_punctuated_tokens():
    # Whisper tokens ship with punctuation embedded. No whitespace before
    # the period, so the regex leaves it alone.
    words = [w("Hello"), w("world.")]
    assert detokenize(words) == "Hello world."


def test_question_and_exclamation():
    words = [w("Really"), w("?"), w("Yes"), w("!")]
    assert detokenize(words) == "Really? Yes!"


def test_semicolon_and_colon():
    words = [w("one"), w(";"), w("two"), w(":"), w("three")]
    assert detokenize(words) == "one; two: three"
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `api/.venv/Scripts/python.exe -m pytest api/tests/test_detokenize.py -v`

Expected: All tests FAIL with `ImportError: cannot import name 'detokenize' from 'api.asr.base'`.

- [ ] **Step 3: Implement `detokenize`**

Edit `api/asr/base.py`. Add this at the top of the file alongside other imports, and add the function near `segments_from_words`:

At the top with other imports (after `from typing import Any, Protocol, runtime_checkable`):

```python
import re
```

Then, add these module-level constants and the function above `SENT_END` (or immediately after the `@dataclass` blocks, wherever reads most naturally):

```python
_TRAILING_PUNCT_RE = re.compile(r"\s+([,.!?;:\)\]\}»”’])")
_LEADING_PUNCT_RE = re.compile(r"([\(\[\{«“‘])\s+")


def detokenize(words: list[Word]) -> str:
    """Join word tokens, gluing standalone punctuation to adjacent words.

    NVIDIA Parakeet returns punctuation tokens (",", ".", "?") as separate
    WordInfo entries. Naively space-joining them produces "hello , world .".
    This function applies the space-join and then two regex passes to
    collapse the whitespace that surrounds attach-to-neighbor punctuation.

    Whisper-path tokens (already-punctuated like "world.") contain no
    whitespace before their punctuation, so they pass through unchanged.
    """
    if not words:
        return ""
    text = " ".join(w.word for w in words)
    text = _TRAILING_PUNCT_RE.sub(r"\1", text)
    text = _LEADING_PUNCT_RE.sub(r"\1", text)
    return text.strip()
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `api/.venv/Scripts/python.exe -m pytest api/tests/test_detokenize.py -v`

Expected: All 7 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add api/tests/test_detokenize.py api/asr/base.py
git commit -m "feat(asr): add detokenize() for punctuation-token glueing"
```

---

## Task 2: Wire `detokenize` into `segments_from_words` and `regroup_by_speaker`

**Files:**
- Modify: `api/asr/base.py` (two call sites — `segments_from_words` and `regroup_by_speaker`)
- Modify: `api/tests/test_segments_from_words.py` (add one fixture)
- Modify: `api/tests/test_regroup_by_speaker.py` (add one fixture)

- [ ] **Step 1: Add failing test in `test_segments_from_words.py`**

Append this test to `api/tests/test_segments_from_words.py`:

```python
def test_standalone_punctuation_tokens_are_glued():
    # Parakeet ships punctuation as separate WordInfo tokens. The segment
    # text should read cleanly after joining.
    words = [
        w(0.0, 0.2, "hello"),
        w(0.2, 0.25, ","),
        w(0.3, 0.5, "world"),
        w(0.5, 0.55, "."),
    ]
    segs = segments_from_words(words)
    assert len(segs) == 1
    assert segs[0].text == "hello, world."
```

- [ ] **Step 2: Add failing test in `test_regroup_by_speaker.py`**

Append this test to `api/tests/test_regroup_by_speaker.py`:

```python
def test_standalone_punctuation_tokens_are_glued():
    ws = [
        w(0.0, 0.2, "hello", "SPEAKER_00"),
        w(0.2, 0.25, ",", "SPEAKER_00"),
        w(0.3, 0.5, "world", "SPEAKER_00"),
        w(0.5, 0.55, ".", "SPEAKER_00"),
    ]
    segs = regroup_by_speaker(ws)
    assert len(segs) == 1
    assert segs[0].text == "hello, world."
```

- [ ] **Step 3: Run both tests to verify they fail**

Run: `api/.venv/Scripts/python.exe -m pytest api/tests/test_segments_from_words.py api/tests/test_regroup_by_speaker.py -v`

Expected: The two new tests FAIL — each produces `"hello , world ."` rather than `"hello, world."`. Existing tests in both files still pass.

- [ ] **Step 4: Replace the two `" ".join(...)` call sites in `api/asr/base.py`**

In `segments_from_words`, inside `flush()`:

Replace:
```python
        segments.append(
            Segment(
                start=cur[0].start,
                end=cur[-1].end,
                text=" ".join(w.word for w in cur).strip(),
                words=list(cur),
            )
        )
```

With:
```python
        segments.append(
            Segment(
                start=cur[0].start,
                end=cur[-1].end,
                text=detokenize(cur),
                words=list(cur),
            )
        )
```

In `regroup_by_speaker`, both inside the speaker-change branch and the trailing `if cur:` branch:

Replace (first occurrence):
```python
            segments.append(
                Segment(
                    start=cur[0].start,
                    end=cur[-1].end,
                    text=" ".join(x.word for x in cur).strip(),
                    speaker=cur_speaker,
                    words=list(cur),
                )
            )
```

With:
```python
            segments.append(
                Segment(
                    start=cur[0].start,
                    end=cur[-1].end,
                    text=detokenize(cur),
                    speaker=cur_speaker,
                    words=list(cur),
                )
            )
```

And replace (second occurrence, at end of function):
```python
    if cur:
        segments.append(
            Segment(
                start=cur[0].start,
                end=cur[-1].end,
                text=" ".join(x.word for x in cur).strip(),
                speaker=cur_speaker,
                words=list(cur),
            )
        )
```

With:
```python
    if cur:
        segments.append(
            Segment(
                start=cur[0].start,
                end=cur[-1].end,
                text=detokenize(cur),
                speaker=cur_speaker,
                words=list(cur),
            )
        )
```

- [ ] **Step 5: Run the full backend test suite to verify passes + no regressions**

Run: `api/.venv/Scripts/python.exe -m pytest api/tests -v`

Expected: All tests PASS. The new punctuation-glueing tests now pass; the existing `"Hello world."` fixtures pass because their tokens already contain embedded punctuation (no inter-token whitespace to collapse).

- [ ] **Step 6: Commit**

```bash
git add api/asr/base.py api/tests/test_segments_from_words.py api/tests/test_regroup_by_speaker.py
git commit -m "fix(asr): glue punctuation tokens in segment text assembly"
```

---

## Task 3: Clean top-level `text` in Parakeet and Whisper backends

**Files:**
- Modify: `api/asr/parakeet.py`
- Modify: `api/asr/whisper.py`

Top-level `TranscriptionResult.text` is assembled by joining `alt.transcript` from every chunk. The segment-level fix doesn't reach that string, so the exported plain-text (used for summaries, search, exports) still has the bug. Applying the same two regexes cleans it without re-running detokenize on the full word list.

- [ ] **Step 1: Modify `api/asr/parakeet.py`**

In `ParakeetBackend._call`, after the line `text = " ".join(p.strip() for p in text_parts if p.strip()).strip()`, apply the detokenize regexes via the exported helper.

First, import the helper — change:
```python
from .base import ASRBackend, Segment, TranscriptionResult, Word, segments_from_words
```

To:
```python
from .base import (
    ASRBackend,
    Segment,
    TranscriptionResult,
    Word,
    _LEADING_PUNCT_RE,
    _TRAILING_PUNCT_RE,
    segments_from_words,
)
```

Then replace:
```python
        text = " ".join(p.strip() for p in text_parts if p.strip()).strip()
        segments = segments_from_words(all_words) if all_words else (
            [Segment(start=offset_sec, end=offset_sec + duration, text=text)] if text else []
        )
```

With:
```python
        text = " ".join(p.strip() for p in text_parts if p.strip()).strip()
        text = _TRAILING_PUNCT_RE.sub(r"\1", text)
        text = _LEADING_PUNCT_RE.sub(r"\1", text)
        segments = segments_from_words(all_words) if all_words else (
            [Segment(start=offset_sec, end=offset_sec + duration, text=text)] if text else []
        )
```

- [ ] **Step 2: Modify `api/asr/whisper.py`**

Import the helper — change:
```python
from .base import ASRBackend, Segment, TranscriptionResult, Word
```

To:
```python
from .base import (
    ASRBackend,
    Segment,
    TranscriptionResult,
    Word,
    _LEADING_PUNCT_RE,
    _TRAILING_PUNCT_RE,
)
```

Then replace:
```python
        text = " ".join(p.strip() for p in text_parts if p.strip()).strip()

        # Whisper NIM: no word timestamps in practice — one chunk = one segment.
        if all_words:
            from .base import segments_from_words
            segments = segments_from_words(all_words)
```

With:
```python
        text = " ".join(p.strip() for p in text_parts if p.strip()).strip()
        text = _TRAILING_PUNCT_RE.sub(r"\1", text)
        text = _LEADING_PUNCT_RE.sub(r"\1", text)

        # Whisper NIM: no word timestamps in practice — one chunk = one segment.
        if all_words:
            from .base import segments_from_words
            segments = segments_from_words(all_words)
```

- [ ] **Step 3: Export the regex constants from `api/asr/base.py`**

Note: `_TRAILING_PUNCT_RE` and `_LEADING_PUNCT_RE` have a leading underscore by Python convention for "module-internal." Importing them across submodules is explicit — we're intentionally sharing. No code change needed; the `from .base import ...` in the two backends above works because Python respects explicit imports regardless of the leading underscore. Skip this step if you're confident; otherwise rename both constants to `TRAILING_PUNCT_RE` / `LEADING_PUNCT_RE` and update references in `api/asr/base.py`, `parakeet.py`, and `whisper.py`.

**Decision:** keep the underscore and rely on explicit import. Rationale: other modules aren't supposed to use these — they have `detokenize()` for the word-list path. The ASR backends are the exception and the underscore documents that.

- [ ] **Step 4: Run the backend test suite to confirm nothing regressed**

Run: `api/.venv/Scripts/python.exe -m pytest api/tests -v`

Expected: All tests PASS (no new tests; just verifying no imports or references broke).

- [ ] **Step 5: Commit**

```bash
git add api/asr/parakeet.py api/asr/whisper.py
git commit -m "fix(asr): apply detokenize regexes to top-level text in both backends"
```

---

## Task 4: Migration script — re-detokenize stored transcripts

**Files:**
- Modify: `web/package.json` (add `tsx` devDep)
- Create: `web/scripts/migrate-detokenize.ts`

- [ ] **Step 1: Install `tsx` as a devDep in `web/`**

Run from repo root:
```bash
npm --prefix web install --save-dev tsx
```

Expected: `web/package.json` now lists `tsx` in `devDependencies`; `web/package-lock.json` updates.

- [ ] **Step 2: Create the migration script**

Create `web/scripts/migrate-detokenize.ts`:

```typescript
/**
 * One-shot migration: re-detokenize stored Transcript segments and top-level text.
 *
 * Fixes the NIM/Parakeet " word , word " spacing bug on rows that were already
 * in the DB before api/asr/base.py::detokenize was introduced.
 *
 * Usage:
 *   npm --prefix web exec tsx scripts/migrate-detokenize.ts --dry-run
 *   npm --prefix web exec tsx scripts/migrate-detokenize.ts --only <transcriptId> --dry-run
 *   npm --prefix web exec tsx scripts/migrate-detokenize.ts --yes
 *
 * Idempotent: rows whose regenerated text matches the stored text are skipped.
 * Transaction-per-row: a crash mid-run leaves every row either fully old or
 * fully new, never partial.
 *
 * Mirrors api/asr/base.py::detokenize — keep in sync if the Python regex changes.
 */
import { PrismaClient } from "@prisma/client";
import * as readline from "node:readline/promises";

const TRAILING_PUNCT_RE = /\s+([,.!?;:\)\]\}»”’])/g;
const LEADING_PUNCT_RE = /([\(\[\{«“‘])\s+/g;

function detokenize(words: Array<{ word: string }>): string {
  if (!words || words.length === 0) return "";
  let text = words.map((w) => w.word).join(" ");
  text = text.replace(TRAILING_PUNCT_RE, "$1");
  text = text.replace(LEADING_PUNCT_RE, "$1");
  return text.trim();
}

function cleanText(text: string): string {
  return text.replace(TRAILING_PUNCT_RE, "$1").replace(LEADING_PUNCT_RE, "$1").trim();
}

type SegmentJson = {
  start: number;
  end: number;
  text: string;
  speaker?: string | null;
  words?: Array<{ start: number; end: number; word: string; confidence?: number; speaker?: string | null }>;
};

type RowChange = {
  id: string;
  title: string;
  beforeText: string;
  afterText: string;
  beforeSegSample: string;
  afterSegSample: string;
  newSegmentsJson: string;
  newTopText: string | null;
};

function rewriteRow(row: {
  id: string;
  title: string;
  segments: string | null;
  text: string | null;
}): RowChange | null {
  const rawSegments = row.segments;
  if (!rawSegments) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawSegments);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const segs = parsed as SegmentJson[];

  const newSegs: SegmentJson[] = segs.map((s) => {
    const words = s.words ?? [];
    if (words.length > 0) {
      return { ...s, text: detokenize(words), words };
    }
    return { ...s, text: cleanText(s.text ?? "") };
  });

  const newTop = row.text == null ? null : cleanText(row.text);

  const newSegJson = JSON.stringify(newSegs);
  const unchanged =
    newSegJson === rawSegments && newTop === row.text;
  if (unchanged) return null;

  return {
    id: row.id,
    title: row.title,
    beforeText: row.text ?? "",
    afterText: newTop ?? "",
    beforeSegSample: segs[0]?.text ?? "",
    afterSegSample: newSegs[0]?.text ?? "",
    newSegmentsJson: newSegJson,
    newTopText: newTop,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const autoYes = args.includes("--yes");
  const onlyIdx = args.indexOf("--only");
  const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;

  const prisma = new PrismaClient();
  try {
    const where = only ? { id: only } : {};
    const rows = await prisma.transcript.findMany({
      where,
      select: { id: true, title: true, segments: true, text: true },
    });

    console.log(`Scanning ${rows.length} transcripts…`);
    const changes: RowChange[] = [];
    for (const row of rows) {
      const change = rewriteRow(row);
      if (change) changes.push(change);
    }

    console.log(`Changes needed: ${changes.length} / ${rows.length}`);
    const sample = changes.slice(0, 5);
    for (const c of sample) {
      console.log("---");
      console.log(`id=${c.id} "${c.title}"`);
      console.log(`  segment[0] before: ${JSON.stringify(c.beforeSegSample.slice(0, 140))}`);
      console.log(`  segment[0] after : ${JSON.stringify(c.afterSegSample.slice(0, 140))}`);
    }

    if (dryRun) {
      console.log("\n[dry-run] No writes performed.");
      return;
    }
    if (changes.length === 0) {
      console.log("Nothing to do.");
      return;
    }

    if (!autoYes) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const ans = (await rl.question(`\nWrite ${changes.length} rows? [y/N] `)).trim().toLowerCase();
      rl.close();
      if (ans !== "y" && ans !== "yes") {
        console.log("Aborted.");
        return;
      }
    }

    let written = 0;
    for (const c of changes) {
      await prisma.$transaction(async (tx) => {
        await tx.transcript.update({
          where: { id: c.id },
          data: { segments: c.newSegmentsJson, text: c.newTopText },
        });
      });
      written += 1;
      if (written % 25 === 0) console.log(`  ${written}/${changes.length}…`);
    }
    console.log(`\nDone. Wrote ${written} rows.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 3: Dry-run the migration**

Run from repo root:
```bash
npm --prefix web exec tsx scripts/migrate-detokenize.ts -- --dry-run
```

Expected output:
- `Scanning N transcripts…`
- `Changes needed: M / N` — M should be > 0 if your DB has unfixed transcripts, or 0 if clean.
- Up to 5 `---` samples showing `segment[0] before:` and `segment[0] after:` — the after should have no `" ,"` or `" ."`.
- Ends with `[dry-run] No writes performed.`

- [ ] **Step 4: Sanity-check one transcript in isolation**

Pick one ID from the dry-run output (or from your library UI). Run:
```bash
npm --prefix web exec tsx scripts/migrate-detokenize.ts -- --only <transcriptId> --dry-run
```

Expected: `Scanning 1 transcripts…`, then either `Changes needed: 1 / 1` with a sample, or `Changes needed: 0 / 1` if already clean.

- [ ] **Step 5: Run the migration for real**

Run from repo root:
```bash
npm --prefix web exec tsx scripts/migrate-detokenize.ts
```

Expected: Same scan output, then an interactive prompt `Write M rows? [y/N]`. Answer `y`. Progress logs `25/M…`, `50/M…`, …, then `Done. Wrote M rows.`

- [ ] **Step 6: Verify in the UI**

Start the dev server:
```bash
npm run dev
```

Open 2–3 previously-bad transcripts in the UI. Confirm punctuation renders as `"hello, world."`, not `"hello , world ."`.

- [ ] **Step 7: Commit**

```bash
git add web/package.json web/package-lock.json web/scripts/migrate-detokenize.ts
git commit -m "chore(migrate): one-shot script to re-detokenize stored transcripts"
```

---

## Task 5: Plumb `currentTime` and scroll-container ref into `TranscriptTab`

**Files:**
- Modify: `web/components/detail/detail-shell.tsx`
- Modify: `web/components/detail/transcript/tab.tsx`

This task only adds the props — we don't use them yet. It makes the next few tasks additive.

- [ ] **Step 1: Add a scroll-container ref in `DetailShell`**

Edit `web/components/detail/detail-shell.tsx`. At the top of the file, add `useRef` to the React import:

Find:
```tsx
import { useState } from "react";
```

Replace with:
```tsx
import { useRef, useState } from "react";
```

Inside the `DetailShell` component body, near the existing `const [exportOpen, setExportOpen] = useState(false);`, add:

```tsx
  const scrollContainerRef = useRef<HTMLElement | null>(null);
```

The `| null` union mirrors the existing codebase pattern (`web/components/detail/use-detail-state.ts:13` uses `useRef<WaveformHandle | null>(null)`).

Find the `<section>` that wraps the tab content (around line 152):
```tsx
      <section className="flex-1 min-h-0 overflow-y-auto px-6 py-8 pb-24">
```

Replace with:
```tsx
      <section ref={scrollContainerRef} className="flex-1 min-h-0 overflow-y-auto px-6 py-8 pb-24">
```

- [ ] **Step 2: Pass `currentTime` and `scrollContainerRef` to `TranscriptTab`**

Still in `web/components/detail/detail-shell.tsx`, find the `TranscriptTab` render:
```tsx
        ) : state.activeTab === "transcript" ? (
          isReady ? (
            <TranscriptTab
              segments={stream.segments}
              sourceLang={transcript.language}
              onSeek={state.seekAndPlay}
              translation={translationEN}
            />
          ) : null
```

Replace with:
```tsx
        ) : state.activeTab === "transcript" ? (
          isReady ? (
            <TranscriptTab
              segments={stream.segments}
              sourceLang={transcript.language}
              onSeek={state.seekAndPlay}
              translation={translationEN}
              currentTime={state.currentTime}
              scrollContainerRef={scrollContainerRef}
            />
          ) : null
```

- [ ] **Step 3: Accept the new props in `TranscriptTab`**

Edit `web/components/detail/transcript/tab.tsx`. Find the props signature:
```tsx
export function TranscriptTab({
  segments,
  sourceLang,
  onSeek,
  translation,
  targetLang = "en",
  provider = "llm",
}: {
  segments: Segment[];
  sourceLang: string | null;
  onSeek: (sec: number) => void;
  translation: TranslationHook;
  targetLang?: string;
  provider?: string;
}) {
```

Replace with:
```tsx
export function TranscriptTab({
  segments,
  sourceLang,
  onSeek,
  translation,
  targetLang = "en",
  provider = "llm",
  currentTime,
  scrollContainerRef,
}: {
  segments: Segment[];
  sourceLang: string | null;
  onSeek: (sec: number) => void;
  translation: TranslationHook;
  targetLang?: string;
  provider?: string;
  currentTime: number;
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}) {
  void currentTime;
  void scrollContainerRef;
```

The two `void` statements suppress "unused prop" lint warnings until the next tasks consume them.

- [ ] **Step 4: Manual verify**

Start dev server if not running:
```bash
npm run dev
```

Open any transcript in the UI. Expected: the transcript tab renders as before; no console errors; the `<section>` still scrolls on overflow.

- [ ] **Step 5: Commit**

```bash
git add web/components/detail/detail-shell.tsx web/components/detail/transcript/tab.tsx
git commit -m "refactor(transcript): pipe currentTime and scroll ref into TranscriptTab"
```

---

## Task 6: Active-segment highlight

**Files:**
- Modify: `web/components/detail/transcript/tab.tsx` (derive `activeIndex`, pass to segment)
- Modify: `web/components/detail/transcript/segment.tsx` (accept `isActive`, add active styles)

- [ ] **Step 1: Derive `activeIndex` in `TranscriptTab`**

Edit `web/components/detail/transcript/tab.tsx`. Remove both `void` lines from Step 3 of Task 5 (we're about to use the props).

Just below the `translatedByIndex` memo, add:

```tsx
  // Sticky-until-next: active is the last segment whose start is <= currentTime.
  // Binary search — segments are start-sorted by construction (segments_from_words
  // appends in word order).
  const activeIndex = useMemo(() => {
    if (segments.length === 0) return -1;
    if (currentTime < segments[0].start) return -1;
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi + 1) / 2);
      if (segments[mid].start <= currentTime) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }, [segments, currentTime]);
```

- [ ] **Step 2: Pass `isActive` down to each `TranscriptSegment`**

In the same file, find the segments render:
```tsx
      <div className="space-y-1">
        {filtered.map((s) => {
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
```

Replace with:
```tsx
      <div className="space-y-1">
        {filtered.map((s) => {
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
              isActive={originalIndex === activeIndex}
            />
          );
        })}
      </div>
```

- [ ] **Step 3: Accept `isActive` in `TranscriptSegment` and apply active styling**

Edit `web/components/detail/transcript/segment.tsx`. Replace the props block:

```tsx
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
```

With:
```tsx
export function TranscriptSegment({
  index,
  original,
  translated,
  translatedFailed,
  speaker,
  start,
  view,
  onSeek,
  isActive,
}: {
  index: number;
  original: string;
  translated: string | null;
  translatedFailed: boolean;
  speaker: string | null;
  start: number;
  view: View;
  onSeek: (sec: number) => void;
  isActive: boolean;
}) {
```

Then replace the outer row `<div>`:
```tsx
    <div
      className="group flex gap-3 p-3 rounded-lg transition-colors hover:bg-[var(--surface)] cursor-pointer"
      onClick={handleRowClick}
    >
```

With:
```tsx
    <div
      className={[
        "group flex gap-3 p-3 rounded-lg transition-colors cursor-pointer",
        isActive
          ? "bg-[rgba(0,226,142,0.06)] border border-[rgba(0,226,142,0.4)]"
          : "border border-transparent hover:bg-[var(--surface)]",
      ].join(" ")}
      onClick={handleRowClick}
    >
```

The `border border-transparent` on the inactive variant prevents a 1px layout shift when the active border appears.

- [ ] **Step 4: Manual verify**

Start/keep dev server running. Open a transcript and hit play. Expected:
- The currently-playing segment row has a subtle green-tinted background and a thin green border.
- As playback progresses, the highlight moves to each new segment.
- During a short silence between two segments, the highlight stays on the last-played segment (doesn't flicker off) until the next one starts.
- Pausing keeps the current segment highlighted.
- `currentTime === 0` with the first segment starting > 0 → nothing highlighted.
- Hovering an inactive segment still shows the old hover-bg feel; hovering the active segment doesn't flicker.

- [ ] **Step 5: Commit**

```bash
git add web/components/detail/transcript/tab.tsx web/components/detail/transcript/segment.tsx
git commit -m "feat(transcript): highlight segment whose time range contains playhead"
```

---

## Task 7: Autoscroll toggle component + persisted state

**Files:**
- Create: `web/components/detail/transcript/autoscroll-toggle.tsx`
- Modify: `web/components/detail/transcript/tab.tsx`

This task adds the toggle UI and localStorage persistence. Task 8 wires the actual scroll behavior.

- [ ] **Step 1: Create the toggle component**

Create `web/components/detail/transcript/autoscroll-toggle.tsx`:

```tsx
"use client";

import { AlignVerticalJustifyCenter } from "lucide-react";

export function AutoscrollToggle({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!enabled)}
      className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11.5px] transition-colors"
      style={{
        background: enabled ? "rgba(0,226,142,0.08)" : "var(--surface)",
        border: `1px solid ${enabled ? "rgba(0,226,142,0.4)" : "var(--border)"}`,
        color: enabled ? "var(--accent)" : "var(--muted)",
      }}
      title={enabled ? "Autoscroll on — click to disable" : "Autoscroll off — click to enable"}
      aria-pressed={enabled}
    >
      <AlignVerticalJustifyCenter size={13} />
      Autoscroll
    </button>
  );
}
```

- [ ] **Step 2: Add localStorage-backed state in `TranscriptTab`**

Edit `web/components/detail/transcript/tab.tsx`. Add the import near the other local component imports:

```tsx
import { AutoscrollToggle } from "./autoscroll-toggle";
```

Update the React imports to add `useEffect`:

Find:
```tsx
import { useMemo, useState } from "react";
```

Replace with:
```tsx
import { useEffect, useMemo, useState } from "react";
```

Inside the component body, near the existing `const [view, setView] = useState<ViewMode>("original");`, add:

```tsx
  const [autoscroll, setAutoscroll] = useState<boolean>(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("scribe.detail.autoscroll");
      if (raw === "true") setAutoscroll(true);
    } catch {}
  }, []);

  const handleAutoscrollChange = (next: boolean) => {
    setAutoscroll(next);
    try {
      window.localStorage.setItem("scribe.detail.autoscroll", String(next));
    } catch {}
  };
```

Note: Reading localStorage inside a `useEffect` (not during render) avoids the hydration-mismatch pattern the library table already sidesteps per commit `94f30d0`.

- [ ] **Step 3: Render the toggle in the header row**

Still in `tab.tsx`, find the header row:

```tsx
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
```

Replace with:
```tsx
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <Tabs items={items} active={view} onChange={ensureIfNeeded} variant="segment-sub" />
        <div className="flex-1" />
        <AutoscrollToggle enabled={autoscroll} onChange={handleAutoscrollChange} />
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
```

- [ ] **Step 4: Manual verify**

Reload the transcript page. Expected:
- An "Autoscroll" pill shows between the view tabs and the search input. Muted by default.
- Click it — it turns green-tinted; `aria-pressed` becomes `true`.
- Reload the page — toggle state is persisted.
- Playing audio does **not** yet auto-scroll. That's next task.
- Toggling does not cause a hydration mismatch warning in the console (the useEffect pattern is deliberate).

- [ ] **Step 5: Commit**

```bash
git add web/components/detail/transcript/autoscroll-toggle.tsx web/components/detail/transcript/tab.tsx
git commit -m "feat(transcript): add autoscroll toggle with localStorage persistence"
```

---

## Task 8: Autoscroll scroll effect

**Files:**
- Modify: `web/components/detail/transcript/tab.tsx`

This task makes the toggle actually scroll the transcript to the active segment. User-scroll interrupt lands in Task 9.

- [ ] **Step 1: Add segment refs and the autoscroll effect**

Edit `web/components/detail/transcript/tab.tsx`. Add `useRef` to the React imports:

Find:
```tsx
import { useEffect, useMemo, useState } from "react";
```

Replace with:
```tsx
import { useEffect, useMemo, useRef, useState } from "react";
```

Inside the component body, below the existing hooks, add:

```tsx
  const segmentRefs = useRef<Array<HTMLDivElement | null>>([]);
  const suppressScrollUntilRef = useRef<number>(0);

  useEffect(() => {
    if (!autoscroll || activeIndex < 0) return;
    const container = scrollContainerRef.current;
    const el = segmentRefs.current[activeIndex];
    if (!container || !el) return;
    const target = el.offsetTop - container.clientHeight / 3;
    suppressScrollUntilRef.current = Date.now() + 200;
    container.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [activeIndex, autoscroll, scrollContainerRef]);
```

`offsetTop` is relative to the nearest positioned ancestor. The `<section>` wrapper in `detail-shell.tsx` has `overflow-y-auto` and is block-level; for this to resolve correctly, the section needs `position: relative`. It doesn't have an explicit position; `offsetTop` walks up to the next positioned parent, which in this layout is typically `body`. That's fine as long as everything between the section and the segments has `position: static` — which is the case today.

If during manual verify you observe the scroll target being wildly off, it's because `offsetTop` is measuring against a higher ancestor. Remediation: add `className="... relative"` to the `<section>` in `detail-shell.tsx`. Do that here if needed.

- [ ] **Step 2: Attach refs to each segment row**

Still in `tab.tsx`, update the segments render to attach refs. `TranscriptSegment` doesn't accept a ref today; the simplest path is to wrap the segment in a plain `<div>` with a ref:

Find:
```tsx
      <div className="space-y-1">
        {filtered.map((s) => {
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
              isActive={originalIndex === activeIndex}
            />
          );
        })}
      </div>
```

Replace with:
```tsx
      <div className="space-y-1">
        {filtered.map((s) => {
          const originalIndex = segments.indexOf(s);
          const t = translatedByIndex.get(originalIndex);
          return (
            <div
              key={`${originalIndex}-${s.start}`}
              ref={(el) => { segmentRefs.current[originalIndex] = el; }}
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
              />
            </div>
          );
        })}
      </div>
```

- [ ] **Step 3: Manual verify**

Reload the transcript page. Expected:
- With autoscroll **off**: playback highlights the active segment but the page doesn't scroll.
- Toggle autoscroll **on**: the next active-segment change scrolls the container so the active segment ends up about one-third down from the top. Smooth scroll.
- Scroll feels calm (no jitter — only one scrollTo per segment change).
- Click a timestamp button on a segment far down the list → audio seeks → the transcript scrolls to put that segment at 1/3.
- Toggle off → future active-segment changes do not trigger scrolls.
- Resize the window mid-playback → next scroll uses the new `clientHeight` correctly.

If the scroll target is wildly off: go back to Step 1 and add `relative` to the `<section>` classes in `detail-shell.tsx`.

- [ ] **Step 4: Commit**

```bash
git add web/components/detail/transcript/tab.tsx
git commit -m "feat(transcript): smooth autoscroll active segment to fixed third"
```

---

## Task 9: User-scroll interrupt + "Resume autoscroll" pill

**Files:**
- Modify: `web/components/detail/transcript/autoscroll-toggle.tsx` (add pill variant)
- Modify: `web/components/detail/transcript/tab.tsx`

- [ ] **Step 1: Add a `ResumeAutoscrollPill` export to the toggle file**

Edit `web/components/detail/transcript/autoscroll-toggle.tsx`. Add this below the existing `AutoscrollToggle` export:

```tsx
import { ArrowDown } from "lucide-react";

export function ResumeAutoscrollPill({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="fixed bottom-28 right-8 flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] font-medium shadow-lg transition-colors"
      style={{
        background: "var(--accent)",
        color: "var(--background)",
      }}
    >
      <ArrowDown size={13} />
      Resume autoscroll
    </button>
  );
}
```

Also add `ArrowDown` to the existing `lucide-react` import at the top if you'd rather avoid a second import line. Final top of file:

```tsx
"use client";

import { AlignVerticalJustifyCenter, ArrowDown } from "lucide-react";
```

(And remove the redundant `import { ArrowDown } from "lucide-react";` if you combined.)

`bottom-28` clears the player bar (`pb-24` on the scroll section). If the pill visually collides with the player on your setup, adjust to `bottom-32`.

- [ ] **Step 2: Add scroll listener and `userScrollPaused` state in `TranscriptTab`**

Edit `web/components/detail/transcript/tab.tsx`. Update the imports:

```tsx
import { AutoscrollToggle, ResumeAutoscrollPill } from "./autoscroll-toggle";
```

Inside the component body, below the autoscroll effect from Task 8, add a state and a listener:

```tsx
  const [userScrollPaused, setUserScrollPaused] = useState(false);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const onScroll = () => {
      // Our own programmatic scrolls fire a burst of scroll events —
      // ignore them for 200ms after scrollTo fires.
      if (Date.now() < suppressScrollUntilRef.current) return;
      if (autoscroll) setUserScrollPaused(true);
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, [autoscroll, scrollContainerRef]);

  // When the user toggles autoscroll off and back on (or clicks Resume),
  // clear the paused state so the next activeIndex change re-centers.
  useEffect(() => {
    if (!autoscroll) setUserScrollPaused(false);
  }, [autoscroll]);
```

- [ ] **Step 3: Gate the autoscroll effect on `!userScrollPaused`**

Update the effect from Task 8 — change the guard:

Find:
```tsx
  useEffect(() => {
    if (!autoscroll || activeIndex < 0) return;
    const container = scrollContainerRef.current;
```

Replace with:
```tsx
  useEffect(() => {
    if (!autoscroll || userScrollPaused || activeIndex < 0) return;
    const container = scrollContainerRef.current;
```

Update the dependency array to include `userScrollPaused`:

Find:
```tsx
  }, [activeIndex, autoscroll, scrollContainerRef]);
```

Replace with:
```tsx
  }, [activeIndex, autoscroll, userScrollPaused, scrollContainerRef]);
```

- [ ] **Step 4: Render the Resume pill**

Still in `tab.tsx`, at the end of the returned JSX (just before the closing `</div>` of the outer wrapper), add:

```tsx
      {autoscroll && userScrollPaused ? (
        <ResumeAutoscrollPill onClick={() => setUserScrollPaused(false)} />
      ) : null}
```

Exact anchor — find:
```tsx
      <div className="space-y-1">
        {filtered.map((s) => {
          ...
        })}
      </div>
    </div>
  );
}
```

Insert the pill between `</div>` (closing the space-y-1 list) and `</div>` (closing the outer wrapper):

```tsx
      <div className="space-y-1">
        {filtered.map((s) => {
          ...
        })}
      </div>
      {autoscroll && userScrollPaused ? (
        <ResumeAutoscrollPill onClick={() => setUserScrollPaused(false)} />
      ) : null}
    </div>
  );
}
```

- [ ] **Step 5: Manual verify**

Reload the page. Expected flows:
- Toggle autoscroll **on**; play audio; transcript scrolls.
- Scroll manually with the mouse wheel. The scroll goes where you put it, and the "Resume autoscroll" pill appears bottom-right (above the player bar).
- Play for another ~10 seconds. The active segment continues to update (highlight moves) but the page **does not** scroll.
- Click the pill. The pill disappears, and the next activeIndex change scrolls back to the active segment.
- Toggle autoscroll **off**. Pill disappears (no-op). No scrolling.
- Toggle **on** again. Scrolling resumes at next active-segment change.
- Scroll manually while autoscroll is **off** — pill does NOT appear.

- [ ] **Step 6: Commit**

```bash
git add web/components/detail/transcript/autoscroll-toggle.tsx web/components/detail/transcript/tab.tsx
git commit -m "feat(transcript): pause autoscroll on user scroll, add resume pill"
```

---

## Task 10: Extract `SearchBar` component (keeping filter behavior)

**Files:**
- Create: `web/components/detail/transcript/search-bar.tsx`
- Modify: `web/components/detail/transcript/tab.tsx`

This pure extraction makes the next two tasks (replace filter, add nav) tractable. Behavior unchanged.

- [ ] **Step 1: Create `search-bar.tsx`**

Create `web/components/detail/transcript/search-bar.tsx`:

```tsx
"use client";

import { ChevronDown, ChevronUp, Search } from "lucide-react";

export function SearchBar({
  query,
  onQueryChange,
  matchCount,
  activeMatchIndex,
  onPrev,
  onNext,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  matchCount: number;
  activeMatchIndex: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const hasQuery = query.length > 0;
  const hasMatches = matchCount > 0;
  return (
    <div
      className="flex items-center gap-1.5 h-8 px-2 rounded-lg w-[300px]"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <Search size={13} style={{ color: "var(--muted)" }} />
      <input
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder="Search transcript…"
        className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px]"
        style={{ color: "var(--fg)" }}
      />
      {hasQuery ? (
        <>
          <span
            className="font-mono text-[11px] tabular-nums px-1"
            style={{ color: hasMatches ? "var(--muted)" : "var(--danger)" }}
          >
            {hasMatches ? `${activeMatchIndex + 1} of ${matchCount}` : "0 of 0"}
          </span>
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasMatches}
            className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)] disabled:opacity-40"
            style={{ color: "var(--muted)" }}
            aria-label="Previous match"
          >
            <ChevronUp size={13} />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasMatches}
            className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)] disabled:opacity-40"
            style={{ color: "var(--muted)" }}
            aria-label="Next match"
          >
            <ChevronDown size={13} />
          </button>
        </>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 2: Use `SearchBar` in `TranscriptTab` — still with filtering**

Edit `web/components/detail/transcript/tab.tsx`. Replace the `Search` import:

Find:
```tsx
import { Search } from "lucide-react";
```

Replace with:
```tsx
import { SearchBar } from "./search-bar";
```

Remove `Search` usage below if any other references exist (there shouldn't be — it was only in the search input).

Replace the inline search input block:

```tsx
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
```

With:
```tsx
        <SearchBar
          query={query}
          onQueryChange={setQuery}
          matchCount={0}
          activeMatchIndex={-1}
          onPrev={() => {}}
          onNext={() => {}}
        />
```

This keeps the filter-based behavior untouched (the `filtered` memo still drives rendering) but routes the search input through the new component. `matchCount={0}` means the counter/chevrons don't render yet when you type.

- [ ] **Step 3: Manual verify**

Reload the transcript page. Expected:
- Search input renders with the new layout (slightly wider — 300px vs 220px).
- Typing still filters the segments list (old behavior preserved).
- No chevrons, no counter — just the input.
- No console errors.

- [ ] **Step 4: Commit**

```bash
git add web/components/detail/transcript/search-bar.tsx web/components/detail/transcript/tab.tsx
git commit -m "refactor(transcript): extract SearchBar component"
```

---

## Task 11: Replace filter with highlight-only search

**Files:**
- Modify: `web/components/detail/transcript/tab.tsx`
- Modify: `web/components/detail/transcript/segment.tsx`

- [ ] **Step 1: Compute a flat match list and per-segment match arrays**

Edit `web/components/detail/transcript/tab.tsx`. Replace the existing `filtered` memo:

```tsx
  const filtered = useMemo(() => {
    if (!query) return segments;
    const q = query.toLowerCase();
    return segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [segments, query]);
```

With two memos:

```tsx
  // Highlight-only search: every match is { segmentIndex, start, length }.
  const allMatches = useMemo(() => {
    const out: Array<{ segmentIndex: number; start: number; length: number }> = [];
    const q = query.toLowerCase();
    if (!q) return out;
    segments.forEach((s, i) => {
      const hay = s.text.toLowerCase();
      let from = 0;
      while (from <= hay.length - q.length) {
        const at = hay.indexOf(q, from);
        if (at < 0) break;
        out.push({ segmentIndex: i, start: at, length: q.length });
        from = at + q.length;
      }
    });
    return out;
  }, [segments, query]);

  const matchesBySegment = useMemo(() => {
    const m = new Map<number, Array<{ start: number; length: number }>>();
    for (const hit of allMatches) {
      const arr = m.get(hit.segmentIndex) ?? [];
      arr.push({ start: hit.start, length: hit.length });
      m.set(hit.segmentIndex, arr);
    }
    return m;
  }, [allMatches]);
```

- [ ] **Step 2: Render every segment (not just matching ones) and pass matches down**

Still in `tab.tsx`, find the segments render from Task 8:

```tsx
      <div className="space-y-1">
        {filtered.map((s) => {
          const originalIndex = segments.indexOf(s);
          const t = translatedByIndex.get(originalIndex);
          return (
            <div
              key={`${originalIndex}-${s.start}`}
              ref={(el) => { segmentRefs.current[originalIndex] = el; }}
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
              />
            </div>
          );
        })}
      </div>
```

Replace with:
```tsx
      <div className="space-y-1">
        {segments.map((s, originalIndex) => {
          const t = translatedByIndex.get(originalIndex);
          const segMatches = matchesBySegment.get(originalIndex) ?? [];
          return (
            <div
              key={`${originalIndex}-${s.start}`}
              ref={(el) => { segmentRefs.current[originalIndex] = el; }}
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
                matches={segMatches.map((m) => ({ ...m, isActiveMatch: false }))}
              />
            </div>
          );
        })}
      </div>
```

`isActiveMatch: false` placeholder — Task 12 sets it properly.

Update the `SearchBar` `matchCount` prop (still no nav):

Find:
```tsx
        <SearchBar
          query={query}
          onQueryChange={setQuery}
          matchCount={0}
          activeMatchIndex={-1}
          onPrev={() => {}}
          onNext={() => {}}
        />
```

Replace with:
```tsx
        <SearchBar
          query={query}
          onQueryChange={setQuery}
          matchCount={allMatches.length}
          activeMatchIndex={allMatches.length > 0 ? 0 : -1}
          onPrev={() => {}}
          onNext={() => {}}
        />
```

- [ ] **Step 3: Accept `matches` in `TranscriptSegment` and render `<mark>` spans**

Edit `web/components/detail/transcript/segment.tsx`. Extend the props:

Find:
```tsx
  isActive,
}: {
  ...
  isActive: boolean;
}) {
```

Replace with:
```tsx
  isActive,
  matches,
}: {
  ...
  isActive: boolean;
  matches: Array<{ start: number; length: number; isActiveMatch: boolean }>;
}) {
```

First, add the `ReactNode` type import at the top of `segment.tsx`. Find:
```tsx
import { Copy, Play } from "lucide-react";
import { formatDuration } from "@/lib/format";
```

Replace with:
```tsx
import type { ReactNode } from "react";
import { Copy, Play } from "lucide-react";
import { formatDuration } from "@/lib/format";
```

Then add a helper above `export function TranscriptSegment` that slices the text into marked and plain chunks:

```tsx
function renderWithMatches(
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

Returning a fragment keeps the return type as `ReactNode`, which React accepts as a paragraph child.

Then, in `TranscriptSegment`, replace the existing original-view paragraph:

Find:
```tsx
        {view === "original" ? (
          <p className="text-[14px] leading-[1.65]" style={{ color: "var(--fg)" }}>
            {original}
          </p>
        ) : null}
```

Replace with:
```tsx
        {view === "original" ? (
          <p className="text-[14px] leading-[1.65]" style={{ color: "var(--fg)" }}>
            {renderWithMatches(original, matches)}
          </p>
        ) : null}
```

Translated and sidebyside views stay untouched — per the spec, first-pass highlighting is original-only.

- [ ] **Step 4: Manual verify**

Reload the transcript page. Expected:
- Type a word that appears multiple times (e.g. `"the"`). All segments remain visible — nothing filters.
- All occurrences in original view have a green-tinted highlight.
- Counter in the search bar shows `1 of N` (where N is the number of matches).
- Prev/next chevrons render but are no-ops for now.
- Deleting the query: highlights disappear, counter and chevrons disappear.
- Searching for something with no matches: counter shows `0 of 0` in red-ish color (`--danger`). Chevrons disabled.
- Switching to translated view hides the highlight (expected, per spec).

- [ ] **Step 5: Commit**

```bash
git add web/components/detail/transcript/tab.tsx web/components/detail/transcript/segment.tsx
git commit -m "feat(transcript): highlight search matches inline, drop filtering"
```

---

## Task 12: Search prev/next navigation + active-match styling

**Files:**
- Modify: `web/components/detail/transcript/tab.tsx`

- [ ] **Step 1: Add `activeMatchIndex` state with reset-on-query-change**

Edit `web/components/detail/transcript/tab.tsx`. Below the `allMatches` / `matchesBySegment` memos, add:

```tsx
  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(-1);

  // Reset active match when the query changes. 0 if matches exist, -1 otherwise.
  useEffect(() => {
    setActiveMatchIndex(allMatches.length > 0 ? 0 : -1);
  }, [query, allMatches.length]);
```

- [ ] **Step 2: Build prev/next handlers that scroll the match into view**

Still in `tab.tsx`, add below the state from Step 1:

```tsx
  const scrollMatchIntoView = (idx: number) => {
    const hit = allMatches[idx];
    if (!hit) return;
    const el = segmentRefs.current[hit.segmentIndex];
    const container = scrollContainerRef.current;
    if (!el || !container) return;
    const target = el.offsetTop - container.clientHeight / 3;
    suppressScrollUntilRef.current = Date.now() + 200;
    container.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  };

  const nextMatch = () => {
    if (allMatches.length === 0) return;
    const nextIdx = (activeMatchIndex + 1) % allMatches.length;
    setActiveMatchIndex(nextIdx);
    scrollMatchIntoView(nextIdx);
  };

  const prevMatch = () => {
    if (allMatches.length === 0) return;
    const prevIdx = (activeMatchIndex - 1 + allMatches.length) % allMatches.length;
    setActiveMatchIndex(prevIdx);
    scrollMatchIntoView(prevIdx);
  };
```

- [ ] **Step 3: Wire the handlers to `SearchBar`**

Find:
```tsx
        <SearchBar
          query={query}
          onQueryChange={setQuery}
          matchCount={allMatches.length}
          activeMatchIndex={allMatches.length > 0 ? 0 : -1}
          onPrev={() => {}}
          onNext={() => {}}
        />
```

Replace with:
```tsx
        <SearchBar
          query={query}
          onQueryChange={setQuery}
          matchCount={allMatches.length}
          activeMatchIndex={activeMatchIndex}
          onPrev={prevMatch}
          onNext={nextMatch}
        />
```

- [ ] **Step 4: Mark the active match in `matchesBySegment` rendering**

Still in `tab.tsx`, update the segments render — replace the `matches={segMatches.map(...)}` line:

Find:
```tsx
                matches={segMatches.map((m) => ({ ...m, isActiveMatch: false }))}
```

Replace with:
```tsx
                matches={segMatches.map((m) => {
                  const isActive =
                    activeMatchIndex >= 0 &&
                    allMatches[activeMatchIndex]?.segmentIndex === originalIndex &&
                    allMatches[activeMatchIndex]?.start === m.start;
                  return { ...m, isActiveMatch: isActive };
                })}
```

- [ ] **Step 5: Manual verify**

Reload and test:
- Type a search query with multiple matches. Counter shows `1 of N`. One match visually has a darker outline (the active match).
- Click down chevron: counter advances to `2 of N`; the transcript scrolls so the second match is around 1/3 from the top; the outline moves to that match.
- Repeat clicking down past `N of N` — wraps to `1 of N`.
- Click up chevron from `1 of N` — wraps to `N of N`.
- Delete the query, re-type: active match resets to match 1 (no scroll on typing — only on chevron click).
- Zero matches: chevrons disabled, no outline anywhere, counter shows `0 of 0` in danger color.

- [ ] **Step 6: Commit**

```bash
git add web/components/detail/transcript/tab.tsx
git commit -m "feat(transcript): search prev/next navigation with active-match outline"
```

---

## Task 13: Search nav pauses autoscroll

**Files:**
- Modify: `web/components/detail/transcript/tab.tsx`

When the user clicks prev/next, the scroll should stick to that match — a subsequent playback-driven autoscroll would yank them away. This is equivalent to a manual scroll for the purpose of the Resume pill.

- [ ] **Step 1: Trip `userScrollPaused` in `nextMatch` / `prevMatch`**

Edit `web/components/detail/transcript/tab.tsx`. Update the two nav functions:

Find:
```tsx
  const nextMatch = () => {
    if (allMatches.length === 0) return;
    const nextIdx = (activeMatchIndex + 1) % allMatches.length;
    setActiveMatchIndex(nextIdx);
    scrollMatchIntoView(nextIdx);
  };

  const prevMatch = () => {
    if (allMatches.length === 0) return;
    const prevIdx = (activeMatchIndex - 1 + allMatches.length) % allMatches.length;
    setActiveMatchIndex(prevIdx);
    scrollMatchIntoView(prevIdx);
  };
```

Replace with:
```tsx
  const nextMatch = () => {
    if (allMatches.length === 0) return;
    const nextIdx = (activeMatchIndex + 1) % allMatches.length;
    setActiveMatchIndex(nextIdx);
    scrollMatchIntoView(nextIdx);
    if (autoscroll) setUserScrollPaused(true);
  };

  const prevMatch = () => {
    if (allMatches.length === 0) return;
    const prevIdx = (activeMatchIndex - 1 + allMatches.length) % allMatches.length;
    setActiveMatchIndex(prevIdx);
    scrollMatchIntoView(prevIdx);
    if (autoscroll) setUserScrollPaused(true);
  };
```

- [ ] **Step 2: Manual verify the full integration**

Reload. Integration matrix:
- **Autoscroll OFF, search nav**: chevrons scroll to each match. No Resume pill appears. Playing audio doesn't scroll (autoscroll is off). ✓
- **Autoscroll ON, no search nav yet, just playing**: transcript scrolls to follow. ✓
- **Autoscroll ON, then user clicks search next**: scrolls to the match. Resume pill appears. Playback continues but transcript stays put (highlight still follows, just no scroll). ✓
- **Autoscroll ON, paused after search nav, click Resume pill**: next activeIndex tick re-centers on the active segment. Pill disappears. ✓
- **Toggle autoscroll off while paused**: pill disappears. Toggle back on: behaves fresh (no stale paused state). ✓

- [ ] **Step 3: Commit**

```bash
git add web/components/detail/transcript/tab.tsx
git commit -m "feat(transcript): search nav pauses autoscroll so match stays in view"
```

---

## Final verification pass

- [ ] **Full backend test suite still green**

Run: `api/.venv/Scripts/python.exe -m pytest api/tests -v`

Expected: All tests PASS.

- [ ] **No TypeScript errors**

Run: `npm --prefix web exec tsc -- --noEmit`

Expected: Exit code 0.

- [ ] **Lint clean**

Run: `npm --prefix web run lint`

Expected: No new lint errors introduced by this plan's files.

- [ ] **Regression check on transcript features you didn't touch**

In the browser:
- Translated view: still loads, still shows banner.
- Sidebyside view: still shows two columns.
- Click a segment's play button: seeks audio. ✓
- Click anywhere on a segment row: seeks audio (the `handleRowClick` logic). ✓
- Copy button per segment: still works.
- Tab switching (Summary / Transcript / Chapters / Highlights): no broken state.
- Chapter-tab highlight: still based on its own `currentTime >= start && < end` rule (we didn't touch it).

Done — the spec is fully implemented.
