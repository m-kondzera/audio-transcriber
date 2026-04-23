"use client";

import type { ReactNode } from "react";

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
