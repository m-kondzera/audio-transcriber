# Phase 1 — Local File Storage (removes R2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Cloudflare R2 with local filesystem storage in both `api/` and `web/`, fixing S-4 (unbounded uploads), C-6 (audioPath stamped on failed upload), and C-9 (non-atomic transcript creation) along the way.

**Architecture:** `api/storage.py` keeps its exact 4-function signature but becomes filesystem ops rooted at `STORAGE_DIR`. On the web side a new `lib/storage-fs.ts` replaces `lib/r2.ts`: the upload route streams the raw request body to disk with a byte cap, and the playback route streams the WAV back with HTTP Range support instead of a 302 to a presigned URL. Web and API share the same `STORAGE_DIR` volume (both default to `<os-tmpdir>/audiotx` in dev, so they agree on one machine with zero config). The presign flow, `/audio/restore` (api + web + UI), and the HEAD-preflight in the waveform player are deleted.

**Tech Stack:** Python 3.14 / FastAPI / pytest (existing suite in `api/tests/`), Next.js 16 App Router route handlers (Web `Request`/`Response`, `ReadableStream` — confirmed in `web/node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/route.md`), Node built-in test runner via `tsx --test` (no new dependencies).

**One deliberate deviation from the spec:** the spec says the upload route "accepts multipart". This plan uses a **raw-body POST** instead (`file` as the request body, filename in an `X-Filename` header). Rationale: `request.formData()` buffers whole file parts in memory (bad for hour-long recordings), while a raw body is a `ReadableStream` we can stream to disk enforcing the size cap *during* the write — and the browser client already PUTs the raw file today (to the presigned URL), so the client delta is smaller.

## Global Constraints

- **Key layout unchanged:** `source/<id>.<ext>`, `audio/<id>.wav` (spec §Phase 1) — legacy DB rows keep working after Phase 4's `rclone` data migration.
- **`api/storage.py` function signatures unchanged:** `download_to(key, dst)`, `upload_file(src, key, content_type=…)`, `audio_key(id)`, `source_ext_from_key(key)` — callers must not change.
- **Path handling `pathlib`-clean** (spec A-6): dev is Windows, deploy target is Linux/Docker. No hand-rolled string joins for filesystem paths.
- **Traversal safety:** storage keys can originate from client-supplied values persisted in the DB (`sourcePath`). Every key→path resolution MUST verify containment under the storage root, on both sides.
- **No new runtime dependencies.** Web tests use `tsx --test` (tsx is already a devDependency). `boto3` and `@aws-sdk/*` are *removed*.
- **Surgical changes only:** don't touch adjacent code, comments, or formatting beyond what each task lists.
- **Commit after every task** (message prefixes given per task).
- Web code note: this repo's Next.js may differ from training data — `web/AGENTS.md` requires consulting `node_modules/next/dist/docs/` when unsure about route-handler behavior.

---

### Task 1: `api/storage.py` → filesystem ops (TDD)

**Files:**
- Create: `api/tests/test_storage_fs.py`
- Modify: `api/storage.py` (full rewrite)
- Modify: `api/settings.py:24-25` (comment only)
- Modify: `api/requirements.txt` (remove `boto3>=1.34`)

**Interfaces:**
- Consumes: `settings.STORAGE_DIR` (a `Path`, already exists and is mkdir'd at import).
- Produces: `storage.download_to(key: str, dst: Path) -> Path` (copy out of the store), `storage.upload_file(src: Path, key: str, content_type: str = "application/octet-stream") -> None` (atomic copy+replace into the store; `content_type` accepted and ignored for signature compat), `storage.audio_key(transcript_id: str) -> str`, `storage.source_ext_from_key(key: str) -> str`. `storage.client` / `storage.bucket` are **deleted** (grep-verified: no callers outside `storage.py`). All key resolution raises `ValueError` on keys escaping `STORAGE_DIR`.

- [ ] **Step 1: Write the failing tests**

```python
# api/tests/test_storage_fs.py
"""Filesystem storage tests (Phase 1 — local storage replaces R2)."""
from __future__ import annotations

from pathlib import Path

import pytest

from api import settings, storage


@pytest.fixture
def store(tmp_path, monkeypatch) -> Path:
    root = tmp_path / "store"
    root.mkdir()
    monkeypatch.setattr(settings, "STORAGE_DIR", root)
    return root


def test_upload_then_download_roundtrip(store, tmp_path):
    src = tmp_path / "in.wav"
    src.write_bytes(b"RIFF....WAVE")
    storage.upload_file(src, "audio/t1.wav", content_type="audio/wav")

    assert (store / "audio" / "t1.wav").read_bytes() == b"RIFF....WAVE"
    # Atomic replace must not leave temp files behind.
    assert list((store / "audio").glob("*.tmp")) == []

    dst = tmp_path / "out" / "copy.wav"
    got = storage.download_to("audio/t1.wav", dst)
    assert got == dst
    assert dst.read_bytes() == b"RIFF....WAVE"
    # download is a copy — the stored object must survive.
    assert (store / "audio" / "t1.wav").exists()


def test_upload_overwrites_existing(store, tmp_path):
    a = tmp_path / "a.wav"
    a.write_bytes(b"old")
    b = tmp_path / "b.wav"
    b.write_bytes(b"new")
    storage.upload_file(a, "audio/t2.wav")
    storage.upload_file(b, "audio/t2.wav")
    assert (store / "audio" / "t2.wav").read_bytes() == b"new"


def test_download_missing_key_raises(store, tmp_path):
    with pytest.raises(FileNotFoundError):
        storage.download_to("audio/nope.wav", tmp_path / "x.wav")


@pytest.mark.parametrize(
    "key", ["../evil.wav", "audio/../../evil.wav", "/etc/passwd", ""]
)
def test_traversal_key_rejected(store, tmp_path, key):
    src = tmp_path / "in.wav"
    src.write_bytes(b"x")
    with pytest.raises(ValueError):
        storage.upload_file(src, key)
    with pytest.raises(ValueError):
        storage.download_to(key, tmp_path / "out.wav")


def test_key_helpers():
    assert storage.audio_key("abc") == "audio/abc.wav"
    assert storage.source_ext_from_key("source/abc.mp3") == ".mp3"
    assert storage.source_ext_from_key("source/abc") == ".bin"
```

- [ ] **Step 2: Run tests to verify they fail**

Run (from repo root): `python -m pytest api/tests/test_storage_fs.py -v`
Expected: FAIL — `test_traversal_key_rejected` and roundtrip tests fail (current impl calls boto3 / raises `RuntimeError: R2 is not configured`, not `ValueError`/local files).

- [ ] **Step 3: Rewrite `api/storage.py`**

Replace the whole file with:

```python
"""Local filesystem storage for the transcription pipeline.

Objects live under ``settings.STORAGE_DIR``:
  - ``source/<id>.<ext>``  original upload (any format ffmpeg can decode)
  - ``audio/<id>.wav``     normalized mono 16 kHz WAV, used for playback

The web app shares the same STORAGE_DIR volume and serves ``audio/`` files
directly; both sides must agree on the key layout above.
"""
from __future__ import annotations

import os
import shutil
from pathlib import Path

from . import settings


def _resolve(key: str) -> Path:
    """Map a storage key to an absolute path, refusing keys that escape
    STORAGE_DIR (keys can originate from client-supplied DB values)."""
    root = settings.STORAGE_DIR.resolve()
    path = (root / key).resolve()
    if path == root or not path.is_relative_to(root):
        raise ValueError(f"storage key escapes STORAGE_DIR: {key!r}")
    return path


def download_to(key: str, dst: Path) -> Path:
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(_resolve(key), dst)
    return dst


def upload_file(src: Path, key: str, content_type: str = "application/octet-stream") -> None:
    # ``content_type`` is unused on a filesystem; kept for signature compat.
    dst = _resolve(key)
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_suffix(dst.suffix + ".tmp")
    shutil.copyfile(src, tmp)
    os.replace(tmp, dst)


def audio_key(transcript_id: str) -> str:
    return f"audio/{transcript_id}.wav"


def source_ext_from_key(key: str) -> str:
    # ``source/<id>.<ext>`` — pull the trailing extension, falling back to .bin.
    stem = Path(key).name
    suffix = Path(stem).suffix
    return suffix or ".bin"


__all__ = [
    "download_to",
    "upload_file",
    "audio_key",
    "source_ext_from_key",
]
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest api/tests/test_storage_fs.py -v`
Expected: all PASS.

- [ ] **Step 5: Update the `STORAGE_DIR` comment in `api/settings.py`**

Replace lines 24-25:

```python
# STORAGE_DIR is now an ephemeral scratch directory for per-request tmp files.
# Canonical audio storage lives in R2; see api/storage.py.
```

with:

```python
# STORAGE_DIR is the canonical storage root, shared as a volume with the web
# app (source/<id>.<ext> uploads, audio/<id>.wav playback WAVs). The tmpdir
# default keeps bare local dev working; point it at a persistent volume
# (e.g. /data/scribe) in deployment. See api/storage.py.
```

- [ ] **Step 6: Remove `boto3` from `api/requirements.txt`**

Delete the two lines:

```
boto3>=1.34

```

(the `boto3>=1.34` line and its trailing blank line).

- [ ] **Step 7: Run the full api suite**

Run: `python -m pytest api/tests -v`
Expected: all PASS (DB-backed tests skip if `DATABASE_URL` unset; that's fine).

- [ ] **Step 8: Commit**

```bash
git add api/storage.py api/settings.py api/requirements.txt api/tests/test_storage_fs.py
git commit -m "feat(storage): replace R2 with local filesystem storage in api"
```

---

### Task 2: C-6 — only stamp `audioPath` when the WAV actually persisted

**Files:**
- Modify: `api/pipeline.py:120-147` (result event gains `audio_ok`)
- Modify: `api/main.py:127` (conditional stamp)
- Modify: `api/tests/test_main_background.py` (extend existing test + add one)

**Interfaces:**
- Consumes: `pipeline._upload_with_retries(wav_path, transcript_id) -> Exception | None` (unchanged — retries still help against transient Windows file locks), `db.write_result(..., audio_path: str, ...)` (unchanged; `audioPath` is a non-null `String` in Prisma, so "missing" is represented as `""`, same as the create default).
- Produces: the pipeline `result` event now carries `"audio_ok": bool`. `main._job_handler` stamps `audio_path=storage.audio_key(id)` only when `audio_ok` is truthy, else `""`. Any producer omitting `audio_ok` (defensive default) results in `""`.

- [ ] **Step 1: Write the failing test**

In `api/tests/test_main_background.py`:

(a) In the existing `fake_run_job`, add `"audio_ok": True,` to the result event dict (after `"asr_model": "whisper-large-v3",`), and in the assertions block after `assert row["progress"] == 100` add:

```python
        assert row["audioPath"] == f"audio/{tx_id}.wav"
```

(b) Append a new test:

```python
@requires_db
@pytest.mark.asyncio
async def test_failed_wav_upload_leaves_audio_path_empty(monkeypatch, db_url, tx_id):
    """C-6: a result whose WAV never persisted must not stamp audioPath."""
    from api import pipeline as pipeline_mod

    async def fake_run_job(job):
        yield {
            "type": "result",
            "language": "en",
            "duration_sec": 1.0,
            "segments": [{"start": 0, "end": 1, "text": "hi"}],
            "text": "hi",
            "diarization_available": None,
            "asr_model": "whisper-large-v3",
            "audio_ok": False,
        }

    monkeypatch.setattr(pipeline_mod, "run_job", fake_run_job)

    from api.main import app

    upsert_user(db_url, id="local-dev", preferences={})
    insert_transcript(db_url, id=tx_id, status="pending")

    try:
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                r = await client.post("/transcribe/enqueue", json={"id": tx_id})
                assert r.status_code == 202

                async with client.stream("GET", f"/transcribe/watch/{tx_id}") as stream:
                    n = 0
                    async for line in stream.aiter_lines():
                        if not line.startswith("data:"):
                            continue
                        obj = json.loads(line[5:].strip())
                        n += 1
                        if obj.get("type") == "done" or n > 50:
                            break

        row = fetch_transcript(db_url, tx_id)
        assert row["status"] == "done"
        assert row["audioPath"] == ""
    finally:
        delete_transcript(db_url, tx_id)
```

- [ ] **Step 2: Run to verify failure**

Run: `python -m pytest api/tests/test_main_background.py -v`
Expected: both tests FAIL on the `audioPath` asserts (handler stamps `audio/<id>.wav` unconditionally today). (If `DATABASE_URL` is unset they SKIP — set it from `web/.env` before running this task.)

- [ ] **Step 3: Implement**

(a) `api/pipeline.py` — in `run_job` step 5/6, the comment block and event gain the flag. Replace:

```python
        # 5) Upload normalized WAV to R2 so the web app can stream it back for
        #    playback. Retry transient errors; if it still fails, emit a
        #    warning so the frontend can surface the lost-playback state
        #    without the user having to click play first.
        upload_err = await asyncio.to_thread(_upload_with_retries, wav_path, transcript_id)
```

with:

```python
        # 5) Persist the normalized WAV to storage so the web app can stream
        #    it back for playback. Retry transient errors; if it still fails,
        #    emit a warning so the frontend can surface the lost-playback
        #    state, and flag the result so audioPath is NOT stamped (C-6).
        upload_err = await asyncio.to_thread(_upload_with_retries, wav_path, transcript_id)
```

and in the result event dict, after `"asr_model": used_backend.model_id,` add:

```python
            "audio_ok": upload_err is None,
```

Also update `_upload_with_retries`'s docstring first paragraph from "Upload the normalized WAV to R2 with bounded retries." to "Persist the normalized WAV to storage with bounded retries." and the R2-specific rationale sentence to "Writes can fail transiently (e.g. a scanner holding a lock on Windows); a handful of retries with backoff converts routine flakiness into a success; only persistent failures fall through."

(b) `api/main.py:127` — replace:

```python
                    audio_path=storage.audio_key(id),
```

with:

```python
                    # C-6: only stamp audioPath when the WAV actually persisted.
                    audio_path=storage.audio_key(id) if ev.get("audio_ok") else "",
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest api/tests/test_main_background.py api/tests/test_storage_fs.py -v`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add api/pipeline.py api/main.py api/tests/test_main_background.py
git commit -m "fix(pipeline): stamp audioPath only after successful WAV persist (C-6)"
```

---

### Task 3: Delete the api `/audio/restore` endpoint

**Files:**
- Modify: `api/main.py` (delete endpoint + prune imports)

**Interfaces:**
- Consumes: nothing new.
- Produces: `/audio/restore` returns 404 (route gone). The web caller is deleted in Task 8. `audio`, `youtube`, and `_upload_with_retries` imports leave `main.py` (they were only used by the endpoint — grep-verified).

- [ ] **Step 1: Delete the endpoint**

In `api/main.py`, delete the `AudioRestoreBody` class and the whole `audio_restore` function (lines 294-323: from `class AudioRestoreBody(BaseModel):` through the `tmp.cleanup()` line before `class InsightBody`).

- [ ] **Step 2: Prune imports**

All of these were used only by `audio_restore` (grep-verified against the current file):

- Line 33: change `from . import audio, asr, settings, storage, youtube` → `from . import asr, settings, storage`
- Delete line 44: `from .pipeline import _upload_with_retries`
- Delete line 21: `import tempfile`
- Delete line 23: `import traceback`
- Delete line 25: `from pathlib import Path`

Keep `time` (used by `_job_handler`'s persistence throttle), `os`, `secrets`, `json`, `logging`, `asyncio`.

- [ ] **Step 3: Verify the app still imports and the suite passes**

Run: `python -c "from api.main import app" && python -m pytest api/tests -v`
Expected: import OK, all PASS/SKIP.

- [ ] **Step 4: Commit**

```bash
git add api/main.py
git commit -m "refactor(api): drop /audio/restore — local storage makes it obsolete"
```

---

### Task 4: `web/lib/storage-fs.ts` + unit tests (TDD)

**Files:**
- Create: `web/lib/storage-fs.ts`
- Create: `web/tests/storage-fs.test.ts`
- Modify: `web/package.json` (add `"test"` script)

**Interfaces:**
- Consumes: env `STORAGE_DIR` (optional; default `path.join(os.tmpdir(), "audiotx")` — must match the Python default `tempfile.gettempdir()/audiotx` so dev shares storage with the api on one machine).
- Produces (used by Tasks 5-8):
  - `sourceKey(id: string, ext: string): string`, `audioKey(id: string): string` — same behavior as today's `lib/r2.ts` versions.
  - `resolveKey(key: string): string` — throws on traversal/empty keys.
  - `statObject(key: string): Promise<number | null>` — file size, or `null` for missing/invalid.
  - `deleteObject(key: string | null | undefined): Promise<void>` — best-effort, never throws.
  - `openObjectStream(key: string, start: number, end: number): ReadableStream` — web stream over a byte range (inclusive `end`).
  - `writeStreamToKey(key: string, body: ReadableStream<Uint8Array>, maxBytes: number): Promise<number>` — streams to `<key>.tmp` then renames; throws `UploadTooLargeError` past the cap.
  - `parseRange(header: string | null, size: number): RangeResult` where `RangeResult = { kind: "full" } | { kind: "partial"; start: number; end: number } | { kind: "unsatisfiable" }`.
  - `class UploadTooLargeError extends Error`.

- [ ] **Step 1: Write the failing tests**

```ts
// web/tests/storage-fs.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// storage-fs reads STORAGE_DIR lazily (per call), so setting it here is safe
// even though ESM hoists the import below above this line.
process.env.STORAGE_DIR = mkdtempSync(path.join(os.tmpdir(), "audiotx-test-"));

import {
  UploadTooLargeError,
  audioKey,
  deleteObject,
  parseRange,
  resolveKey,
  sourceKey,
  statObject,
  writeStreamToKey,
} from "../lib/storage-fs";

function streamOf(...chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(c);
      controller.close();
    },
  });
}

test("key helpers match the shared layout", () => {
  assert.equal(sourceKey("abc", ".mp3"), "source/abc.mp3");
  assert.equal(sourceKey("abc", "mp3"), "source/abc.mp3");
  assert.equal(audioKey("abc"), "audio/abc.wav");
});

test("resolveKey rejects traversal and empty keys", () => {
  assert.throws(() => resolveKey("../evil.wav"));
  assert.throws(() => resolveKey("source/../../evil.wav"));
  assert.throws(() => resolveKey(""));
  assert.ok(resolveKey("audio/a.wav").length > 0);
});

test("writeStreamToKey roundtrip, atomic, statObject", async () => {
  const bytes = new TextEncoder().encode("hello wav bytes");
  const n = await writeStreamToKey("source/t1.bin", streamOf(bytes), 1024);
  assert.equal(n, bytes.byteLength);
  assert.equal(await statObject("source/t1.bin"), bytes.byteLength);
  assert.deepEqual(new Uint8Array(await readFile(resolveKey("source/t1.bin"))), bytes);
  const leftovers = (await readdir(path.dirname(resolveKey("source/t1.bin")))).filter(
    (f) => f.endsWith(".tmp"),
  );
  assert.deepEqual(leftovers, []);
});

test("writeStreamToKey enforces the byte cap (S-4)", async () => {
  const big = new Uint8Array(10);
  await assert.rejects(
    () => writeStreamToKey("source/t2.bin", streamOf(big), 5),
    UploadTooLargeError,
  );
  assert.equal(await statObject("source/t2.bin"), null);
});

test("deleteObject is best-effort and traversal-safe", async () => {
  await writeStreamToKey("audio/t3.wav", streamOf(new Uint8Array(3)), 10);
  await deleteObject("audio/t3.wav");
  assert.equal(await statObject("audio/t3.wav"), null);
  await deleteObject("audio/never-existed.wav"); // no throw
  await deleteObject("../evil.wav"); // no throw
  await deleteObject(null); // no throw
});

test("parseRange", () => {
  assert.deepEqual(parseRange(null, 1000), { kind: "full" });
  assert.deepEqual(parseRange("bytes=0-99", 1000), { kind: "partial", start: 0, end: 99 });
  assert.deepEqual(parseRange("bytes=500-", 1000), { kind: "partial", start: 500, end: 999 });
  assert.deepEqual(parseRange("bytes=-200", 1000), { kind: "partial", start: 800, end: 999 });
  // end clamps to size-1
  assert.deepEqual(parseRange("bytes=0-9999", 1000), { kind: "partial", start: 0, end: 999 });
  // suffix longer than the file → whole file
  assert.deepEqual(parseRange("bytes=-5000", 1000), { kind: "partial", start: 0, end: 999 });
  assert.deepEqual(parseRange("bytes=1000-", 1000), { kind: "unsatisfiable" });
  assert.deepEqual(parseRange("bytes=-0", 1000), { kind: "unsatisfiable" });
  // malformed / inverted → ignore the header per RFC 9110
  assert.deepEqual(parseRange("bytes=abc", 1000), { kind: "full" });
  assert.deepEqual(parseRange("bytes=5-2", 1000), { kind: "full" });
  assert.deepEqual(parseRange("items=0-5", 1000), { kind: "full" });
});
```

- [ ] **Step 2: Add the test script and run to verify failure**

In `web/package.json` scripts, after `"lint": "eslint",` add:

```json
    "test": "tsx --test tests/storage-fs.test.ts",
```

Run (in `web/`): `npm test`
Expected: FAIL — cannot find module `../lib/storage-fs`.

- [ ] **Step 3: Implement `web/lib/storage-fs.ts`**

```ts
// Local filesystem storage (Phase 1 — replaces lib/r2.ts).
//
// Objects live under STORAGE_DIR, shared as a volume with the FastAPI service:
//   source/<id>.<ext>  original upload
//   audio/<id>.wav     normalized playback WAV
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";

export class UploadTooLargeError extends Error {}

// Read lazily so tests (and late env injection) can set STORAGE_DIR after
// module load. Default matches api/settings.py: <tmpdir>/audiotx.
function storageRoot(): string {
  return path.resolve(process.env.STORAGE_DIR ?? path.join(os.tmpdir(), "audiotx"));
}

export function sourceKey(id: string, ext: string): string {
  const cleanExt = ext.startsWith(".") ? ext : `.${ext}`;
  return `source/${id}${cleanExt}`;
}

export function audioKey(id: string): string {
  return `audio/${id}.wav`;
}

// Keys can originate from client-supplied DB values — never let one escape
// the storage root.
export function resolveKey(key: string): string {
  const root = storageRoot();
  const abs = path.resolve(root, key);
  const rel = path.relative(root, abs);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`storage key escapes STORAGE_DIR: ${key}`);
  }
  return abs;
}

export async function statObject(key: string): Promise<number | null> {
  try {
    const s = await stat(resolveKey(key));
    return s.isFile() ? s.size : null;
  } catch {
    return null;
  }
}

export async function deleteObject(key: string | null | undefined): Promise<void> {
  if (!key) return;
  try {
    await rm(resolveKey(key), { force: true });
  } catch {
    // best-effort, same contract as the old R2 delete
  }
}

export function openObjectStream(key: string, start: number, end: number): ReadableStream {
  const node = createReadStream(resolveKey(key), { start, end });
  return Readable.toWeb(node) as ReadableStream;
}

/**
 * Stream a request body to `key` with a hard byte cap (S-4). Writes to a
 * sibling .tmp file and renames into place so readers never see partials.
 * Returns the byte count written.
 */
export async function writeStreamToKey(
  key: string,
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
): Promise<number> {
  const abs = resolveKey(key);
  await mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp`;
  const out = createWriteStream(tmp);
  const reader = body.getReader();
  let written = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      written += value.byteLength;
      if (written > maxBytes) {
        throw new UploadTooLargeError(`upload exceeds ${maxBytes} bytes`);
      }
      if (!out.write(value)) {
        await new Promise<void>((resolve) => out.once("drain", resolve));
      }
    }
    out.end();
    await finished(out);
    await rename(tmp, abs);
    return written;
  } catch (err) {
    out.destroy();
    reader.cancel().catch(() => {});
    await rm(tmp, { force: true });
    throw err;
  }
}

export type RangeResult =
  | { kind: "full" }
  | { kind: "partial"; start: number; end: number }
  | { kind: "unsatisfiable" };

/**
 * Parse a single-range `Range` header per RFC 9110. Malformed or inverted
 * ranges fall back to a full response (the header MUST be ignored);
 * syntactically valid but unsatisfiable ranges get a 416.
 */
export function parseRange(header: string | null, size: number): RangeResult {
  if (!header) return { kind: "full" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return { kind: "full" };
  if (m[1] === "") {
    // suffix form: last N bytes
    const n = Number(m[2]);
    if (n === 0) return { kind: "unsatisfiable" };
    return { kind: "partial", start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(m[1]);
  if (start >= size) return { kind: "unsatisfiable" };
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (end < start) return { kind: "full" };
  return { kind: "partial", start, end };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run (in `web/`): `npm test`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add web/lib/storage-fs.ts web/tests/storage-fs.test.ts web/package.json
git commit -m "feat(web): local filesystem storage module with range + size-cap helpers"
```

---

### Task 5: Streaming upload route (fixes S-4) + client

**Files:**
- Modify: `web/app/api/upload/route.ts` (full rewrite)
- Modify: `web/lib/storage.ts` (switch to storage-fs, sanitize extension)
- Modify: `web/lib/new-transcription.ts:31-62` (upload branch)

**Interfaces:**
- Consumes: `writeStreamToKey`, `UploadTooLargeError`, `sourceKey`, `audioKey`, `deleteObject` from `@/lib/storage-fs` (Task 4).
- Produces: `POST /api/upload` — raw file as request body, filename in `X-Filename` (URI-encoded); responds `{ sourceId, sourceKey, sourceName, extension }` (the old response minus `uploadUrl`/`contentType`); `413` over the cap, `400` for missing filename/body. Env `UPLOAD_MAX_BYTES` (default 1 GiB). `newSourceKey(filename)` keeps its `{ id, key, ext }` shape but coerces suspicious extensions to `.bin`.

- [ ] **Step 1: Rewrite `web/app/api/upload/route.ts`**

```ts
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { newSourceKey } from "@/lib/storage";
import { UploadTooLargeError, writeStreamToKey } from "@/lib/storage-fs";

export const runtime = "nodejs";

// Hard cap on upload size (S-4). Default 1 GiB; override via env.
const UPLOAD_MAX_BYTES = Number(process.env.UPLOAD_MAX_BYTES ?? 1_073_741_824);

export async function POST(req: Request): Promise<Response> {
  await getCurrentUser();

  const rawName = req.headers.get("x-filename");
  let filename = "";
  try {
    filename = rawName ? decodeURIComponent(rawName) : "";
  } catch {
    // malformed encoding → fall through to the 400 below
  }
  if (!filename) {
    return NextResponse.json({ error: "x-filename header is required" }, { status: 400 });
  }
  if (!req.body) {
    return NextResponse.json({ error: "file body is required" }, { status: 400 });
  }
  // Fast reject on the declared size; the streaming cap below is authoritative.
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > UPLOAD_MAX_BYTES) {
    return NextResponse.json({ error: "file too large" }, { status: 413 });
  }

  const { id, key, ext } = newSourceKey(filename);
  try {
    await writeStreamToKey(key, req.body, UPLOAD_MAX_BYTES);
  } catch (err) {
    if (err instanceof UploadTooLargeError) {
      return NextResponse.json({ error: "file too large" }, { status: 413 });
    }
    throw err;
  }

  return NextResponse.json({
    sourceId: id,
    sourceKey: key,
    sourceName: filename,
    extension: ext,
  });
}
```

- [ ] **Step 2: Rewrite `web/lib/storage.ts`**

```ts
import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { audioKey, deleteObject, sourceKey } from "./storage-fs";

// The extension lands in a filesystem path — anything odd becomes .bin
// (ffmpeg sniffs the real container anyway).
const SAFE_EXT = /^\.[a-z0-9]{1,10}$/i;

export function newSourceKey(filename: string): { id: string; key: string; ext: string } {
  const id = randomUUID();
  const raw = extname(filename).toLowerCase();
  const ext = SAFE_EXT.test(raw) ? raw : ".bin";
  return { id, key: sourceKey(id, ext), ext };
}

export async function deleteTranscriptObjects(opts: {
  sourcePath?: string | null;
  audioPath?: string | null;
}): Promise<void> {
  const keys = new Set<string>();
  if (opts.sourcePath) keys.add(opts.sourcePath);
  if (opts.audioPath) keys.add(opts.audioPath);
  // Also best-effort delete the canonical audio key in case audioPath wasn't set yet.
  await Promise.all([...keys].map(deleteObject));
}

export { audioKey, sourceKey };
```

- [ ] **Step 3: Update the client upload branch in `web/lib/new-transcription.ts`**

Replace the whole `if (req.mode === "upload") { ... }` block (lines 31-62) with:

```ts
  if (req.mode === "upload") {
    const { file } = req;
    const up = await fetch("/api/upload", {
      method: "POST",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-Filename": encodeURIComponent(file.name),
      },
      body: file,
    });
    if (up.status === 413) throw new Error("File is too large");
    if (!up.ok) throw new Error((await up.text()) || "Upload failed");
    const { sourceKey: key, sourceName: name } = (await up.json()) as {
      sourceKey: string;
      sourceName: string;
    };
    sourceKey = key;
    sourceName = name;
  }
```

- [ ] **Step 4: Typecheck / lint**

Run (in `web/`): `npx tsc --noEmit && npm run lint`
Expected: no new errors (pre-existing warnings are fine). Note `lib/r2.ts` still exists and compiles — it's deleted in Task 9.

- [ ] **Step 5: Commit**

```bash
git add web/app/api/upload/route.ts web/lib/storage.ts web/lib/new-transcription.ts
git commit -m "feat(web): stream uploads to local storage with size cap (S-4)"
```

---

### Task 6: Transcript creation — validate `sourceKey`, single write (C-9)

**Files:**
- Modify: `web/app/api/transcriptions/route.ts` (POST only)

**Interfaces:**
- Consumes: nothing new (drops the `audioKey` import from `@/lib/r2`).
- Produces: `POST /api/transcriptions` rejects upload bodies whose `sourceKey` doesn't match `source/<uuid>.<ext>` (400), and creates the row in ONE `prisma.transcript.create` with `audioPath: ""` — no follow-up update. The api stamps the real `audioPath` on success (Task 2).

- [ ] **Step 1: Edit `web/app/api/transcriptions/route.ts`**

(a) Remove line 4: `import { audioKey } from "@/lib/r2";`

(b) Above `export async function POST`, add:

```ts
// Uploads must reference a key our own upload route generated — this is a
// filesystem path downstream, so shape-validate it (defense in depth on top
// of resolveKey containment).
const SOURCE_KEY_RE =
  /^source\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,10}$/;
```

(c) Replace the upload validation:

```ts
  if (body.sourceType === "upload" && !body.sourceKey) {
    return NextResponse.json(
      { error: "sourceKey required for upload" },
      { status: 400 },
    );
  }
```

with:

```ts
  if (
    body.sourceType === "upload" &&
    (!body.sourceKey || !SOURCE_KEY_RE.test(body.sourceKey))
  ) {
    return NextResponse.json(
      { error: "valid sourceKey required for upload" },
      { status: 400 },
    );
  }
```

(d) In the `prisma.transcript.create` data, replace the `audioPath` comment + the follow-up update. Delete:

```ts
      // audioPath is assigned lazily once the pipeline produces the normalized
      // WAV. Pre-compute the canonical key so downstream playback can presign
      // it without extra round-trips.
      audioPath: "",
```

insert instead:

```ts
      // Stamped by the api only after the WAV actually lands in storage (C-6).
      audioPath: "",
```

and delete the whole block (C-9):

```ts
  // Now that we have the transcript id, stamp the canonical audio key.
  await prisma.transcript.update({
    where: { id: t.id },
    data: { audioPath: audioKey(t.id) },
  });
```

- [ ] **Step 2: Typecheck / lint**

Run (in `web/`): `npx tsc --noEmit && npm run lint`
Expected: clean.

- [ ] **Step 3: Commit**

```bash
git add web/app/api/transcriptions/route.ts
git commit -m "fix(web): validate sourceKey shape and create transcript atomically (C-9)"
```

---

### Task 7: Playback route — stream from disk with Range support

**Files:**
- Modify: `web/app/api/transcriptions/[id]/audio/route.ts` (full rewrite)

**Interfaces:**
- Consumes: `statObject`, `openObjectStream`, `parseRange` from `@/lib/storage-fs` (Task 4).
- Produces: `GET /api/transcriptions/<id>/audio` — `200` full body or `206` partial (honoring `Range`), `416` with `Content-Range: bytes */<size>` when unsatisfiable, `404 {code:"AUDIO_MISSING"}` when the row/audioPath/file is absent (same shape the player expects). No more 302/presign — this fixes presign-expiry-during-playback by construction.

- [ ] **Step 1: Rewrite the route**

```ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { openObjectStream, parseRange, statObject } from "@/lib/storage-fs";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function missing(): Response {
  return NextResponse.json({ code: "AUDIO_MISSING" }, { status: 404 });
}

export async function GET(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    select: { audioPath: true },
  });
  if (!t || !t.audioPath) return missing();

  // statObject returns null for absent files AND for keys that fail the
  // containment check — both are "missing" from the client's perspective.
  const size = await statObject(t.audioPath);
  if (!size) return missing();

  const range = parseRange(req.headers.get("range"), size);
  if (range.kind === "unsatisfiable") {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${size}` },
    });
  }
  const start = range.kind === "partial" ? range.start : 0;
  const end = range.kind === "partial" ? range.end : size - 1;

  const headers: Record<string, string> = {
    "Content-Type": "audio/wav",
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Cache-Control": "private, no-store",
  };
  if (range.kind === "partial") {
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  return new Response(openObjectStream(t.audioPath, start, end), {
    status: range.kind === "partial" ? 206 : 200,
    headers,
  });
}
```

- [ ] **Step 2: Typecheck / lint**

Run (in `web/`): `npx tsc --noEmit && npm run lint`
Expected: clean.

- [ ] **Step 3: Manual smoke (requires dev servers + one transcript with local audio)**

If a dev environment is running (`npm run dev` in `web/`, `uvicorn api.main:app` in root) and a transcript exists with a WAV in local storage:

```bash
curl -s -o /dev/null -w "%{http_code} %(size_download)s\n" -H "Cookie: <session>" http://localhost:3000/api/transcriptions/<id>/audio
curl -s -o /dev/null -w "%{http_code}\n" -H "Range: bytes=0-99" -H "Cookie: <session>" http://localhost:3000/api/transcriptions/<id>/audio
```

Expected: `200` then `206`. If no environment is available, defer to the end-of-plan Verify section.

- [ ] **Step 4: Commit**

```bash
git add "web/app/api/transcriptions/[id]/audio/route.ts"
git commit -m "feat(web): stream playback audio from local storage with Range support"
```

---

### Task 8: Remove restore flow + HEAD preflight from the player

**Files:**
- Delete: `web/app/api/transcriptions/[id]/audio/restore/route.ts`
- Modify: `web/components/detail/player/waveform.tsx` (drop preflight, use WaveSurfer `error` event)
- Modify: `web/components/detail/player/player-bar.tsx` (drop restore UI)
- Modify: `web/components/detail/detail-shell.tsx:95-96` (drop the two props at the `<PlayerBar` call site)

**Interfaces:**
- Consumes: playback route from Task 7 (404 `AUDIO_MISSING` for missing files).
- Produces: `Waveform` keeps its exact prop signature (incl. `onAudioMissing`); `PlayerBar` loses the `sourceType` and `sourceUrl` props (they existed only for restore).

- [ ] **Step 1: Delete the restore route**

```bash
git rm "web/app/api/transcriptions/[id]/audio/restore/route.ts"
```

- [ ] **Step 2: Simplify `waveform.tsx`**

Replace the main `useEffect` body (lines 54-129): remove the `cancelled` flag, the whole preflight comment + `fetch(src, { method: "HEAD", ... })` block, and the async IIFE wrapper — WaveSurfer is created synchronously now. Add an `error` listener. The effect becomes:

```ts
  useEffect(() => {
    if (!containerRef.current) return;

    const cs = getComputedStyle(containerRef.current);
    const accent = cs.getPropertyValue("--accent").trim() || "#7DD3A8";
    const fg = cs.getPropertyValue("--fg").trim() || "#F4F4F5";
    const ws = WaveSurfer.create({
      container: containerRef.current,
      height: 44,
      waveColor: `color-mix(in srgb, ${accent} 55%, transparent)`,
      progressColor: accent,
      cursorColor: fg,
      barWidth: 1.8,
      barRadius: 1,
      barGap: 1.2,
      normalize: true,
      url: src,
    });
    wsRef.current = ws;

    ws.on("ready", () => {
      setReady(true);
      callbacksRef.current.onReady(ws.getDuration());
    });
    ws.on("audioprocess", () => callbacksRef.current.onTimeUpdate(ws.getCurrentTime()));
    ws.on("seeking", () => callbacksRef.current.onTimeUpdate(ws.getCurrentTime()));
    ws.on("play", () => callbacksRef.current.onPlayStateChange(true));
    ws.on("pause", () => callbacksRef.current.onPlayStateChange(false));
    ws.on("finish", () => callbacksRef.current.onPlayStateChange(false));
    // The audio route 404s ({code:"AUDIO_MISSING"}) when the WAV isn't in
    // local storage; WaveSurfer surfaces that (and any other load failure)
    // through its error event.
    ws.on("error", () => callbacksRef.current.onAudioMissing?.());

    waveRef.current = {
      play: () => ws.play(),
      pause: () => ws.pause(),
      seekTo: (sec) => {
        const d = ws.getDuration() || 1;
        ws.seekTo(Math.max(0, Math.min(1, sec / d)));
      },
      setSpeed: (r) => ws.setPlaybackRate(r, false),
    };

    return () => {
      waveRef.current = null;
      setReady(false);
      ws.destroy();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);
```

- [ ] **Step 3: Strip restore UI from `player-bar.tsx`**

- Remove props `sourceType` and `sourceUrl` (from the destructuring AND the type literal).
- Remove state/handler: `restoring`, `restoreError`, `waveformKey`, `canRestore`, `handleRestore` (lines 76-104) — keep `audioMissing`.
- Remove `key={waveformKey}` from `<Waveform`.
- Replace `<AudioUnavailablePanel canRestore={...} restoring={...} error={...} onRestore={...} />` with `<AudioUnavailablePanel />`.
- Replace the whole `AudioUnavailablePanel` function with:

```tsx
function AudioUnavailablePanel() {
  return (
    <div
      className="flex h-[44px] items-center gap-2 rounded-md px-3"
      style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
    >
      <div className="flex min-w-0 items-center gap-2 text-[12px]" style={{ color: "var(--muted)" }}>
        <VolumeX size={13} />
        <span className="shrink-0">Audio unavailable</span>
        <span className="truncate text-[11px]">
          — transcript intact; the WAV isn&rsquo;t in storage.
        </span>
      </div>
    </div>
  );
}
```

- Remove now-unused `useState` import member if `audioMissing` is the only remaining state (it stays — `useState` remains needed for it).

- [ ] **Step 4: Update the PlayerBar call site**

In `web/components/detail/detail-shell.tsx`, delete lines 95-96 from the `<PlayerBar` JSX:

```tsx
        sourceType={transcript.sourceType}
        sourceUrl={transcript.sourceUrl}
```

Leave the `sourceType`/`sourceUrl` fields in the file's `transcript` prop type (lines 55-56) — they describe the DB row shape, not this call site.

- [ ] **Step 5: Typecheck / lint / grep**

Run (in `web/`): `npx tsc --noEmit && npm run lint`
Then confirm nothing references the deleted route: `grep -rn "audio/restore" web/app web/components web/lib` → no matches.
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add -A web/components/detail/player web/app
git commit -m "refactor(web): drop audio restore flow and waveform HEAD preflight"
```

---

### Task 9: Delete `lib/r2.ts`, drop AWS SDK deps, full sweep

**Files:**
- Delete: `web/lib/r2.ts`
- Modify: `web/package.json` + `web/package-lock.json` (via npm)
- Modify: `.env.example` (replace R2 block)

**Interfaces:**
- Consumes: Tasks 5-8 must be complete (no remaining importers of `lib/r2.ts` — the 5 consumers were `upload/route.ts`, `transcriptions/route.ts`, `[id]/audio/route.ts`, `lib/storage.ts`, `lib/new-transcription.ts`).
- Produces: no `@aws-sdk/*` anywhere in `web/`; env docs describe `STORAGE_DIR`/`UPLOAD_MAX_BYTES` instead of R2 credentials.

- [ ] **Step 1: Verify no importers remain, then delete**

```bash
grep -rn "lib/r2" web/app web/lib web/components
```
Expected: no matches. Then:

```bash
git rm web/lib/r2.ts
```

- [ ] **Step 2: Remove the AWS SDK packages**

Run (in `web/`):

```bash
npm uninstall @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
```

Expected: `package.json` and `package-lock.json` updated; install completes.

- [ ] **Step 3: Update `.env.example`**

Replace:

```
# Cloudflare R2 (shared with web)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
```

with:

```
# Local storage root (shared volume between api and web).
# Defaults to <tmpdir>/audiotx in dev; use a persistent path in deployment,
# e.g. /data/scribe.
STORAGE_DIR=
# Upload size cap in bytes (default 1 GiB)
UPLOAD_MAX_BYTES=1073741824
```

- [ ] **Step 4: Full verification sweep**

```bash
cd web && npm test && npx tsc --noEmit && npm run lint && npm run build
cd .. && python -m pytest api/tests -v
```

Expected: web unit tests PASS; typecheck/lint clean; `next build` succeeds (needs a reachable `DATABASE_URL` — it runs `prisma migrate deploy`); api suite PASS/SKIP. Also confirm zero leftovers: `grep -rn "R2_\|aws-sdk\|presign" web/app web/lib web/components api/*.py` → only historical mentions in `docs/` are acceptable (none in code).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: remove R2 client, AWS SDK deps, and R2 env docs"
```

---

### Task 10: Mark Phase 1 shipped in the spec

**Files:**
- Modify: `docs/self-hosting-spec.md`

- [ ] **Step 1: Annotate the spec**

- Change the heading `### Phase 1 — Local file storage (removes R2)` → `### Phase 1 — Local file storage (removes R2) — shipped 2026-07-12`.
- In §3, append ` **Fixed in Phase 1.**` to the end of the S-4, C-6, and C-9 bullet entries.

- [ ] **Step 2: Commit**

```bash
git add docs/self-hosting-spec.md
git commit -m "docs: mark self-hosting Phase 1 (local storage) shipped"
```

---

## Verify (spec's Phase 1 acceptance — manual, end of plan)

Full lifecycle on a real fixture with both dev servers running (`uvicorn api.main:app --reload` at repo root, `npm run dev` in `web/`), signed in:

1. **Upload → transcribe:** upload a short audio file; watch it complete. Confirm `source/<uuid>.<ext>` and `audio/<id>.wav` exist under `STORAGE_DIR` (default `<tmpdir>/audiotx`) and the DB row's `audioPath` is `audio/<id>.wav`.
2. **Playback/seek:** play the transcript, seek mid-file; in devtools' network tab confirm the audio request(s) return `200`/`206` from `/api/transcriptions/<id>/audio` (no 302, no R2 host).
3. **Size cap:** attempt an upload with `UPLOAD_MAX_BYTES=1000` set for the web dev server → UI reports "File is too large"; no partial file or `.tmp` remains under `STORAGE_DIR/source/`.
4. **Export:** run a transcript export — unchanged behavior.
5. **Delete:** delete the transcript → both files vanish from `STORAGE_DIR`. Bulk delete with 2+ transcripts → all files vanish.
6. **YouTube path:** ingest a short YouTube URL → completes, WAV lands in `STORAGE_DIR/audio/`, playback works.
7. **Missing-audio UX:** manually delete a transcript's WAV from `STORAGE_DIR/audio/`, reload the detail page → "Audio unavailable" panel appears (no restore button), transcript text intact.
