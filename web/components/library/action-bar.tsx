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
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors duration-150 ease-out hover:bg-[color-mix(in_srgb,var(--fg)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--accent)_35%,transparent)]"
        >
          <FolderInput className="h-3.5 w-3.5 text-muted" />
          <span>No folder</span>
        </button>
        {folders.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => move(f.id)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors duration-150 ease-out hover:bg-[color-mix(in_srgb,var(--fg)_8%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--accent)_35%,transparent)]"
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
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  active?: boolean;
  primary?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  const baseClass =
    "h-8 flex items-center gap-1.5 rounded-lg text-[12px] font-medium px-2.5 " +
    "transition-[background-color,border-color,box-shadow,color,transform] duration-150 ease-out " +
    "active:scale-[0.97] " +
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--accent)_35%,transparent)] " +
    "disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100";

  if (primary) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        title={label}
        className={
          baseClass +
          " bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-[var(--accent-fg)] " +
          "shadow-[0_1px_0_color-mix(in_srgb,white_30%,transparent)_inset,0_6px_14px_-6px_color-mix(in_srgb,var(--accent)_55%,transparent)] " +
          "hover:shadow-[0_1px_0_color-mix(in_srgb,white_30%,transparent)_inset,0_8px_18px_-6px_color-mix(in_srgb,var(--accent)_65%,transparent)] " +
          "active:shadow-[0_1px_0_color-mix(in_srgb,white_20%,transparent)_inset,0_2px_6px_-4px_color-mix(in_srgb,var(--accent)_50%,transparent)] " +
          "disabled:hover:bg-[var(--accent)]"
        }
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
        disabled={disabled}
        aria-label={label}
        title={label}
        className={
          baseClass +
          " border bg-[var(--surface-2)] text-[var(--danger)] " +
          "border-[var(--border)] " +
          "hover:bg-[color-mix(in_srgb,var(--danger)_14%,var(--surface-2))] " +
          "hover:border-[color-mix(in_srgb,var(--danger)_45%,var(--border))] " +
          "active:bg-[color-mix(in_srgb,var(--danger)_22%,var(--surface-2))] " +
          "active:border-[color-mix(in_srgb,var(--danger)_60%,var(--border))] " +
          "disabled:hover:bg-[var(--surface-2)] disabled:hover:border-[var(--border)]"
        }
      >
        {icon}
        <span className="hidden md:inline">{label}</span>
      </button>
    );
  }

  if (active) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        title={label}
        aria-pressed
        className={
          baseClass +
          " border bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-[var(--accent-fg)] " +
          "border-[color-mix(in_srgb,var(--accent-strong)_70%,transparent)] " +
          "hover:border-[var(--accent-strong)] " +
          "disabled:hover:bg-[var(--accent)]"
        }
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
      disabled={disabled}
      aria-label={label}
      title={label}
      className={
        baseClass +
        " border bg-[var(--surface-2)] text-[var(--fg)] " +
        "border-[var(--border)] " +
        "hover:bg-[color-mix(in_srgb,var(--fg)_8%,var(--surface-2))] " +
        "hover:border-[color-mix(in_srgb,var(--fg)_16%,var(--border))] " +
        "disabled:hover:bg-[var(--surface-2)] disabled:hover:border-[var(--border)]"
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
          disabled={pending}
          onClick={onExport}
          icon={<Download className="h-3.5 w-3.5" />}
          label="Export"
        />
        <BarBtn
          active={menu === "move"}
          disabled={pending}
          onClick={() => setMenu(menu === "move" ? null : "move")}
          icon={<FolderInput className="h-3.5 w-3.5" />}
          label="Move"
        />
        {count === 1 ? (
          <BarBtn
            onClick={copyText}
            active={copied}
            disabled={pending}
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
            disabled={pending}
            icon={<Pencil className="h-3.5 w-3.5" />}
            label="Rename"
          />
        ) : null}

        <span className="mx-1 h-8 w-px bg-border" />

        <BarBtn
          danger
          disabled={pending}
          onClick={() => setConfirmDelete(true)}
          icon={<Trash2 className="h-3.5 w-3.5" />}
          label="Delete"
        />

        <span className="mx-1 h-8 w-px bg-border" />

        <button
          type="button"
          onClick={allSelected ? onClear : onSelectAll}
          className="h-8 flex items-center rounded-lg px-2.5 text-[11px] font-medium transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] hover:bg-[color-mix(in_srgb,var(--fg)_8%,var(--surface-2))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--accent)_35%,transparent)]"
          style={{ color: "var(--fg)" }}
        >
          {allSelected ? "Deselect all" : "Select all"}
        </button>
        <button
          type="button"
          onClick={onClear}
          className="flex h-8 w-8 items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97] hover:bg-[color-mix(in_srgb,var(--fg)_8%,var(--surface-2))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--accent)_35%,transparent)]"
          style={{ color: "var(--fg)" }}
          aria-label="Clear selection"
          title="Clear selection (Esc)"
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
