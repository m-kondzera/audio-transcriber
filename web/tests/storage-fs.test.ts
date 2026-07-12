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
  assert.equal(audioKey("abc"), "audio/abc.opus");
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
