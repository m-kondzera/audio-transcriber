import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { presignGet } from "@/lib/r2";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t || !t.audioPath) return new Response("not found", { status: 404 });

  try {
    const url = await presignGet(t.audioPath);
    return NextResponse.redirect(url, 302);
  } catch {
    return new Response("audio unavailable", { status: 404 });
  }
}
