"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function RenameTitle({
  id,
  initialTitle,
}: {
  id: string;
  initialTitle: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);

  useEffect(() => setTitle(initialTitle), [initialTitle]);

  const save = async () => {
    const next = title.trim();
    if (!next || next === initialTitle) {
      setTitle(initialTitle);
      return;
    }
    await fetch(`/api/transcriptions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: next }),
    });
    router.refresh();
  };

  return (
    <input
      value={title}
      onChange={(e) => setTitle(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setTitle(initialTitle);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className="truncate rounded bg-transparent text-[15px] font-semibold tracking-tight outline-none transition hover:bg-surface focus:bg-surface"
    />
  );
}
