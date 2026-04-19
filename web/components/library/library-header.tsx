"use client";

import Link from "next/link";
import { CheckSquare, LayoutGrid, Plus, Search, Square, Table } from "lucide-react";

type View = "cards" | "table";
type Sort = "recent" | "duration";

export function LibraryHeader({
  count,
  folderName,
  query,
  onQueryChange,
  sort,
  onSortChange,
  view,
  onViewChange,
  bulkMode,
  onBulkToggle,
  folderIdHidden,
}: {
  count: number;
  folderName: string | null;
  query: string;
  onQueryChange: (v: string) => void;
  sort: Sort;
  onSortChange: (v: Sort) => void;
  view: View;
  onViewChange: (v: View) => void;
  bulkMode: boolean;
  onBulkToggle: () => void;
  folderIdHidden?: string;
}) {
  function handleViewChange(v: View) {
    if (typeof window !== "undefined") {
      localStorage.setItem("scribe.view", v);
    }
    onViewChange(v);
  }

  function handleSortChange(v: Sort) {
    if (typeof window !== "undefined") {
      localStorage.setItem("scribe.sort", v);
    }
    onSortChange(v);
  }

  return (
    <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b border-[var(--overlay-1)] bg-background/60 px-6 backdrop-blur-xl shadow-sm">
      <h1 className="text-xl font-bold tracking-tight text-foreground">
        {folderName ?? "Library"}
        <span className="ml-3 text-xs font-medium text-muted/70">
          {count} {count === 1 ? "transcript" : "transcripts"}
        </span>
      </h1>

      <form action="/library" className="relative ml-4 hidden max-w-md flex-1 sm:block group">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted transition-colors group-focus-within:text-accent" />
        <input
          type="search"
          name="q"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search transcripts, text, speakers…"
          className="w-full rounded-full border border-[var(--overlay-2)] bg-[var(--overlay-3)] py-2 pl-10 pr-16 text-sm shadow-inner outline-none transition-all placeholder:text-muted focus:border-accent/50 focus:bg-surface focus:ring-2 focus:ring-accent/20"
        />
        {folderIdHidden && (
          <input type="hidden" name="folderId" value={folderIdHidden} />
        )}
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[10.5px] px-1.5 py-px rounded-md border border-border bg-[var(--overlay-1)] text-muted">
          ⌘ K
        </span>
      </form>

      <div className="ml-auto flex items-center gap-2">
        {/* View switcher */}
        <div className="flex items-center gap-0.5 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-0.5">
          {(
            [
              { v: "cards", icon: LayoutGrid, label: "Cards" },
              { v: "table", icon: Table, label: "Table" },
            ] as const
          ).map((o) => {
            const Ico = o.icon;
            const active = view === o.v;
            return (
              <button
                key={o.v}
                type="button"
                onClick={() => handleViewChange(o.v)}
                aria-label={o.label}
                className={
                  "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium transition " +
                  (active
                    ? "bg-surface text-foreground"
                    : "text-muted hover:text-foreground")
                }
                style={
                  active
                    ? { boxShadow: "0 1px 0 rgba(255,255,255,0.05) inset, 0 2px 8px rgba(0,0,0,0.3)" }
                    : undefined
                }
              >
                <Ico className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">{o.label}</span>
              </button>
            );
          })}
        </div>

        {/* Sort */}
        <select
          value={sort}
          onChange={(e) => handleSortChange(e.target.value as Sort)}
          className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-3 py-1.5 text-[12px] font-medium text-foreground outline-none"
        >
          <option value="recent">Most recent</option>
          <option value="duration">Longest first</option>
        </select>

        {/* Bulk select toggle */}
        <button
          type="button"
          onClick={onBulkToggle}
          className={
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition border " +
            (bulkMode
              ? "border-accent/35 bg-accent/10 text-accent ring-1 ring-accent/30"
              : "border-[var(--overlay-2)] bg-[var(--overlay-1)] text-foreground hover:border-foreground/20")
          }
        >
          {bulkMode ? (
            <CheckSquare className="h-3.5 w-3.5" />
          ) : (
            <Square className="h-3.5 w-3.5" />
          )}
          Select
        </button>

        {/* New transcript */}
        <Link
          href="/new"
          className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full bg-gradient-to-b from-accent to-[#00c97e] px-5 py-2.5 text-sm font-bold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_8px_20px_-6px_rgba(0,226,142,0.5)] transition-all duration-300 hover:scale-[1.03] hover:shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_12px_28px_-8px_rgba(0,226,142,0.65)] active:scale-[0.97]"
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
          <Plus className="relative z-10 h-4 w-4 transition-transform duration-300 group-hover:rotate-90" />
          <span className="relative z-10">New</span>
        </Link>
      </div>
    </header>
  );
}
