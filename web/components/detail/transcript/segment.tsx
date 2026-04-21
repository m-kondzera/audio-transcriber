"use client";

import type { ReactNode } from "react";
import { Copy, Play } from "lucide-react";
import { formatDuration } from "@/lib/format";

type View = "original" | "translated" | "sidebyside";

function renderWithMatches(
  text: string,
  matches: Array<{ start: number; length: number; isActiveMatch: boolean }>,
): ReactNode {
  if (matches.length === 0) return text;
  const sorted = [...matches].sort((a, b) => a.start - b.start);
  const out: Array<string | ReactNode> = [];
  let cursor = 0;
  sorted.forEach((m, i) => {
    if (m.start > cursor) out.push(text.slice(cursor, m.start));
    const slice = text.slice(m.start, m.start + m.length);
    out.push(
      <mark
        key={i}
        style={{
          background: "rgba(0,226,142,0.25)",
          color: "inherit",
          borderRadius: "2px",
          padding: "0 1px",
          outline: m.isActiveMatch ? "1.5px solid var(--accent)" : "none",
          outlineOffset: "0px",
        }}
      >
        {slice}
      </mark>
    );
    cursor = m.start + m.length;
  });
  if (cursor < text.length) out.push(text.slice(cursor));
  return <>{out}</>;
}

export function TranscriptSegment({
  index,
  original,
  translated,
  translatedFailed,
  speaker,
  start,
  view,
  onSeek,
  isActive,
  matches,
}: {
  index: number;
  original: string;
  translated: string | null;
  translatedFailed: boolean;
  speaker: string | null;
  start: number;
  view: View;
  onSeek: (sec: number) => void;
  isActive: boolean;
  matches: Array<{ start: number; length: number; isActiveMatch: boolean }>;
}) {
  void index;
  const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); } catch {} };
  const handleRowClick = () => {
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) return;
    onSeek(start);
  };
  return (
    <div
      className={[
        "group flex gap-3 p-3 rounded-lg transition-colors cursor-pointer",
        isActive
          ? "bg-[rgba(0,226,142,0.06)] border border-[rgba(0,226,142,0.4)]"
          : "border border-transparent hover:bg-[var(--surface)]",
      ].join(" ")}
      onClick={handleRowClick}
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onSeek(start); }}
        className="shrink-0 font-mono text-[10.5px] tabular-nums h-6 px-2 flex items-center gap-1 rounded self-start transition-colors"
        style={{ background: "var(--surface-2)", color: "var(--accent)" }}
        aria-label={`Jump to ${formatDuration(start)}`}
      >
        <Play size={9} />
        {formatDuration(start)}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-0.5">
          {speaker ? (
            <span
              className="text-[10.5px] font-mono font-semibold"
              style={{ color: "var(--muted)" }}
            >
              {speaker}
            </span>
          ) : null}
        </div>

        {view === "original" ? (
          <p className="text-[14px] leading-[1.65]" style={{ color: "var(--fg)" }}>
            {renderWithMatches(original, matches)}
          </p>
        ) : null}

        {view === "translated" ? (
          <p
            className="text-[14px] leading-[1.65]"
            style={{
              color: translatedFailed ? "var(--muted)" : "var(--fg)",
              fontStyle: translatedFailed ? "italic" : "normal",
            }}
          >
            {translated ?? original}
          </p>
        ) : null}

        {view === "sidebyside" ? (
          <div className="grid grid-cols-2 gap-4">
            <p className="text-[13px] leading-[1.6]" style={{ color: "var(--fg)" }}>{original}</p>
            <p
              className="text-[13px] leading-[1.6] italic"
              style={{ color: translatedFailed ? "var(--danger)" : "var(--muted)" }}
            >
              {translated ?? (translatedFailed ? "Translation failed for this segment" : "—")}
            </p>
          </div>
        ) : null}
      </div>

      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            copy(view === "translated" ? (translated ?? original) : original);
          }}
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          title="Copy"
          aria-label="Copy segment"
        >
          <Copy size={11} />
        </button>
      </div>
    </div>
  );
}
