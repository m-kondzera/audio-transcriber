// Server-only export rendering shared by the single-export and bundle
// routes (kept out of lib/exporters.ts, which client components import —
// docx/pdf renderers must not reach the client bundle).
import type { Transcript } from "@prisma/client";
import {
  exportSegments,
  type ExportFormat,
  type ExportOptions,
} from "@/lib/exporters";
import { exportToDocx } from "./docx";
import { exportToPdf } from "./pdf";
import type { Segment } from "@/lib/segments";
import { parseChapters, parseHighlights } from "@/lib/insights";
import { parseBigSummary } from "@/lib/big-summary";

export function safeExportName(title: string, fallback = "transcript"): string {
  return title.replace(/[^a-z0-9\-_.]+/gi, "_").slice(0, 80) || fallback;
}

// Render one transcript into the requested format, parsing the stored
// insight columns along the way.
export async function renderExport(
  t: Transcript,
  segments: Segment[],
  fmt: ExportFormat,
  opts: ExportOptions,
): Promise<Buffer | string> {
  const chapters = parseChapters(t.chapters);
  const highlights = parseHighlights(t.highlights);
  const summary = parseBigSummary(t.summaryJson);
  if (fmt === "docx") {
    return exportToDocx({ transcript: t, segments, chapters, highlights, summary, opts });
  }
  if (fmt === "pdf") {
    return exportToPdf({ transcript: t, segments, chapters, highlights, summary, opts });
  }
  return exportSegments(segments, fmt, {
    title: t.title,
    language: t.language,
    opts,
    chapters,
    highlights,
    summary,
  });
}
