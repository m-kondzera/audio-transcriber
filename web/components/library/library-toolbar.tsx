"use client";

import { CheckSquare, LayoutGrid, Plus, Search, Square, Table } from "lucide-react";
import { Select } from "@/components/ui/select";

type View = "cards" | "table";
type Sort = "recent" | "duration";

export function LibraryToolbar({
  query,
  onQueryChange,
  view,
  onViewChange,
  sort,
  onSortChange,
  bulkMode,
  onBulkToggle,
  onNew,
  folderIdHidden,
}: {
  query: string;
  onQueryChange: (v: string) => void;
  view: View;
  onViewChange: (v: View) => void;
  sort: Sort;
  onSortChange: (v: Sort) => void;
  bulkMode: boolean;
  onBulkToggle: () => void;
  onNew: () => void;
  folderIdHidden?: string;
}) {
  function handleViewChange(v: View) {
    if (typeof window !== "undefined") localStorage.setItem("scribe.view", v);
    onViewChange(v);
  }
  function handleSortChange(v: Sort) {
    if (typeof window !== "undefined") localStorage.setItem("scribe.sort", v);
    onSortChange(v);
  }

  return (
    <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 border-b border-[var(--overlay-1)] bg-background/60 px-6 py-3 backdrop-blur-xl">
      {/* Left: Select toggle */}
      <button
        type="button"
        onClick={onBulkToggle}
        className={
          "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition " +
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

      {/* View switcher */}
      <div className="flex items-center gap-0.5 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-0.5">
        {(
          [
            { v: "table", icon: Table, label: "Table" },
            { v: "cards", icon: LayoutGrid, label: "Cards" },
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
      <Select
        value={sort}
        onChange={(v) => handleSortChange(v as Sort)}
        options={[
          { value: "recent", label: "Most recent" },
          { value: "duration", label: "Longest first" },
        ]}
        className="w-[140px]"
      />

      {/* Search (grows) */}
      <form action="/library" className="group relative order-10 w-full flex-1 sm:order-none sm:w-auto sm:min-w-[220px]">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted transition-colors group-focus-within:text-accent" />
        <input
          type="search"
          name="q"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search transcripts, text, speakers…"
          className="w-full rounded-full border border-[var(--overlay-2)] bg-[var(--overlay-3)] py-2 pl-10 pr-14 text-sm shadow-inner outline-none transition-all placeholder:text-muted focus:border-accent/50 focus:bg-surface focus:ring-2 focus:ring-accent/20"
        />
        {folderIdHidden ? (
          <input type="hidden" name="folderId" value={folderIdHidden} />
        ) : null}
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-border bg-[var(--overlay-1)] px-1.5 py-px font-mono text-[10.5px] text-muted">
          ⌘ K
        </span>
      </form>

      {/* New (right) */}
      <button
        type="button"
        onClick={onNew}
        className="group ml-auto inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-[#00c482] to-[#00a068] px-5 py-2 text-sm font-bold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.2)_inset,0_6px_16px_-8px_rgba(0,196,130,0.38)] transition-all hover:scale-[1.02] hover:shadow-[0_1px_0_rgba(255,255,255,0.24)_inset,0_10px_22px_-10px_rgba(0,196,130,0.5)] active:scale-[0.97]"
      >
        <Plus className="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" />
        <span>New</span>
        <span className="ml-1 hidden rounded border border-white/20 bg-black/10 px-1 py-px font-mono text-[10px] font-normal opacity-80 sm:inline">
          N
        </span>
      </button>
    </div>
  );
}
