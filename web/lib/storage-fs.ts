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
  // Mirrors api/storage.py audio_key. Pre-switch rows keep their stored
  // .wav audioPath — always read the row value, never rebuild from the id.
  return `audio/${id}.opus`;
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
