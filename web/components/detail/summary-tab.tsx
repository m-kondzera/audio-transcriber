"use client";
import { Loader2, Sparkles } from "lucide-react";

export function SummaryTab({
  summary, state, onRegenerate,
}: {
  summary: string | null;
  state: "idle" | "loading" | "error";
  onRegenerate: () => void;
}) {
  if (state === "loading") {
    return (
      <div className="mx-auto max-w-[70ch] px-6 py-12 text-sm text-muted">
        <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
        Generating summary…
      </div>
    );
  }
  if (!summary) {
    return (
      <div className="mx-auto flex max-w-[70ch] items-center justify-between gap-3 px-6 py-12 text-sm text-muted">
        <span>No summary yet.</span>
        <button
          type="button"
          onClick={onRegenerate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent/10 px-3 py-1.5 text-[12px] font-semibold text-accent hover:bg-accent/15"
        >
          <Sparkles className="h-3 w-3" /> Generate summary
        </button>
      </div>
    );
  }
  return (
    <p className="mx-auto max-w-[70ch] whitespace-pre-wrap px-6 py-8 text-[15px] leading-[1.75] text-foreground/90">
      {summary}
    </p>
  );
}
