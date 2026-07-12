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
