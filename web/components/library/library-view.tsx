"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { AudioLines } from "lucide-react";
import { LibraryHeader } from "./library-header";
import { LibraryToolbar } from "./library-toolbar";
import { CardsView } from "./cards-view";
import { TableView } from "./table-view";
import { ActionBar } from "./action-bar";
import { useSelection } from "./use-selection";
import { useLibraryAutoRefresh } from "./use-library-auto-refresh";
import type { LibraryTranscript } from "./transcript-card";
import { ExportModal } from "@/components/detail/export-modal/export-modal";
import { NewModal } from "@/components/new-modal/new-modal";

type View = "cards" | "table";
type Sort = "recent" | "duration";

const VIEW_KEY = "scribe.view";
const SORT_KEY = "scribe.sort";

export function LibraryView({
  transcripts: initialTranscripts,
  q,
  folderId,
  folderName,
}: {
  transcripts: LibraryTranscript[];
  q: string | undefined;
  folderId: string | undefined;
  folderName: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const transcripts = useLibraryAutoRefresh(initialTranscripts);

  const viewParam = (searchParams.get("view") as View | null) ?? null;
  const [view, setViewState] = useState<View>(() => {
    if (viewParam === "cards" || viewParam === "table") return viewParam;
    return "table";
  });

  const [sort, setSort] = useState<Sort>("recent");
  const [query, setQuery] = useState(q ?? "");
  const [bulkMode, setBulkMode] = useState(false);
  const [folderNames, setFolderNames] = useState<Record<string, string>>({});
  const [bulkExportOpen, setBulkExportOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    if (viewParam === "cards" || viewParam === "table") return;
    try {
      const v = window.localStorage.getItem(VIEW_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (v === "cards" || v === "table") setViewState(v);
    } catch {}
  }, [viewParam]);

  useEffect(() => {
    try {
      const s = window.localStorage.getItem(SORT_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (s === "recent" || s === "duration") setSort(s);
    } catch {}
  }, []);

  const changeView = (v: View) => {
    setViewState(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch {}
    const sp = new URLSearchParams(searchParams.toString());
    sp.set("view", v);
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  };
  const changeSort = (s: Sort) => {
    setSort(s);
    try { window.localStorage.setItem(SORT_KEY, s); } catch {}
  };

  const qDebounceRef = useRef<number | null>(null);
  const syncQueryToUrl = useCallback((value: string) => {
    const sp = new URLSearchParams(searchParams.toString());
    if (value) sp.set("q", value);
    else sp.delete("q");
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);
  const changeQuery = useCallback((v: string) => {
    setQuery(v);
    if (qDebounceRef.current !== null) window.clearTimeout(qDebounceRef.current);
    qDebounceRef.current = window.setTimeout(() => syncQueryToUrl(v), 300);
  }, [syncQueryToUrl]);
  const commitQuery = useCallback(() => {
    if (qDebounceRef.current !== null) {
      window.clearTimeout(qDebounceRef.current);
      qDebounceRef.current = null;
    }
    syncQueryToUrl(query);
  }, [query, syncQueryToUrl]);
  const clearQuery = useCallback(() => {
    if (qDebounceRef.current !== null) {
      window.clearTimeout(qDebounceRef.current);
      qDebounceRef.current = null;
    }
    setQuery("");
    syncQueryToUrl("");
  }, [syncQueryToUrl]);
  useEffect(() => () => {
    if (qDebounceRef.current !== null) window.clearTimeout(qDebounceRef.current);
  }, []);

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
    return arr;
  }, [transcripts, sort]);

  const sel = useSelection(sorted);

  const toggleBulk = () => {
    setBulkMode((v) => !v);
    sel.clear();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (newOpen) return;
      const t = e.target as HTMLElement | null;
      if (t && t.matches("input, textarea, [contenteditable='true']")) return;
      e.preventDefault();
      setNewOpen(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [newOpen]);

  const handleSuccess = useCallback((_id: string) => {
    setNewOpen(false);
    router.refresh();
  }, [router]);

  return (
    <div className="flex flex-1 flex-col min-h-0">
      <LibraryHeader count={sorted.length} folderName={folderName} />

      <LibraryToolbar
        query={query}
        onQueryChange={changeQuery}
        onQuerySubmit={commitQuery}
        onQueryClear={clearQuery}
        view={view}
        onViewChange={changeView}
        sort={sort}
        onSortChange={changeSort}
        bulkMode={bulkMode}
        onBulkToggle={toggleBulk}
        onNew={() => setNewOpen(true)}
      />

      <section className="flex-1 min-h-0 overflow-y-auto p-6 pb-32 lg:p-8">
        {sorted.length === 0 ? (
          <EmptyState />
        ) : view === "cards" ? (
          <CardsView
            items={sorted}
            has={sel.has}
            bulkMode={bulkMode}
            onToggle={sel.toggle}
          />
        ) : (
          <TableView
            items={sorted}
            has={sel.has}
            bulkMode={bulkMode}
            onToggle={sel.toggle}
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
          onExport={() => setBulkExportOpen(true)}
        />
      ) : null}

      {bulkExportOpen && sel.selectedList.length > 0 ? (
        <ExportModal
          open
          onClose={() => setBulkExportOpen(false)}
          mode={{ kind: "bundle", ids: sel.selectedList.map((i) => i.id) }}
        />
      ) : null}

      <NewModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onSuccess={handleSuccess}
      />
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
    </div>
  );
}
