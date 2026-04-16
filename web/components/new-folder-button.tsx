"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

export function NewFolderButton() {
  const router = useRouter();
  const [pending, start] = useTransition();

  const onClick = () => {
    const name = window.prompt("Folder name?");
    if (!name || !name.trim()) return;
    start(async () => {
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      if (res.ok) router.refresh();
    });
  };

  return (
    <button
      onClick={onClick}
      disabled={pending}
      className="flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted transition hover:border-foreground/20 hover:text-foreground"
      aria-label="New folder"
    >
      <Plus className="h-3.5 w-3.5" />
    </button>
  );
}
