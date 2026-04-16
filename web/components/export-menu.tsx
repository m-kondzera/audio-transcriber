"use client";

import { useState } from "react";
import { Download } from "lucide-react";

const FORMATS = ["txt", "srt", "vtt", "json"] as const;

export function ExportMenu({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium transition hover:border-foreground/20"
      >
        <Download className="h-4 w-4" />
        Export
      </button>
      {open ? (
        <div
          onMouseLeave={() => setOpen(false)}
          className="absolute right-0 z-20 mt-2 w-32 overflow-hidden rounded-lg border border-border bg-surface shadow-lg"
        >
          {FORMATS.map((f) => (
            <a
              key={f}
              href={`/api/transcriptions/${id}/export?format=${f}`}
              onClick={() => setOpen(false)}
              className="block px-3 py-2 text-sm uppercase tracking-wide transition hover:bg-background"
            >
              .{f}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
