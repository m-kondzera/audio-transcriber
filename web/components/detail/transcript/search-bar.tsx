"use client";

import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { useRef } from "react";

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
  const inputRef = useRef<HTMLInputElement>(null);
  const hasQuery = query.length > 0;
  const hasMatches = matchCount > 0;
  const clear = () => {
    onQueryChange("");
    inputRef.current?.focus();
  };
  return (
    <div
      className="flex items-center gap-1.5 h-8 px-2 rounded-lg w-[300px]"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <Search size={13} style={{ color: "var(--muted)" }} />
      <input
        ref={inputRef}
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            if (!hasMatches) return;
            e.preventDefault();
            if (e.shiftKey) onPrev();
            else onNext();
          } else if (e.key === "Escape" && hasQuery) {
            e.preventDefault();
            clear();
          }
        }}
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
            className="h-6 w-6 flex items-center justify-center rounded cursor-pointer hover:bg-[var(--surface-2)] disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ color: "var(--muted)" }}
            aria-label="Previous match"
            title="Previous match (Shift+Enter)"
          >
            <ChevronUp size={13} />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasMatches}
            className="h-6 w-6 flex items-center justify-center rounded cursor-pointer hover:bg-[var(--surface-2)] disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ color: "var(--muted)" }}
            aria-label="Next match"
            title="Next match (Enter)"
          >
            <ChevronDown size={13} />
          </button>
          <button
            type="button"
            onClick={clear}
            aria-label="Clear search"
            title="Clear (Esc)"
            className="flex h-5 w-5 items-center justify-center rounded-md transition-colors cursor-pointer hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <X size={13} />
          </button>
        </>
      ) : null}
    </div>
  );
}
