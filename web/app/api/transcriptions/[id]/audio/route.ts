import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { openObjectStream, parseRange, statObject } from "@/lib/storage-fs";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function missing(): Response {
  return NextResponse.json({ code: "AUDIO_MISSING" }, { status: 404 });
}

export async function GET(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    select: { audioPath: true },
  });
  if (!t || !t.audioPath) return missing();

  // statObject returns null for absent files AND for keys that fail the
  // containment check — both are "missing" from the client's perspective.
  const size = await statObject(t.audioPath);
  if (!size) return missing();

  const range = parseRange(req.headers.get("range"), size);
  if (range.kind === "unsatisfiable") {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${size}` },
    });
  }
  const start = range.kind === "partial" ? range.start : 0;
  const end = range.kind === "partial" ? range.end : size - 1;

  const headers: Record<string, string> = {
    // New rows store Ogg/Opus; rows from before the Phase 5 switch still
    // point at their .wav key.
    "Content-Type": t.audioPath.endsWith(".opus") ? "audio/ogg" : "audio/wav",
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Cache-Control": "private, no-store",
  };
  if (range.kind === "partial") {
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  return new Response(openObjectStream(t.audioPath, start, end), {
    status: range.kind === "partial" ? 206 : 200,
    headers,
  });
}
