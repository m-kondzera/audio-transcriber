import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { API_AUTH_HEADERS, API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function POST(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;

  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    select: { id: true, sourceType: true, sourceUrl: true },
  });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (t.sourceType !== "youtube" || !t.sourceUrl) {
    return NextResponse.json(
      { error: "restore is only supported for YouTube transcripts" },
      { status: 400 },
    );
  }

  const upstream = await fetch(`${API_BASE_URL}/audio/restore`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...API_AUTH_HEADERS },
    body: JSON.stringify({ transcript_id: t.id, youtube_url: t.sourceUrl }),
  });

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "restore failed");
    return NextResponse.json(
      { error: detail.slice(0, 500) },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true });
}
