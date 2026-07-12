import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  fileExtFor, parseExportOptions,
  type ExportFormat,
} from "@/lib/exporters";
import { renderExport, safeExportName } from "@/lib/exporters/render";
import { parseSegments } from "@/lib/segments";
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
      const segments = parseSegments(t.segments);
      const body = await renderExport(t, segments, fmt, opts);
      yield { name: `${safeExportName(t.title, t.id)}.${fileExtFor(fmt)}`, body };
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
