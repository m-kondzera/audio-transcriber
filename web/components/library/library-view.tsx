"use client";

import { useEffect, useMemo, useState } from "react";
import { AudioLines, Plus } from "lucide-react";
import Link from "next/link";
import { LibraryHeader } from "./library-header";
import { CardsView } from "./cards-view";
import { TableView } from "./table-view";
import { ActionBar } from "./action-bar";
import { useSelection } from "./use-selection";
import type { LibraryTranscript } from "./transcript-card";
import { ExportModal } from "@/components/detail/export-modal/export-modal";

type View = "cards" | "table";
type Sort = "recent" | "duration";

const VIEW_KEY = "scribe.view";
const SORT_KEY = "scribe.sort";

export function LibraryView({
  transcripts,
  q,
  folderId,
  folderName,
}: {
  transcripts: LibraryTranscript[];
  q: string | undefined;
  folderId: string | undefined;
  folderName: string | null;
}) {
  const [view, setView] = useState<View>("cards");
  const [sort, setSort] = useState<Sort>("recent");
  const [query, setQuery] = useState(q ?? "");
  const [bulkMode, setBulkMode] = useState(false);
  const [folderNames, setFolderNames] = useState<Record<string, string>>({});
  const [exportOpenForId, setExportOpenForId] = useState<string | null>(null);

  // Hydrate from localStorage once on mount.
  useEffect(() => {
    try {
      const v = window.localStorage.getItem(VIEW_KEY);
      if (v === "cards" || v === "table") setView(v);
      const s = window.localStorage.getItem(SORT_KEY);
      if (s === "recent" || s === "duration") setSort(s);
    } catch {}
  }, []);

  // Persist on change.
  const changeView = (v: View) => {
    setView(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch {}
  };
  const changeSort = (s: Sort) => {
    setSort(s);
    try { window.localStorage.setItem(SORT_KEY, s); } catch {}
  };

  // Folder names (shared by ActionBar + TableView).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/folders")
      .then((r) => r.json())
      .then((d: { folders?: { id: string; name: string }[] }) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const f of d.folders ?? []) map[f.id] = f.name;
        setFolderNames(map);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const sorted = useMemo(() => {
    const arr = [...transcripts];
    if (sort === "duration") {
      arr.sort((a, b) => (b.durationSec ?? 0) - (a.durationSec ?? 0));
    }
    // "recent" == server-side default (createdAt desc) → no re-sort needed.
    return arr;
  }, [transcripts, sort]);

  const sel = useSelection(sorted);

  const toggleBulk = () => {
    setBulkMode((v) => !v);
    sel.clear();
  };
  const enterBulkAndSelect = (id: string) => {
    setBulkMode(true);
    if (!sel.has(id)) sel.toggle(id);
  };

  return (
    <div className="flex flex-1 flex-col">
      <LibraryHeader
        count={sorted.length}
        folderName={folderName}
        query={query}
        onQueryChange={setQuery}
        sort={sort}
        onSortChange={changeSort}
        view={view}
        onViewChange={changeView}
        bulkMode={bulkMode}
        onBulkToggle={toggleBulk}
        folderIdHidden={folderId}
      />

      <section className="flex-1 p-6 pb-32 lg:p-8">
        {sorted.length === 0 ? (
          <EmptyState />
        ) : view === "cards" ? (
          <CardsView
            items={sorted}
            has={sel.has}
            bulkMode={bulkMode}
            onToggle={sel.toggle}
            onEnterBulk={enterBulkAndSelect}
            onExport={setExportOpenForId}
          />
        ) : (
          <TableView
            items={sorted}
            has={sel.has}
            bulkMode={bulkMode}
            onToggle={sel.toggle}
            onEnterBulk={enterBulkAndSelect}
            folders={folderNames}
          />
        )}
      </section>

      {sel.selectedList.length > 0 ? (
        <ActionBar
          items={sel.selectedList}
          onClear={sel.clear}
          onSelectAll={sel.selectAll}
          allSelected={sel.allSelected}
          folderNames={folderNames}
        />
      ) : null}

      {exportOpenForId ? (
        <ExportModal
          open
          onClose={() => setExportOpenForId(null)}
          mode={{
            kind: "single",
            transcript: {
              id: exportOpenForId,
              title: sorted.find((t) => t.id === exportOpenForId)?.title ?? "",
              segments: [],
              chapters: [],
              highlights: [],
              summary: null,
            },
          }}
        />
      ) : null}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="glass-panel relative mx-auto mt-20 flex max-w-lg flex-col items-center overflow-hidden rounded-3xl p-12 text-center shadow-2xl">
      <div className="absolute -right-24 -top-24 h-48 w-48 rounded-full bg-accent/20 blur-3xl" />
      <div className="absolute -bottom-24 -left-24 h-48 w-48 rounded-full bg-emerald-500/20 blur-3xl" />
      <div className="relative mb-6 flex h-20 w-20 items-center justify-center rounded-2xl border border-[var(--overlay-2)] bg-gradient-to-br from-surface to-white/5 shadow-xl">
        <AudioLines className="h-10 w-10 animate-pulse text-accent" />
      </div>
      <h2 className="relative text-2xl font-bold tracking-tight text-foreground">
        No transcripts yet
      </h2>
      <p className="relative mt-3 max-w-[280px] text-base text-muted/80">
        Upload your first audio file or paste a YouTube URL to get started.
      </p>
      <Link
        href="/new"
        className="relative mt-8 inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-accent to-[#00c97e] px-6 py-3 text-sm font-bold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_10px_24px_-6px_rgba(0,226,142,0.5)] transition-all hover:scale-105 active:scale-95"
      >
        <Plus className="h-5 w-5" />
        New transcription
      </Link>
    </div>
  );
}
