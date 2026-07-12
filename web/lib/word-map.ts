import type { Word } from "./segments";

export type MappedWord = {
  word: Word;
  start: number; // char offset into the segment's display text
  end: number;
  punctuation: boolean; // standalone punctuation token — render inert
};

const PUNCT_RE = /^[\p{P}\p{S}]+$/u;

// Map ASR word tokens onto their character ranges in the segment's
// detokenized display text (Parakeet emits punctuation as separate tokens,
// so a plain join wouldn't reproduce the text). Sequential indexOf — segments
// are ≤ ~15s so n·m stays tiny. Returns [] when any token can't be found
// (e.g. after a manual segment edit made the words stale) so callers fall
// back to plain text rendering.
export function mapWordsToText(text: string, words: Word[]): MappedWord[] {
  const out: MappedWord[] = [];
  let cursor = 0;
  for (const w of words) {
    const token = w.word.trim();
    if (!token) continue;
    const idx = text.indexOf(token, cursor);
    if (idx === -1) return [];
    out.push({
      word: w,
      start: idx,
      end: idx + token.length,
      punctuation: PUNCT_RE.test(token),
    });
    cursor = idx + token.length;
  }
  return out;
}
