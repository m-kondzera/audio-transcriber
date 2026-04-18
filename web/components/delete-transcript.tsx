"use client";

import { Trash2, AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Modal,
  ModalBody,
  ModalButton,
  ModalFooter,
  ModalHeader,
} from "./ui/modal";

export function DeleteTranscriptButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);

  const openModal = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(true);
  };

  const close = () => {
    if (!pending) setOpen(false);
  };

  const confirm = () => {
    start(async () => {
      const res = await fetch(`/api/transcriptions/${id}`, { method: "DELETE" });
      if (res.ok) {
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <>
      <button
        onClick={openModal}
        disabled={pending}
        aria-label="Delete transcript"
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-danger/80 transition-all duration-300 hover:bg-danger/10 hover:text-danger active:scale-95 border border-transparent hover:border-danger/20"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Delete
      </button>

      <Modal open={open} onClose={close} labelledBy="delete-transcript-title">
        <ModalHeader
          id="delete-transcript-title"
          tone="danger"
          icon={<AlertTriangle className="h-5 w-5" />}
          title="Delete transcript?"
          description="This permanently removes the audio file and its transcript. This action can't be undone."
          onClose={close}
        />
        <ModalBody>
          <div className="h-2" />
        </ModalBody>
        <ModalFooter>
          <ModalButton variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </ModalButton>
          <ModalButton variant="danger" onClick={confirm} disabled={pending}>
            {pending ? "Deleting..." : "Delete"}
          </ModalButton>
        </ModalFooter>
      </Modal>
    </>
  );
}
