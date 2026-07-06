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
    select: { id: true, status: true, requestedAsrModel: true },
  });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (t.status !== "failed") {
    return NextResponse.json({ error: "not in failed state" }, { status: 409 });
  }

  await prisma.transcript.update({
    where: { id },
    data: {
      status: "pending",
      error: null,
      progress: 0,
      stage: null,
      asrModel: t.requestedAsrModel,
      asrFallback: false,
    },
  });

  fetch(`${API_BASE_URL}/transcribe/enqueue`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...API_AUTH_HEADERS },
    body: JSON.stringify({ id }),
    signal: AbortSignal.timeout(2000),
  }).catch((e) => {
    console.warn("[retry] enqueue failed; sweep will recover", e);
  });

  return NextResponse.json({ ok: true });
}
