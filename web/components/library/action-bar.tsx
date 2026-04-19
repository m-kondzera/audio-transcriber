"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Copy,
  Download,
  FolderInput,
  Pencil,
  Trash2,
  X,
} from "lucide-react";

import { formatDuration } from "@/lib/format";
import {
  Modal,
  ModalBody,
  ModalButton,
  ModalFooter,
  ModalHeader,
} from "@/components/ui/modal";
import type { LibraryTranscript } from "./transcript-card";

const EXPORT_FORMATS = [
  { f: "txt" as const, desc: "Plain text" },
  { f: "srt" as const, desc: "SubRip subtitles" },
  { f: "vtt" as const, desc: "Web VTT" },
  { f: "json" as const, desc: "Structured data" },
];

/* ---------- inner: MoveMenu ---------- */

type Folder = { id: string; name: string };

function MoveMenu({
  items,
  onDone,
}: {
  items: LibraryTranscript[];
  onDone: () => void;
}) {
  const [folders, setFolders] = useState<Folder[]>([]);
  useEffect(() => {
    fetch("/api/folders")
      .then((r) => r.json())
      .then((d: { folders?: Folder[] }) => setFolders(d.folders ?? []))
      .catch(() => setFolders([]));
  }, []);

  const move = async (folderId: string | null) => {
    await Promise.all(
      items.map((t) =>
        fetch(`/api/transcriptions/${t.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ folderId }),
        }),
      ),
    );
    onDone();
  };

  return (
    <div
      className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-[0_20px_50px_-10px_rgba(0,0,0,0.7)]"
      style={{ minWidth: 280 }}
    >
      <div className="p-2">
        <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted/70">
          Move {items.length} to…
        </div>
        <button
          type="button"
          onClick={() => move(null)}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-[var(--overlay-1)]"
        >
          <FolderInput className="h-3.5 w-3.5 text-muted" />
          <span>No folder</span>
        </button>
        {folders.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => move(f.id)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-[var(--overlay-1)]"
          >
            <FolderInput className="h-3.5 w-3.5 text-muted" />
            <span className="truncate">{f.name}</span>
          </button>
        ))}
        {folders.length === 0 ? (
          <div className="px-3 py-2 text-xs text-muted">Create a folder first</div>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- inner: BarBtn ---------- */

function BarBtn({
  icon,
  label,
  danger,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition " +
        (danger
          ? "text-danger hover:bg-danger/10"
          : active
            ? "bg-accent/10 text-accent"
            : "text-foreground hover:bg-[var(--overlay-1)]")
      }
    >
      {icon}
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

/* ---------- ActionBar ---------- */

export function ActionBar({
  items,
  onClear,
  onSelectAll,
  allSelected,
  folderNames,
}: {
  items: LibraryTranscript[];
  onClear: () => void;
  onSelectAll: () => void;
  allSelected: boolean;
  folderNames: Record<string, string>;
}) {
  const [menu, setMenu] = useState<null | "export" | "move">(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const count = items.length;
  const visible = count > 0;
  const totalDur = items.reduce((s, t) => s + (t.durationSec ?? 0), 0);
  const barRef = useRef<HTMLDivElement | null>(null);

  // folder label for the summary
  const folderLabel = (() => {
    if (count === 0) return null;
    const firstFolderId = items[0].folderId;
    const allSame = items.every((t) => t.folderId === firstFolderId);
    if (allSame && firstFolderId && folderNames[firstFolderId]) {
      return `· ${folderNames[firstFolderId]}`;
    }
    if (allSame && !firstFolderId) return null;
    return "· mixed folders";
  })();

  // click-outside closes sub-menus
  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menu]);

  const downloadAll = (fmt: "txt" | "srt" | "vtt" | "json") => {
    for (const t of items) {
      const a = document.createElement("a");
      a.href = `/api/transcriptions/${t.id}/export?format=${fmt}`;
      a.rel = "noopener";
      a.target = "_blank";
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setMenu(null);
  };

  const copyText = async () => {
    const joined = items
      .map((t) => `# ${t.title}\n\n${t.text ?? ""}`)
      .join("\n\n---\n\n");
    try {
      await navigator.clipboard.writeText(joined);
    } catch {}
  };

  const doDelete = () => {
    startTransition(async () => {
      await Promise.all(
        items.map((t) =>
          fetch(`/api/transcriptions/${t.id}`, { method: "DELETE" }),
        ),
      );
      setConfirmDelete(false);
      onClear();
      router.refresh();
    });
  };

  return (
    <div
      ref={barRef}
      className="fixed left-1/2 z-40 -translate-x-1/2 transition-all"
      style={{
        bottom: visible ? 24 : -200,
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? "auto" : "none",
      }}
    >
      {/* Export sub-menu */}
      {menu === "export" ? (
        <div
          className="absolute bottom-full left-1/2 mb-2 -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-[0_20px_50px_-10px_rgba(0,0,0,0.7)]"
          style={{ minWidth: 280 }}
        >
          <div className="p-2">
            <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted/70">
              Export {count} {count === 1 ? "transcript" : "transcripts"}
            </div>
            {EXPORT_FORMATS.map((o) => (
              <button
                key={o.f}
                type="button"
                onClick={() => downloadAll(o.f)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-[var(--overlay-1)]"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] font-mono text-[10px] font-bold uppercase text-accent">
                  .{o.f}
                </span>
                <span>
                  <span className="block font-medium">{o.f.toUpperCase()}</span>
                  <span className="block text-[11px] text-muted/70">{o.desc}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Move sub-menu */}
      {menu === "move" ? (
        <MoveMenu
          items={items}
          onDone={() => {
            setMenu(null);
            onClear();
            router.refresh();
          }}
        />
      ) : null}

      {/* Main bar */}
      <div className="flex items-center gap-1 rounded-2xl border border-border bg-surface p-2 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.8)]">
        {/* Summary */}
        <div className="flex items-center gap-3 pl-3 pr-4 py-1">
          <div className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-accent px-2 text-[13px] font-bold text-accent-foreground">
            {count}
          </div>
          <div className="flex flex-col">
            <span className="text-[12px] font-semibold">
              {count === 1 ? "1 transcript" : `${count} transcripts`}
            </span>
            <span className="text-[10px] font-mono text-muted/70">
              {formatDuration(totalDur)} total{folderLabel ? ` ${folderLabel}` : ""}
            </span>
          </div>
        </div>

        <span className="mx-1 h-8 w-px bg-border" />

        <BarBtn
          active={menu === "export"}
          onClick={() => setMenu(menu === "export" ? null : "export")}
          icon={<Download className="h-3.5 w-3.5" />}
          label="Export"
        />
        <BarBtn
          active={menu === "move"}
          onClick={() => setMenu(menu === "move" ? null : "move")}
          icon={<FolderInput className="h-3.5 w-3.5" />}
          label="Move"
        />
        {count === 1 ? (
          <BarBtn
            onClick={copyText}
            icon={<Copy className="h-3.5 w-3.5" />}
            label="Copy text"
          />
        ) : null}
        {count === 1 ? (
          <BarBtn
            onClick={() => {
              const t = items[0];
              const next = window.prompt("Rename transcript", t.title);
              if (!next || next === t.title) return;
              fetch(`/api/transcriptions/${t.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: next.trim() }),
              }).then(() => router.refresh());
            }}
            icon={<Pencil className="h-3.5 w-3.5" />}
            label="Rename"
          />
        ) : null}

        <span className="mx-1 h-8 w-px bg-border" />

        <BarBtn
          danger
          onClick={() => setConfirmDelete(true)}
          icon={<Trash2 className="h-3.5 w-3.5" />}
          label="Delete"
        />

        <span className="mx-1 h-8 w-px bg-border" />

        <button
          type="button"
          onClick={onSelectAll}
          className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-muted transition hover:text-foreground"
        >
          {allSelected ? "Deselect all" : "Select all"}
        </button>
        <button
          type="button"
          onClick={onClear}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-[var(--overlay-1)] hover:text-foreground"
          aria-label="Clear selection"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Delete confirm modal */}
      <Modal
        open={confirmDelete}
        onClose={() => !pending && setConfirmDelete(false)}
        labelledBy="bulk-delete-title"
      >
        <ModalHeader
          id="bulk-delete-title"
          tone="danger"
          icon={<Trash2 className="h-5 w-5" />}
          title={`Delete ${count} ${count === 1 ? "transcript" : "transcripts"}?`}
          description="This permanently removes the audio files and transcripts. This action can't be undone."
          onClose={() => !pending && setConfirmDelete(false)}
        />
        <ModalBody>
          <div className="h-2" />
        </ModalBody>
        <ModalFooter>
          <ModalButton
            variant="ghost"
            onClick={() => setConfirmDelete(false)}
            disabled={pending}
          >
            Cancel
          </ModalButton>
          <ModalButton variant="danger" onClick={doDelete} disabled={pending}>
            {pending ? "Deleting…" : "Delete"}
          </ModalButton>
        </ModalFooter>
      </Modal>
    </div>
  );
}
