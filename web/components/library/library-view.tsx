"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AudioLines, AlertTriangle, Plus } from "lucide-react";
import { LibraryHeader } from "./library-header";
import { LibraryToolbar } from "./library-toolbar";
import { CardsView } from "./cards-view";
import { TableView } from "./table-view";
import { ActionBar } from "./action-bar";
import { useSelection } from "./use-selection";
import type { LibraryTranscript } from "./transcript-card";
import { ExportModal } from "@/components/detail/export-modal/export-modal";
import {
  Modal,
  ModalBody,
  ModalButton,
  ModalFooter,
  ModalHeader,
} from "@/components/ui/modal";
import { NewTranscriptionForm } from "@/components/new-form";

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
  const router = useRouter();
  const [view, setView] = useState<View>("table");
  const [sort, setSort] = useState<Sort>("recent");
  const [query, setQuery] = useState(q ?? "");
  const [bulkMode, setBulkMode] = useState(false);
  const [folderNames, setFolderNames] = useState<Record<string, string>>({});
  const [exportOpenForId, setExportOpenForId] = useState<string | null>(null);
  const [bulkExportOpen, setBulkExportOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    try {
      const v = window.localStorage.getItem(VIEW_KEY);
      if (v === "cards" || v === "table") setView(v);
      const s = window.localStorage.getItem(SORT_KEY);
      if (s === "recent" || s === "duration") setSort(s);
    } catch {}
  }, []);

  const changeView = (v: View) => {
    setView(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch {}
  };
  const changeSort = (s: Sort) => {
    setSort(s);
    try { window.localStorage.setItem(SORT_KEY, s); } catch {}
  };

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

  const tryClose = useCallback(() => {
    if (dirtyRef.current) setDiscardOpen(true);
    else setNewOpen(false);
  }, []);

  const confirmDiscard = () => {
    dirtyRef.current = false;
    setDiscardOpen(false);
    setNewOpen(false);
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

  const handleDirtyChange = useCallback((d: boolean) => {
    dirtyRef.current = d;
  }, []);

  const handleSuccess = useCallback(() => {
    dirtyRef.current = false;
    setNewOpen(false);
    router.refresh();
  }, [router]);

  return (
    <div className="flex flex-1 flex-col">
      <LibraryHeader count={sorted.length} folderName={folderName} />

      <LibraryToolbar
        query={query}
        onQueryChange={setQuery}
        view={view}
        onViewChange={changeView}
        sort={sort}
        onSortChange={changeSort}
        bulkMode={bulkMode}
        onBulkToggle={toggleBulk}
        onNew={() => setNewOpen(true)}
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
            onExport={setExportOpenForId}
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

      {bulkExportOpen && sel.selectedList.length > 0 ? (
        <ExportModal
          open
          onClose={() => setBulkExportOpen(false)}
          mode={{ kind: "bundle", ids: sel.selectedList.map((i) => i.id) }}
        />
      ) : null}

      {newOpen ? (
        <Modal open onClose={tryClose} labelledBy="new-title">
          <ModalHeader
            id="new-title"
            icon={<Plus className="h-5 w-5" />}
            title="New transcription"
            description="Upload a file or paste a YouTube URL."
            onClose={tryClose}
          />
          <ModalBody>
            <div className="max-h-[72vh] overflow-y-auto">
              <NewTranscriptionForm
                onSuccess={handleSuccess}
                onDirtyChange={handleDirtyChange}
              />
            </div>
          </ModalBody>
        </Modal>
      ) : null}

      <Modal
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        labelledBy="discard-title"
      >
        <ModalHeader
          id="discard-title"
          tone="danger"
          icon={<AlertTriangle className="h-5 w-5" />}
          title="Discard changes?"
          description="Your file or YouTube URL will be cleared."
          onClose={() => setDiscardOpen(false)}
        />
        <ModalBody>
          <div className="h-2" />
        </ModalBody>
        <ModalFooter>
          <ModalButton variant="ghost" onClick={() => setDiscardOpen(false)}>
            Keep editing
          </ModalButton>
          <ModalButton variant="danger" onClick={confirmDiscard}>
            Discard
          </ModalButton>
        </ModalFooter>
      </Modal>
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
