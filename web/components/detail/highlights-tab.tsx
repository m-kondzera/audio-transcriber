"use client";

import { type JSX } from "react";
import { Loader2, Play, RefreshCcw, Star } from "lucide-react";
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
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div
            className="h-14 w-14 rounded-2xl flex items-center justify-center mb-4"
            style={{
              background: "var(--surface)",
              border: "1px dashed var(--border)",
              color: "var(--muted)",
            }}
          >
            <Star size={20} />
          </div>
          <div className="text-[18px] font-semibold tracking-tight" style={{ color: "var(--fg)" }}>
            No highlights yet
          </div>
          <div className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
            Click <span style={{ color: "var(--accent)" }}>Regenerate</span> to let the summarizer pick standout quotes.
          </div>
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
