"use client";

import { type JSX } from "react";
import { Loader2, Play, RefreshCcw, List } from "lucide-react";
import type { Chapter } from "@/lib/insights";
import { formatDuration } from "@/lib/format";

export function ChaptersTab({
  chapters,
  currentTime,
  onJump,
  onRegenerate,
  state,
}: {
  chapters: Chapter[];
  currentTime: number;
  onJump: (sec: number) => void;
  onRegenerate: () => void;
  state: "idle" | "loading" | "error";
}): JSX.Element {
  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--muted)]">
          {chapters.length > 0 ? `${chapters.length} chapters` : "Chapters"}
        </p>
        <button
          onClick={onRegenerate}
          disabled={state === "loading"}
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-[var(--muted)] hover:bg-[var(--overlay-1)] hover:text-[var(--foreground)] disabled:opacity-50"
          aria-label="Regenerate chapters"
        >
          {state === "loading" ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCcw className="h-3 w-3" />
          )}
          Regenerate
        </button>
      </div>

      {/* Loading state (no data yet) */}
      {state === "loading" && chapters.length === 0 && (
        <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Generating chapters…
        </div>
      )}

      {/* Error state */}
      {state === "error" && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          Could not generate chapters. Try regenerating.
        </div>
      )}

      {/* Empty state */}
      {state !== "loading" && state !== "error" && chapters.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div
            className="h-14 w-14 rounded-2xl flex items-center justify-center mb-4"
            style={{
              background: "var(--surface)",
              border: "1px dashed var(--border)",
              color: "var(--muted)",
            }}
          >
            <List size={20} />
          </div>
          <div className="text-[18px] font-semibold tracking-tight" style={{ color: "var(--fg)" }}>
            No chapters yet
          </div>
          <div className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
            Click <span style={{ color: "var(--accent)" }}>Regenerate</span> to let the summarizer pick them.
          </div>
        </div>
      )}

      {/* Chapter list */}
      {chapters.length > 0 && (
        <div className="flex flex-col gap-2">
          {chapters.map((ch, i) => {
            const active = currentTime >= ch.start && currentTime < ch.end;
            const dur = ch.end - ch.start;
            return (
              <button
                key={i}
                onClick={() => onJump(ch.start)}
                className={[
                  "group flex items-center gap-4 rounded-xl p-4 text-left transition",
                  active
                    ? "bg-[rgba(0,226,142,0.06)] border border-[rgba(0,226,142,0.4)]"
                    : "bg-[var(--overlay-1)] border border-[var(--overlay-2)] hover:border-[var(--border)]",
                ].join(" ")}
              >
                {/* Number badge */}
                <div
                  className={[
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] font-mono text-[13px] font-bold bg-[var(--surface)]",
                    active ? "text-[var(--accent)]" : "text-[var(--muted)]",
                  ].join(" ")}
                >
                  {String(i + 1).padStart(2, "0")}
                </div>

                {/* Title + timestamps */}
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold">{ch.title}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[var(--muted-2)]">
                    {formatDuration(ch.start)}–{formatDuration(ch.end)} ·{" "}
                    {formatDuration(dur)}
                  </div>
                </div>

                {/* Play icon */}
                <Play
                  size={14}
                  className={
                    active
                      ? "text-[var(--accent)]"
                      : "text-[var(--muted-2)] group-hover:text-[var(--foreground)]"
                  }
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
