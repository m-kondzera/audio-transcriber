"use client";

import type { ReactNode } from "react";
import type { MappedWord } from "@/lib/word-map";

export function renderWithMatches(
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

// Word-timestamp rendering: each spoken word is a clickable span that seeks
// to its start; the word under the playhead is highlighted. Standalone
// punctuation tokens and unmapped glue text render inert.
export function renderWordSpans(
  text: string,
  mapped: MappedWord[],
  activeTime: number | null,
  onSeek: (sec: number) => void,
): ReactNode {
  const out: Array<string | ReactNode> = [];
  let cursor = 0;
  mapped.forEach((m, i) => {
    if (m.start > cursor) out.push(text.slice(cursor, m.start));
    const slice = text.slice(m.start, m.end);
    if (m.punctuation) {
      out.push(slice);
    } else {
      const isActive =
        activeTime !== null &&
        activeTime >= m.word.start &&
        activeTime < m.word.end;
      out.push(
        <span
          key={i}
          onClick={(e) => {
            e.stopPropagation();
            onSeek(m.word.start);
          }}
          className="cursor-pointer rounded-[3px] hover:underline decoration-dotted underline-offset-2"
          style={
            isActive
              ? { background: "color-mix(in srgb, var(--accent) 24%, transparent)" }
              : undefined
          }
        >
          {slice}
        </span>
      );
    }
    cursor = m.end;
  });
  if (cursor < text.length) out.push(text.slice(cursor));
  return <>{out}</>;
}
