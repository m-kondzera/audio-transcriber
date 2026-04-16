import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { contentTypeFor, exportSegments, fileExtFor, type ExportFormat } from "@/lib/exporters";
import { parseSegments } from "@/lib/segments";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const FORMATS: ReadonlySet<ExportFormat> = new Set(["txt", "srt", "vtt", "json"]);

export async function GET(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const fmt = (url.searchParams.get("format") ?? "txt") as ExportFormat;
  if (!FORMATS.has(fmt)) {
    return NextResponse.json({ error: "unsupported format" }, { status: 400 });
  }

  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });

  const segments = parseSegments(t.segments);
  const body = exportSegments(segments, fmt, { title: t.title, language: t.language });
  const safeName = t.title.replace(/[^a-z0-9\-_.]+/gi, "_").slice(0, 80) || "transcript";

  return new Response(body, {
    headers: {
      "Content-Type": contentTypeFor(fmt),
      "Content-Disposition": `attachment; filename="${safeName}.${fileExtFor(fmt)}"`,
      "Cache-Control": "no-store",
    },
  });
}
