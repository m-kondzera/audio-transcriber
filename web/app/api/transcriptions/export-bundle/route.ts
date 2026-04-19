import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  contentTypeFor, exportSegments, fileExtFor, parseExportOptions,
  type ExportFormat,
} from "@/lib/exporters";
import { exportToDocx } from "@/lib/exporters/docx";
import { exportToPdf } from "@/lib/exporters/pdf";
import { parseSegments } from "@/lib/segments";
import { parseChapters, parseHighlights } from "@/lib/insights";
import { parseBigSummary } from "@/lib/big-summary";
import { zipStream } from "@/lib/exporters/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  ids: string[];
  format: ExportFormat;
  opts?: Record<string, boolean>;
};

const FORMATS: ReadonlySet<ExportFormat> = new Set([
  "txt", "srt", "vtt", "json", "docx", "pdf",
]);

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const body = (await req.json()) as Body;
  if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > 50) {
    return NextResponse.json({ error: "ids invalid (1..50)" }, { status: 400 });
  }
  if (!FORMATS.has(body.format)) {
    return NextResponse.json({ error: "unsupported format" }, { status: 400 });
  }

  const opts = parseExportOptions(
    body.opts ? Buffer.from(JSON.stringify(body.opts)).toString("base64") : null,
  );

  const rows = await prisma.transcript.findMany({
    where: { id: { in: body.ids }, userId: user.id },
  });
  if (rows.length === 0) {
    return NextResponse.json({ error: "no transcripts" }, { status: 404 });
  }

  const fmt = body.format;
  async function* entries() {
    for (const t of rows) {
      const safeName =
        t.title.replace(/[^a-z0-9\-_.]+/gi, "_").slice(0, 80) || t.id;
      const segments = parseSegments(t.segments);
      const chapters = parseChapters(t.chapters);
      const highlights = parseHighlights(t.highlights);
      const summary = parseBigSummary(t.summaryJson);

      let body: Buffer | string;
      if (fmt === "docx") {
        body = await exportToDocx({ transcript: t, segments, chapters, highlights, summary, opts });
      } else if (fmt === "pdf") {
        body = await exportToPdf({ transcript: t, segments, chapters, highlights, summary, opts });
      } else {
        body = exportSegments(segments, fmt, {
          title: t.title, language: t.language,
          opts, chapters, highlights, summary,
        });
      }
      yield { name: `${safeName}.${fileExtFor(fmt)}`, body };
    }
  }

  const stream = zipStream(entries());
  return new Response(stream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="scribe-export.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
