import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { audioKey, deleteObject, sourceKey } from "./r2";

export function newSourceKey(filename: string): { id: string; key: string; ext: string } {
  const id = randomUUID();
  const ext = extname(filename) || ".bin";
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
