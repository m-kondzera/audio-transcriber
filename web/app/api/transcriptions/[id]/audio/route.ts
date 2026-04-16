import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t || !t.audioPath) return new Response("not found", { status: 404 });

  try {
    const s = await stat(t.audioPath);
    const stream = Readable.toWeb(createReadStream(t.audioPath)) as unknown as ReadableStream;
    return new Response(stream, {
      headers: {
        "Content-Type": "audio/wav",
        "Content-Length": String(s.size),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch {
    return new Response("audio unavailable", { status: 404 });
  }
}
