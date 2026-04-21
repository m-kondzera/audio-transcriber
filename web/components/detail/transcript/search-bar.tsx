"use client";

import { ChevronDown, ChevronUp, Search } from "lucide-react";

export function SearchBar({
  query,
  onQueryChange,
  matchCount,
  activeMatchIndex,
  onPrev,
  onNext,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  matchCount: number;
  activeMatchIndex: number;
  onPrev: () => void;
  onNext: () => void;
}) {
  const hasQuery = query.length > 0;
  const hasMatches = matchCount > 0;
  return (
    <div
      className="flex items-center gap-1.5 h-8 px-2 rounded-lg w-[300px]"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <Search size={13} style={{ color: "var(--muted)" }} />
      <input
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder="Search transcript…"
        className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px]"
        style={{ color: "var(--fg)" }}
      />
      {hasQuery ? (
        <>
          <span
            className="font-mono text-[11px] tabular-nums px-1"
            style={{ color: hasMatches ? "var(--muted)" : "var(--danger)" }}
          >
            {hasMatches ? `${activeMatchIndex + 1} of ${matchCount}` : "0 of 0"}
          </span>
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasMatches}
            className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)] disabled:opacity-40"
            style={{ color: "var(--muted)" }}
            aria-label="Previous match"
          >
            <ChevronUp size={13} />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasMatches}
            className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)] disabled:opacity-40"
            style={{ color: "var(--muted)" }}
            aria-label="Next match"
          >
            <ChevronDown size={13} />
          </button>
        </>
      ) : null}
    </div>
  );
}
