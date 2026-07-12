import test from "node:test";
import assert from "node:assert/strict";

import { mapWordsToText } from "../lib/word-map";
import type { Word } from "../lib/segments";

const w = (word: string, start: number, end: number): Word => ({ word, start, end });

test("maps plain words to char ranges in order", () => {
  const text = "hello brave world";
  const words = [w("hello", 0, 0.4), w("brave", 0.5, 0.9), w("world", 1.0, 1.4)];
  const mapped = mapWordsToText(text, words);
  assert.equal(mapped.length, 3);
  assert.deepEqual(
    mapped.map((m) => text.slice(m.start, m.end)),
    ["hello", "brave", "world"],
  );
  assert.ok(mapped.every((m) => !m.punctuation));
});

test("handles detokenized punctuation tokens (Parakeet style)", () => {
  // Word list: ["hello", ",", "world", "."] — display text is detokenized.
  const text = "hello, world.";
  const words = [w("hello", 0, 0.4), w(",", 0.4, 0.4), w("world", 0.5, 0.9), w(".", 0.9, 0.9)];
  const mapped = mapWordsToText(text, words);
  assert.equal(mapped.length, 4);
  assert.equal(mapped[1].punctuation, true);
  assert.equal(mapped[3].punctuation, true);
  assert.deepEqual(
    mapped.map((m) => text.slice(m.start, m.end)),
    ["hello", ",", "world", "."],
  );
});

test("repeated words map sequentially, not to the first occurrence", () => {
  const text = "again and again";
  const words = [w("again", 0, 0.3), w("and", 0.4, 0.5), w("again", 0.6, 0.9)];
  const mapped = mapWordsToText(text, words);
  assert.equal(mapped[2].start, text.lastIndexOf("again"));
});

test("bails to [] when tokens no longer match the (edited) text", () => {
  const text = "completely rewritten by the user";
  const words = [w("hello", 0, 0.4), w("world", 0.5, 0.9)];
  assert.deepEqual(mapWordsToText(text, words), []);
});

test("skips whitespace-only tokens", () => {
  const text = "hello world";
  const words = [w("hello", 0, 0.4), w("  ", 0.4, 0.5), w("world", 0.5, 0.9)];
  const mapped = mapWordsToText(text, words);
  assert.equal(mapped.length, 2);
});

test("cyrillic text maps correctly", () => {
  const text = "привет, мир.";
  const words = [w("привет", 0, 0.5), w(",", 0.5, 0.5), w("мир", 0.6, 0.9), w(".", 0.9, 0.9)];
  const mapped = mapWordsToText(text, words);
  assert.equal(mapped.length, 4);
  assert.equal(text.slice(mapped[2].start, mapped[2].end), "мир");
});
