import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  contentTypeFor,
  fileExtFor,
  parseExportOptions,
  type ExportFormat,
} from "@/lib/exporters";
import { renderExport, safeExportName } from "@/lib/exporters/render";
import { parseSegments, type Segment } from "@/lib/segments";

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
  const opts = parseExportOptions(url.searchParams.get("opts"));

  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });

  const baseSegs = parseSegments(t.segments);

  let segments: Segment[] = baseSegs;
  if (content !== "original") {
    const translation = await prisma.translation.findUnique({
      where: {
        transcriptId_targetLang_provider: {
          transcriptId: t.id,
          targetLang: "en",
          provider: "llm",
        },
      },
    });
    if (!translation) {
      return NextResponse.json({ error: "no_translation" }, { status: 409 });
    }
    const translatedByIdx = Array.isArray(translation.segmentsJson)
      ? (translation.segmentsJson as { id: number; text: string; failed?: boolean }[])
      : [];
    const tMap = new Map<number, string>(translatedByIdx.map((s) => [s.id, s.text]));
    if (content === "translation") {
      segments = baseSegs.map((s, i) => ({ ...s, text: tMap.get(i) ?? s.text }));
    } else {
      segments = baseSegs.map((s, i) => {
        const tr = tMap.get(i);
        return { ...s, text: tr ? `${s.text}\n${tr}` : s.text };
      });
    }
  }

  const headers = {
    "Content-Type": contentTypeFor(fmt),
    "Content-Disposition": `attachment; filename="${safeExportName(t.title)}.${fileExtFor(fmt)}"`,
    "Cache-Control": "no-store",
  };

  const body = await renderExport(t, segments, fmt, opts);
  return new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers,
  });
}
