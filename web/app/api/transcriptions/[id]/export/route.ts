import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  contentTypeFor,
  exportSegments,
  fileExtFor,
  parseExportOptions,
  type ExportFormat,
} from "@/lib/exporters";
import { exportToDocx } from "@/lib/exporters/docx";
import { exportToPdf } from "@/lib/exporters/pdf";
import { parseSegments } from "@/lib/segments";
import { parseChapters, parseHighlights } from "@/lib/insights";
import { parseBigSummary } from "@/lib/big-summary";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const FORMATS: ReadonlySet<ExportFormat> = new Set([
  "txt", "srt", "vtt", "md", "json", "docx", "pdf",
]);

export async function GET(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const fmt = (url.searchParams.get("format") ?? "txt") as ExportFormat;
  if (!FORMATS.has(fmt)) {
    return NextResponse.json({ error: "unsupported format" }, { status: 400 });
  }
  const content = (url.searchParams.get("content") as "original" | "translation" | "both") ?? "original";
  if (content !== "original") {
    return NextResponse.json({ error: "no_translation" }, { status: 409 });
  }
  const opts = parseExportOptions(url.searchParams.get("opts"));

  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });

  const segments = parseSegments(t.segments);
  const chapters = parseChapters(t.chapters);
  const highlights = parseHighlights(t.highlights);
  const summary = parseBigSummary(t.summaryJson);

  const safeName =
    t.title.replace(/[^a-z0-9\-_.]+/gi, "_").slice(0, 80) || "transcript";
  const headers = {
    "Content-Type": contentTypeFor(fmt),
    "Content-Disposition": `attachment; filename="${safeName}.${fileExtFor(fmt)}"`,
    "Cache-Control": "no-store",
  };

  if (fmt === "docx") {
    const buf = await exportToDocx({ transcript: t, segments, chapters, highlights, summary, opts });
    return new Response(new Uint8Array(buf), { headers });
  }
  if (fmt === "pdf") {
    const buf = await exportToPdf({ transcript: t, segments, chapters, highlights, summary, opts });
    return new Response(new Uint8Array(buf), { headers });
  }

  const body = exportSegments(segments, fmt, {
    title: t.title,
    language: t.language,
    opts,
    chapters,
    highlights,
    summary,
  });
  return new Response(body, { headers });
}
