"use client";

import { useMemo } from "react";
import { exportSegments } from "@/lib/exporters";
import type { ExportFormat, ExportOptions } from "@/lib/exporters";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary } from "@/lib/big-summary";

function DocxPdfSchematic({ format, title, summary }: {
  format: "docx" | "pdf";
  title: string;
  summary: BigSummary | null;
}) {
  return (
    <div className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-4 font-mono text-[11px] text-muted/70">
      <div className="mb-3 border-b border-[var(--overlay-2)] pb-3">
        <div className="mb-1 text-[13px] font-bold text-foreground/80">{title || "Transcript"}</div>
        <div className="text-[10px]">
          {format === "docx" ? "Microsoft Word Document (.docx)" : "Print-ready PDF report (.pdf)"}
        </div>
      </div>
      {summary ? (
        <div className="mb-3">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/50">TL;DR</div>
          <div className="line-clamp-2 text-[11px] text-foreground/60">{summary.tldr}</div>
        </div>
      ) : null}
      <div>
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/50">Transcript</div>
        <div className="space-y-1">
          {[78, 62, 91, 45].map((w, i) => (
            <div key={i} className="h-2 rounded-sm bg-muted/15" style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
      <div className="mt-3 text-center text-[10px] text-muted/40">
        Binary format — preview not available
      </div>
    </div>
  );
}

export function ExportPreview({
  format,
  opts,
  segments,
  chapters,
  highlights,
  summary,
  title,
}: {
  format: ExportFormat;
  opts: ExportOptions;
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  summary: BigSummary | null;
  title: string;
}) {
  const previewText = useMemo(() => {
    if (format === "docx" || format === "pdf") return null;
    if (segments.length === 0) return null;
    try {
      return exportSegments(segments.slice(0, 10), format, {
        opts,
        chapters,
        highlights,
        summary,
        title,
      });
    } catch {
      return null;
    }
  }, [format, opts, segments, chapters, highlights, summary, title]);

  if (segments.length === 0) {
    return (
      <div className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-4 text-center text-xs text-muted/60">
        No transcript segments — preview unavailable
      </div>
    );
  }

  if (format === "docx" || format === "pdf") {
    return (
      <DocxPdfSchematic format={format} title={title} summary={summary} />
    );
  }

  return (
    <div>
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted/60">
        Preview
      </p>
      <pre className="max-h-52 overflow-y-auto rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-3 font-mono text-[11px] leading-relaxed text-foreground/70 whitespace-pre-wrap break-words">
        {previewText ?? "No preview available"}
      </pre>
    </div>
  );
}
