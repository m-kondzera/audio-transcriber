// web/components/detail/summary/key-point-card.tsx
"use client";

import { Play } from "lucide-react";
import { formatDuration } from "@/lib/format";
import type { KeyPoint } from "@/lib/big-summary";

export function KeyPointCard({
  k,
  index,
  translated,
  translatedTitle,
  onSeek,
}: {
  k: KeyPoint;
  index: number;
  translated: boolean;
  translatedTitle?: string;
  onSeek: (sec: number) => void;
}) {
  const n = String(index + 1).padStart(2, "0");
  const showTitle = translated && translatedTitle ? translatedTitle : k.title;
  const showBilingual = translated && translatedTitle && translatedTitle !== k.title;
  return (
    <div
      className="group flex gap-4 p-4 rounded-xl transition-all"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <div
        className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg font-mono text-[11px] font-bold"
        style={{
          background: "color-mix(in srgb, var(--accent) 12%, transparent)",
          color: "var(--accent)",
        }}
      >
        {n}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="font-semibold text-[14px]" style={{ color: "var(--fg)" }}>
            {showTitle}
          </span>
          {showBilingual ? (
            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
              · {k.title}
            </span>
          ) : null}
        </div>
        <p className="text-[13px] leading-relaxed" style={{ color: "var(--muted)" }}>
          {k.detail}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onSeek(k.time)}
        className="shrink-0 self-start h-7 px-2 flex items-center gap-1 rounded-md text-[11px] font-mono tabular-nums opacity-60 group-hover:opacity-100 transition-opacity"
        style={{ background: "var(--surface-2)", color: "var(--accent)" }}
        aria-label={`Jump to ${formatDuration(k.time)}`}
      >
        <Play size={10} />
        {formatDuration(k.time)}
      </button>
    </div>
  );
}
