"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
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
  primary,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  active?: boolean;
  primary?: boolean;
  onClick?: () => void;
}) {
  const baseClass =
    "h-8 flex items-center gap-1.5 rounded-lg text-[12px] font-medium px-2.5 transition-colors";

  if (primary) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={baseClass}
        style={{
          background: "var(--accent)",
          color: "var(--accent-fg)",
          boxShadow:
            "0 1px 0 color-mix(in srgb, white 30%, transparent) inset, 0 6px 14px -6px color-mix(in srgb, var(--accent) 55%, transparent)",
        }}
      >
        {icon}
        <span className="hidden md:inline">{label}</span>
      </button>
    );
  }

  if (danger) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={baseClass + " hover:bg-[var(--surface-2)]"}
        style={{
          background: "var(--surface-2)",
          border: "1px solid var(--border)",
          color: "var(--danger, #ef4444)",
        }}
      >
        {icon}
        <span className="hidden md:inline">{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={baseClass + " hover:bg-[var(--surface-2)]"}
      style={{
        background: active ? "var(--accent)" : "var(--surface-2)",
        border: "1px solid var(--border)",
        color: active ? "var(--accent-fg)" : "var(--fg)",
      }}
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
  onExport,
}: {
  items: LibraryTranscript[];
  onClear: () => void;
  onSelectAll: () => void;
  allSelected: boolean;
  folderNames: Record<string, string>;
  onExport: () => void;
}) {
  const [menu, setMenu] = useState<null | "move">(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const count = items.length;
  const visible = count > 0;
  const totalDur = items.reduce((s, t) => s + (t.durationSec ?? 0), 0);
  const barRef = useRef<HTMLDivElement | null>(null);
  const copiedTimer = useRef<number | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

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

  // Esc clears selection
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClear(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClear]);

  const copyText = async () => {
    const joined = items
      .map((t) => `# ${t.title}\n\n${t.text ?? ""}`)
      .join("\n\n---\n\n");
    try {
      await navigator.clipboard.writeText(joined);
      setCopied(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  useEffect(
    () => () => {
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!renameOpen) return;
    const id = window.requestAnimationFrame(() => {
      const el = renameInputRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    });
    return () => window.cancelAnimationFrame(id);
  }, [renameOpen]);

  const doRename = () => {
    const t = items[0];
    if (!t) return;
    const next = renameDraft.trim();
    if (!next || next === t.title) return;
    startTransition(async () => {
      await fetch(`/api/transcriptions/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: next }),
      });
      setRenameOpen(false);
      router.refresh();
    });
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
      <div
        className="flex items-center gap-2 px-3 py-2 rounded-xl modal-in"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          boxShadow: "0 20px 60px -10px rgba(0,0,0,0.5)",
        }}
      >
        {/* Summary */}
        <div className="flex items-center gap-3 pr-2 py-1">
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
          primary
          onClick={onExport}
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
            active={copied}
            icon={
              copied ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )
            }
            label={copied ? "Copied" : "Copy text"}
          />
        ) : null}
        {count === 1 ? (
          <BarBtn
            onClick={() => {
              setRenameDraft(items[0].title);
              setRenameOpen(true);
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
          onClick={allSelected ? onClear : onSelectAll}
          className="h-8 flex items-center rounded-lg px-2.5 text-[11px] font-medium transition-colors hover:bg-[var(--surface-2)]"
          style={{ color: "var(--fg)" }}
        >
          {allSelected ? "Deselect all" : "Select all"}
        </button>
        <button
          type="button"
          onClick={onClear}
          className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--surface-2)]"
          style={{ color: "var(--fg)" }}
          aria-label="Clear selection"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Rename modal */}
      {count === 1 ? (
        <Modal
          open={renameOpen}
          onClose={() => !pending && setRenameOpen(false)}
          labelledBy="bulk-rename-title"
        >
          <ModalHeader
            id="bulk-rename-title"
            icon={<Pencil className="h-5 w-5" />}
            title="Rename transcript"
            onClose={() => !pending && setRenameOpen(false)}
          />
          <ModalBody>
            <input
              ref={renameInputRef}
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  doRename();
                }
              }}
              disabled={pending}
              className="w-full rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-3 py-2 text-sm outline-none transition focus:border-accent/50 focus:ring-2 focus:ring-accent/20 disabled:opacity-60"
            />
          </ModalBody>
          <ModalFooter>
            <ModalButton
              variant="ghost"
              onClick={() => setRenameOpen(false)}
              disabled={pending}
            >
              Cancel
            </ModalButton>
            <ModalButton
              variant="accent"
              onClick={doRename}
              disabled={
                pending ||
                !renameDraft.trim() ||
                renameDraft.trim() === items[0]?.title
              }
            >
              {pending ? "Saving…" : "Save"}
            </ModalButton>
          </ModalFooter>
        </Modal>
      ) : null}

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
