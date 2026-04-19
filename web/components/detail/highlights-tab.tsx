"use client";

import { type JSX } from "react";
import { Loader2, Play, RefreshCcw } from "lucide-react";
import type { Highlight } from "@/lib/insights";
import { formatDuration } from "@/lib/format";

export function HighlightsTab({
  highlights,
  onJump,
  onRegenerate,
  state,
}: {
  highlights: Highlight[];
  onJump: (sec: number) => void;
  onRegenerate: () => void;
  state: "idle" | "loading" | "error";
}): JSX.Element {
  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--muted)]">
          {highlights.length > 0 ? `${highlights.length} highlights` : "Highlights"}
        </p>
        <button
          onClick={onRegenerate}
          disabled={state === "loading"}
          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-[var(--muted)] hover:bg-[var(--overlay-1)] hover:text-[var(--foreground)] disabled:opacity-50"
          aria-label="Regenerate highlights"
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
      {state === "loading" && highlights.length === 0 && (
        <div className="flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Generating highlights…
        </div>
      )}

      {/* Error state */}
      {state === "error" && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          Could not generate highlights. Try regenerating.
        </div>
      )}

      {/* Empty state */}
      {state !== "loading" && state !== "error" && highlights.length === 0 && (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-[var(--muted)]">No highlights yet.</p>
          <button
            onClick={onRegenerate}
            className="rounded-lg bg-[var(--accent)]/10 px-4 py-2 text-sm font-medium text-[var(--accent)] hover:bg-[var(--accent)]/20"
          >
            Generate highlights
          </button>
        </div>
      )}

      {/* Highlight pull-quote cards */}
      {highlights.length > 0 && (
        <div className="flex flex-col gap-3">
          {highlights.map((h, i) => (
            <button
              key={i}
              onClick={() => onJump(h.start)}
              className="group rounded-xl border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-5 text-left transition hover:border-[var(--border)]"
            >
              {/* Pull-quote text */}
              <p className="text-[18px] font-medium italic leading-relaxed text-[var(--foreground)]">
                <span className="text-[24px] text-[var(--accent)]">&ldquo;</span>
                {h.text}
                <span className="text-[24px] text-[var(--accent)]">&rdquo;</span>
              </p>

              {/* Timestamp */}
              <div className="mt-3 flex items-center gap-2 font-mono text-[11px] font-semibold text-[var(--muted-2)]">
                <Play size={11} className="text-[var(--accent)]" />
                {formatDuration(h.start)}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
