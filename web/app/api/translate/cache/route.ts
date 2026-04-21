import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function DELETE(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const url = new URL(req.url);
  const transcriptId = url.searchParams.get("transcriptId");
  const targetLang = url.searchParams.get("targetLang") ?? "en";
  if (!transcriptId) return NextResponse.json({ error: "transcriptId" }, { status: 400 });

  const t = await prisma.transcript.findFirst({
    where: { id: transcriptId, userId: user.id },
    select: { id: true },
  });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });

  await prisma.translation.deleteMany({
    where: { transcriptId: t.id, targetLang },
  });
  return NextResponse.json({ ok: true });
}
