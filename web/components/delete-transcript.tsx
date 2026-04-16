"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function DeleteTranscriptButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  async function onDelete(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("Delete this transcript?")) return;
    start(async () => {
      const res = await fetch(`/api/transcriptions/${id}`, { method: "DELETE" });
      if (res.ok) router.refresh();
    });
  }

  return (
    <button
      onClick={onDelete}
      disabled={pending}
      aria-label="Delete transcript"
      className="flex h-7 w-7 items-center justify-center rounded-md border border-border bg-background text-muted transition hover:border-danger hover:text-danger"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}
