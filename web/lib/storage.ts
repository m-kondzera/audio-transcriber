import { mkdir, stat, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { extname, join } from "node:path";
import { SOURCE_DIR, AUDIO_DIR } from "./config";

export async function ensureStorage(): Promise<void> {
  await mkdir(SOURCE_DIR, { recursive: true });
  await mkdir(AUDIO_DIR, { recursive: true });
}

export function newSourcePath(filename: string): { id: string; path: string; ext: string } {
  const id = randomUUID();
  const ext = extname(filename) || ".bin";
  return { id, path: join(SOURCE_DIR, `${id}${ext}`), ext };
}

export async function fileSize(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch {
    return 0;
  }
}

export async function removeIfExists(path: string | null | undefined): Promise<void> {
  if (!path) return;
  try {
    await unlink(path);
  } catch {
    // ignore
  }
}
