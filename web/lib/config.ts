import { resolve } from "node:path";

/** Absolute path to the shared storage directory (source + audio lives here). */
export const STORAGE_DIR = resolve(
  process.cwd(),
  process.env.STORAGE_DIR ?? "../storage",
);

export const SOURCE_DIR = resolve(STORAGE_DIR, "source");
export const AUDIO_DIR = resolve(STORAGE_DIR, "audio");

export const API_BASE_URL =
  process.env.API_BASE_URL ?? "http://127.0.0.1:8000";
