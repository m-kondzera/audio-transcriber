// web/components/library/transcript-card.tsx
"use client";

import Link from "next/link";
import { Play } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "./status-badge";
import { MiniWaveform, seedFromId } from "./mini-waveform";
import { formatDuration, formatNumber, stageLabel } from "@/lib/format";

export type LibraryTranscript = {
  id: string;
  title: string;
  text?: string | null;
  status: string;
  progress?: number;
  stage?: string | null;
  language: string | null;
  durationSec: number | null;
  folderId: string | null;
  createdAt: string | Date;
};

export function TranscriptCard({
  item,
  bulkMode,
  selected,
  onToggle,
}: {
  item: LibraryTranscript;
  bulkMode: boolean;
  selected: boolean;
  onToggle: (id: string) => void;
}) {
  const seed = seedFromId(item.id);
  const dur = item.durationSec ? formatDuration(item.durationSec) : "—";
  const words = item.text ? item.text.trim().split(/\s+/).length : 0;
  const langTag = (item.language || "—").toUpperCase();

  return (
    <Link
      href={`/t/${item.id}`}
      onClick={(e) => {
        if (bulkMode) { e.preventDefault(); onToggle(item.id); }
      }}
      className="group text-left rounded-xl transition-all hover:-translate-y-0.5 hover:shadow-lg overflow-hidden flex flex-col"
      style={{
        background: "var(--surface)",
        border: selected
          ? "1px solid color-mix(in srgb, var(--accent) 55%, transparent)"
          : "1px solid var(--border)",
      }}
    >
      <div
        className="relative flex items-center justify-center"
        style={{
          height: 96,
          background: "color-mix(in srgb, var(--accent) 5%, var(--surface-2))",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div className="absolute inset-0 flex items-center px-5">
          <MiniWaveform seed={seed} height={56} bars={64} fillMode />
        </div>
        <div
          className="absolute left-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full flex items-center justify-center transition-transform group-hover:scale-110"
          style={{
            background: "var(--accent)",
            color: "var(--accent-fg)",
            boxShadow:
              "0 4px 12px -2px color-mix(in srgb, var(--accent) 50%, transparent)",
          }}
        >
          <Play size={12} strokeWidth={2.5} style={{ marginLeft: 1 }} />
        </div>
        <div
          className="absolute right-3 bottom-3 font-mono text-[10.5px] tabular-nums px-1.5 py-0.5 rounded"
          style={{
            background: "color-mix(in srgb, var(--bg) 70%, transparent)",
            color: "var(--fg)",
            backdropFilter: "blur(4px)",
          }}
        >
          {dur}
        </div>
        {bulkMode ? (
          <Checkbox
            checked={selected}
            onChange={() => onToggle(item.id)}
            onClick={(e) => e.stopPropagation()}
            ariaLabel={`Select ${item.title}`}
            className="absolute top-2 right-2"
          />
        ) : null}
      </div>

      <div className="p-4 flex flex-col gap-2 flex-1">
        <div className="flex items-center gap-2">
          <StatusBadge status={item.status} />
          <span
            className="ml-auto text-[10.5px] font-mono"
            style={{ color: "var(--muted)" }}
          >
            {langTag}
          </span>
        </div>
        {item.status === "processing" ? (
          <div
            className="h-1 w-full overflow-hidden rounded-full"
            style={{ background: "var(--surface-2)" }}
          >
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${Math.max(2, Math.min(100, item.progress ?? 0))}%`,
                background: "var(--accent)",
              }}
            />
          </div>
        ) : null}
        {item.status === "processing" ? (
          <div
            className="flex justify-between font-mono text-[10px]"
            style={{ color: "var(--muted)" }}
          >
            <span className="truncate">{stageLabel(item.stage)}…</span>
            <span className="tabular-nums">{Math.round(item.progress ?? 0)}%</span>
          </div>
        ) : null}
        <div
          className="font-medium text-[14px] truncate"
          style={{ color: "var(--fg)" }}
        >
          {item.title}
        </div>
        <div
          className="mt-auto flex items-center gap-2 text-[11px]"
          style={{ color: "var(--muted)" }}
        >
          <span>{formatNumber(words)} words</span>
        </div>
      </div>
    </Link>
  );
}
