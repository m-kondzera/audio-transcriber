// web/components/library/table-view.tsx
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Folder } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { StatusBadge } from "./status-badge";
import { MiniWaveform, seedFromId } from "./mini-waveform";
import type { LibraryTranscript } from "./transcript-card";
import { formatDuration, stageLabel } from "@/lib/format";
import { relativeTime } from "@/lib/format";

export function TableView({
  items,
  has,
  bulkMode,
  onToggle,
  folders,
}: {
  items: LibraryTranscript[];
  has: (id: string) => boolean;
  bulkMode: boolean;
  onToggle: (id: string) => void;
  folders: Record<string, string>;
}) {
  const router = useRouter();
  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <div
        className="grid items-center gap-6 px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
        style={{
          gridTemplateColumns: "1fr 150px 80px 80px 140px 100px 40px",
          color: "var(--muted)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div>Title</div>
        <div>Status</div>
        <div className="text-right">Lang</div>
        <div className="text-right">Dur</div>
        <div>Folder</div>
        <div className="text-right">Created</div>
        <div />
      </div>
      {items.map((r, i) => {
        const isLast = i === items.length - 1;
        const handleRowClick = () => {
          const sel = window.getSelection();
          if (sel && sel.toString().length > 0) return;
          if (bulkMode) {
            onToggle(r.id);
          } else {
            router.push(`/t/${r.id}`);
          }
        };
        return (
          <div
            key={r.id}
            onClick={handleRowClick}
            className="w-full grid items-center gap-6 px-5 py-3 text-[13px] transition-colors hover:bg-[var(--surface-2)] group cursor-pointer"
            style={{
              gridTemplateColumns: "1fr 150px 80px 80px 140px 100px 40px",
              borderBottom: isLast ? "none" : "1px solid var(--border)",
              color: "var(--fg)",
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              {bulkMode ? (
                <Checkbox
                  checked={has(r.id)}
                  onChange={() => onToggle(r.id)}
                  onClick={(e) => e.stopPropagation()}
                  ariaLabel={`Select ${r.title}`}
                />
              ) : null}
              <MiniWaveform seed={seedFromId(r.id)} />
              {bulkMode ? (
                <span className="truncate font-medium">{r.title}</span>
              ) : (
                <Link
                  href={`/t/${r.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="truncate font-medium hover:underline"
                >
                  {r.title}
                </Link>
              )}
            </div>
            <div className="min-w-0">
              {r.status === "processing" ? (
                <div className="flex flex-col gap-0.5" title={stageLabel(r.stage)}>
                <div className="flex items-center gap-1.5">
                  <div
                    className="h-0.5 flex-1 overflow-hidden rounded-full"
                    style={{ background: "var(--surface-2)" }}
                  >
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${Math.max(2, Math.min(100, r.progress ?? 0))}%`,
                        background: "var(--accent)",
                      }}
                    />
                  </div>
                  <span
                    className="font-mono text-[9.5px] tabular-nums"
                    style={{ color: "var(--muted)" }}
                  >
                    {Math.round(r.progress ?? 0)}%
                  </span>
                </div>
                  <span
                    className="truncate font-mono text-[9px]"
                    style={{ color: "var(--muted)" }}
                  >
                    {stageLabel(r.stage)}…
                  </span>
                </div>
              ) : (
                <StatusBadge status={r.status} />
              )}
            </div>
            <div
              className="text-right font-mono text-[11px]"
              style={{ color: "var(--muted)" }}
            >
              {r.language?.toUpperCase() ?? "—"}
            </div>
            <div
              className="text-right font-mono text-[11.5px] tabular-nums"
              style={{ color: "var(--muted)" }}
            >
              {r.durationSec ? formatDuration(r.durationSec) : "—"}
            </div>
            <div
              className="truncate"
              style={{ color: r.folderId ? "var(--fg)" : "var(--muted)" }}
            >
              {r.folderId ? (
                <Link
                  href={`/library?folderId=${r.folderId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 hover:underline"
                >
                  <Folder size={12} style={{ color: "var(--muted)" }} />
                  {folders[r.folderId] ?? "Folder"}
                </Link>
              ) : "—"}
            </div>
            <div
              className="text-right text-[12px]"
              style={{ color: "var(--muted)" }}
            >
              {relativeTime(r.createdAt)}
            </div>
            <Link
              href={`/t/${r.id}`}
              onClick={(e) => e.stopPropagation()}
              className="flex justify-end opacity-0 group-hover:opacity-100 transition-opacity"
              style={{ color: "var(--muted)" }}
              aria-label="Open"
            >
              <ChevronRight size={14} />
            </Link>
          </div>
        );
      })}
    </div>
  );
}
