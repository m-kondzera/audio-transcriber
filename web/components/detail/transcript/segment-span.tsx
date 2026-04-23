"use client";

import { Check, Copy, Play, X } from "lucide-react";
import type { MouseEvent } from "react";
import { formatDuration } from "@/lib/format";
import { renderWithMatches } from "./segment-helpers";
import { useCopyFeedback } from "../use-copy-feedback";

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
  const { copy, status: copyStatus } = useCopyFeedback();
  const CopyIcon = copyStatus === "copied" ? Check : copyStatus === "failed" ? X : Copy;
  const copyBg =
    copyStatus === "copied"
      ? "color-mix(in srgb, var(--accent) 22%, var(--surface-2))"
      : copyStatus === "failed"
      ? "color-mix(in srgb, var(--danger) 22%, var(--surface-2))"
      : "color-mix(in srgb, var(--surface-2) 90%, transparent)";
  const copyColor =
    copyStatus === "copied"
      ? "var(--accent)"
      : copyStatus === "failed"
      ? "var(--danger)"
      : "var(--muted)";
  const copyTitle =
    copyStatus === "copied" ? "Copied" : copyStatus === "failed" ? "Copy failed" : "Copy";
  const copyActive = copyStatus !== "idle";
  const handleCopyClick = (e: MouseEvent) => {
    e.stopPropagation();
    copy(text);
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
          <Play size={8} style={{ visibility: isActive ? "visible" : "hidden" }} />
          {formatDuration(start)}
          <span
            aria-hidden
            className="ml-0.5 inline-block h-2 w-2 rounded-full motion-safe:animate-pulse"
            style={{
              background: "var(--accent)",
              visibility: isActive ? "visible" : "hidden",
            }}
          />
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={handleCopyClick}
          aria-label={copyTitle === "Copy" ? "Copy segment text" : copyTitle}
          title={copyTitle}
          className={
            "absolute left-full top-1/2 -translate-y-1/2 ml-1 h-5 w-5 flex items-center justify-center rounded cursor-pointer transition-all " +
            (copyActive
              ? "opacity-100 pointer-events-auto"
              : "opacity-0 pointer-events-none group-hover/seg:opacity-100 group-hover/seg:pointer-events-auto")
          }
          style={{ background: copyBg, color: copyColor }}
        >
          <CopyIcon size={10} />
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
