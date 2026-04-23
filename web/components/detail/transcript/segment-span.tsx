"use client";

import { Copy, Play } from "lucide-react";
import type { MouseEvent } from "react";
import { formatDuration } from "@/lib/format";
import { renderWithMatches } from "./segment-helpers";

export function SegmentSpan({
  index,
  start,
  text,
  matches,
  translatedFailed,
  isActive,
  onSeek,
  registerRef,
}: {
  index: number;
  start: number;
  text: string;
  matches: Array<{ start: number; length: number; isActiveMatch: boolean }>;
  translatedFailed: boolean;
  isActive: boolean;
  onSeek: (sec: number) => void;
  registerRef: (index: number, el: HTMLElement | null) => void;
}) {
  const handleSpanClick = () => {
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) return;
    onSeek(start);
  };
  const handleChipClick = (e: MouseEvent) => {
    e.stopPropagation();
    onSeek(start);
  };
  const handleCopyClick = async (e: MouseEvent) => {
    e.stopPropagation();
    try { await navigator.clipboard.writeText(text); } catch {}
  };

  return (
    <span
      ref={(el) => { registerRef(index, el); }}
      onClick={handleSpanClick}
      data-segment-index={index}
      className={[
        "seg-span group/seg cursor-pointer rounded-md transition-colors",
        isActive
          ? "bg-[color-mix(in_srgb,var(--accent)_28%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_38%,transparent)]"
          : "hover:bg-[color-mix(in_srgb,var(--surface-2)_60%,transparent)]",
      ].join(" ")}
      style={{
        padding: "1px 4px",
        WebkitBoxDecorationBreak: "clone",
        boxDecorationBreak: "clone",
      } as React.CSSProperties}
    >
      <span className="relative inline-block align-baseline mr-1">
        <button
          type="button"
          onClick={handleChipClick}
          aria-label={`Jump to ${formatDuration(start)}`}
          className="font-mono text-[10.5px] tabular-nums h-5 px-1.5 inline-flex items-center gap-1 rounded transition-colors"
          style={{
            background: isActive
              ? "color-mix(in srgb, var(--accent) 22%, var(--surface-2))"
              : "var(--surface-2)",
            color: isActive ? "var(--accent)" : "var(--muted)",
            boxShadow: isActive
              ? "0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent)"
              : undefined,
          }}
        >
          <Play
            size={8}
            className="opacity-0 group-hover/seg:opacity-100 transition-opacity"
            style={isActive ? { opacity: 1 } : undefined}
          />
          {formatDuration(start)}
          {isActive ? (
            <span
              aria-hidden
              className="ml-0.5 inline-block h-2 w-2 rounded-full motion-safe:animate-pulse"
              style={{ background: "var(--accent)" }}
            />
          ) : null}
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={handleCopyClick}
          aria-label="Copy segment text"
          title="Copy"
          className="absolute left-full top-1/2 -translate-y-1/2 ml-1 h-5 w-5 flex items-center justify-center rounded opacity-0 pointer-events-none transition-opacity group-hover/seg:opacity-100 group-hover/seg:pointer-events-auto"
          style={{ background: "var(--surface-2)", color: "var(--muted)" }}
        >
          <Copy size={10} />
        </button>
      </span>
      {"​"}
      <span
        style={{
          color: translatedFailed ? "var(--muted)" : "inherit",
          fontStyle: translatedFailed ? "italic" : "normal",
        }}
      >
        {renderWithMatches(text, matches)}
      </span>
      {" "}
    </span>
  );
}
