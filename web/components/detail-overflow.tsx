"use client";

import {
  AlertTriangle,
  Copy,
  Layers,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Modal,
  ModalBody,
  ModalButton,
  ModalFooter,
  ModalHeader,
} from "./ui/modal";

export function DetailOverflow({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const copyText = async () => {
    try {
      const res = await fetch(`/api/transcriptions/${id}/export?format=txt`);
      if (!res.ok) return;
      const text = await res.text();
      await navigator.clipboard.writeText(text);
    } catch {}
    setOpen(false);
  };

  const regenerate = async () => {
    setOpen(false);
    await Promise.all(
      (["summary", "chapters", "highlights"] as const).map((kind) =>
        fetch(`/api/transcriptions/${id}/insights`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind }),
        }).catch(() => {}),
      ),
    );
    router.refresh();
  };

  const doDelete = () => {
    startTransition(async () => {
      const res = await fetch(`/api/transcriptions/${id}`, { method: "DELETE" });
      if (res.ok) {
        setConfirmDelete(false);
        router.push("/library");
      }
    });
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="More actions"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-muted transition hover:border-foreground/20 hover:text-foreground"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-30 mt-1 w-56 overflow-hidden rounded-xl border border-border bg-surface shadow-[0_20px_50px_-10px_rgba(0,0,0,0.6)]">
          <OverflowItem
            icon={<Copy className="h-3.5 w-3.5 text-muted" />}
            label="Copy full text"
            onClick={copyText}
          />
          <OverflowItem
            icon={<Layers className="h-3.5 w-3.5 text-muted" />}
            label="Regenerate insights"
            onClick={regenerate}
          />
          <div className="my-1 h-px bg-border" />
          <OverflowItem
            danger
            icon={<Trash2 className="h-3.5 w-3.5" />}
            label="Delete transcript"
            onClick={() => {
              setOpen(false);
              setConfirmDelete(true);
            }}
          />
        </div>
      ) : null}

      <Modal
        open={confirmDelete}
        onClose={() => !pending && setConfirmDelete(false)}
        labelledBy="detail-delete-title"
      >
        <ModalHeader
          id="detail-delete-title"
          tone="danger"
          icon={<AlertTriangle className="h-5 w-5" />}
          title="Delete transcript?"
          description="This permanently removes the audio file and its transcript. This action can't be undone."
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
            {pending ? "Deleting..." : "Delete"}
          </ModalButton>
        </ModalFooter>
      </Modal>
    </div>
  );
}

function OverflowItem({
  icon,
  label,
  danger,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  danger?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] transition hover:bg-[var(--overlay-1)] " +
        (danger ? "text-danger" : "text-foreground")
      }
    >
      {icon}
      {label}
    </button>
  );
}
