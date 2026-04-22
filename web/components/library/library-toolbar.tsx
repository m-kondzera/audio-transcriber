// web/components/library/library-toolbar.tsx
"use client";

import { ArrowUpDown, CheckSquare, ChevronDown, LayoutGrid, Plus, Search, Table2, X } from "lucide-react";
import { useEffect, useRef } from "react";

type View = "cards" | "table";
type Sort = "recent" | "duration";

export function LibraryToolbar({
  query,
  onQueryChange,
  onQuerySubmit,
  onQueryClear,
  view,
  onViewChange,
  sort,
  onSortChange,
  bulkMode,
  onBulkToggle,
  onNew,
}: {
  query: string;
  onQueryChange: (v: string) => void;
  onQuerySubmit?: () => void;
  onQueryClear?: () => void;
  view: View;
  onViewChange: (v: View) => void;
  sort: Sort;
  onSortChange: (s: Sort) => void;
  bulkMode: boolean;
  onBulkToggle: () => void;
  onNew: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Cmd/Ctrl+K focuses the search input.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="px-8 pb-4 flex items-center gap-2">
      <button
        type="button"
        onClick={onBulkToggle}
        className={`flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12.5px] font-medium transition-colors ${bulkMode ? "" : "bg-[var(--surface)] hover:bg-[var(--surface-2)]"}`}
        style={
          bulkMode
            ? {
                background: "color-mix(in srgb, var(--accent) 14%, transparent)",
                border: "1px solid color-mix(in srgb, var(--accent) 30%, var(--border))",
                color: "var(--accent)",
              }
            : {
                border: "1px solid var(--border)",
                color: "var(--fg)",
              }
        }
      >
        <CheckSquare size={13} />
        Select
      </button>

      <div
        className="flex p-0.5 rounded-lg"
        style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
      >
        <Seg active={view === "table"} onClick={() => onViewChange("table")} icon={<Table2 size={13} />} label="Table" />
        <Seg active={view === "cards"} onClick={() => onViewChange("cards")} icon={<LayoutGrid size={13} />} label="Cards" />
      </div>

      <SortButton sort={sort} onSortChange={onSortChange} />

      <div className="ml-auto flex items-center gap-2">
        <div
          className="flex items-center gap-2 px-3 h-9 rounded-lg transition-all focus-within:ring-2 border border-[var(--border)] hover:border-[var(--muted)]"
          style={{
            background: "var(--surface)",
            width: 300,
            ["--tw-ring-color" as string]: "color-mix(in srgb, var(--accent) 35%, transparent)",
          } as React.CSSProperties}
        >
          <Search size={13} style={{ color: "var(--muted)" }} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onQuerySubmit?.();
              } else if (e.key === "Escape" && query) {
                e.preventDefault();
                onQueryClear?.();
              }
            }}
            placeholder="Search transcripts…"
            className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px]"
            style={{ color: "var(--fg)" }}
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                onQueryClear?.();
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              title="Clear"
              className="flex h-5 w-5 items-center justify-center rounded-md transition-colors hover:bg-[var(--surface-2)]"
              style={{ color: "var(--muted)" }}
            >
              <X size={13} />
            </button>
          ) : (
            <span className="kbd">⌘K</span>
          )}
        </div>

        <NewButton onClick={onNew} />
      </div>
    </div>
  );
}

function Seg({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[12.5px] font-medium transition-all ${active ? "" : "hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"}`}
      style={
        active
          ? { background: "var(--surface-2)", color: "var(--fg)" }
          : { color: "var(--muted)" }
      }
    >
      {icon}
      {label}
    </button>
  );
}

function SortButton({
  sort,
  onSortChange,
}: {
  sort: Sort;
  onSortChange: (s: Sort) => void;
}) {
  const label = sort === "recent" ? "Most recent" : "Longest";
  const next: Sort = sort === "recent" ? "duration" : "recent";
  return (
    <button
      type="button"
      onClick={() => onSortChange(next)}
      className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12.5px] font-medium transition-colors bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--border)]"
      style={{ color: "var(--fg)" }}
    >
      <ArrowUpDown size={13} style={{ color: "var(--muted)" }} />
      {label}
      <ChevronDown size={13} style={{ color: "var(--muted)" }} />
    </button>
  );
}

function NewButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-semibold transition-all hover:-translate-y-[1px]"
      style={{
        background: "var(--accent)",
        color: "var(--accent-fg)",
        boxShadow:
          "0 1px 0 color-mix(in srgb, white 30%, transparent) inset, 0 6px 16px -6px color-mix(in srgb, var(--accent) 50%, transparent)",
      }}
    >
      <Plus size={14} strokeWidth={2.4} />
      New
      <span
        className="kbd"
        style={{
          background: "color-mix(in srgb, black 25%, transparent)",
          color: "var(--accent-fg)",
          borderColor: "color-mix(in srgb, black 15%, transparent)",
        }}
      >
        N
      </span>
    </button>
  );
}
