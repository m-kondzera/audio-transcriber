"use client";

import { Plus, FolderPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Modal,
  ModalBody,
  ModalButton,
  ModalFooter,
  ModalHeader,
} from "./ui/modal";

export function NewFolderButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  const close = () => {
    if (pending) return;
    setOpen(false);
    setName("");
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    start(async () => {
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (res.ok) {
        setOpen(false);
        setName("");
        router.refresh();
      }
    });
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        disabled={pending}
        className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted transition hover:border-foreground/20 hover:text-foreground"
        aria-label="New folder"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>

      <Modal open={open} onClose={close} labelledBy="new-folder-title">
        <form onSubmit={submit}>
          <ModalHeader
            id="new-folder-title"
            icon={<FolderPlus className="h-5 w-5" />}
            title="New folder"
            description="Group related transcripts together."
            onClose={close}
          />
          <ModalBody>
            <label
              htmlFor="folder-name"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted"
            >
              Name
            </label>
            <input
              id="folder-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              placeholder="e.g. Client interviews"
              className="w-full rounded-lg border border-border bg-[var(--overlay-3)] px-3 py-2.5 text-sm text-foreground outline-none transition placeholder:text-muted/60 focus:border-indigo-400/50 focus:ring-2 focus:ring-indigo-400/20"
            />
            <div className="h-3" />
          </ModalBody>
          <ModalFooter>
            <ModalButton
              type="button"
              variant="ghost"
              onClick={close}
              disabled={pending}
            >
              Cancel
            </ModalButton>
            <ModalButton
              type="submit"
              variant="accent"
              disabled={pending || !name.trim()}
            >
              {pending ? "Creating..." : "Create folder"}
            </ModalButton>
          </ModalFooter>
        </form>
      </Modal>
    </>
  );
}
