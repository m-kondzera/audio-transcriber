"use client";

import { useState } from "react";
import { formatDuration } from "@/lib/format";

export function KeyPointCard({
  point,
  index,
  onJump,
}: {
  point: { title: string; detail: string; time: number };
  index: number;
  onJump: (sec: number) => void;
}) {
  const [open, setOpen] = useState(true);

  return (
    <div
      className="overflow-hidden rounded-xl transition"
      style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}
    >
      <div className="flex items-start gap-4 p-4">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex min-w-0 flex-1 items-start gap-4 text-left"
        >
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md font-mono text-[12px] font-bold"
            style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--accent)" }}
          >
            {String(index + 1).padStart(2, "0")}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3">
              <h3 className="text-[15px] font-semibold leading-tight">{point.title}</h3>
            </div>
            {open && (
              <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: "var(--muted)" }}>
                {point.detail}
              </p>
            )}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onJump(point.time)}
          className="shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition"
          style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--accent)" }}
        >
          <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="5,3 19,12 5,21" />
          </svg>
          {formatDuration(point.time)}
        </button>
      </div>
    </div>
  );
}
