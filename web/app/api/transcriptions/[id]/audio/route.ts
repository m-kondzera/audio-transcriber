import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { headObject, presignGet } from "@/lib/r2";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function missing(): Response {
  return NextResponse.json({ code: "AUDIO_MISSING" }, { status: 404 });
}

export async function GET(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t || !t.audioPath) return missing();

  // HEAD the object so the frontend can distinguish "truly missing" from
  // "transient presign error". Without this, the pipeline's non-fatal WAV
  // upload failure leaves the DB claiming an audioPath that doesn't exist
  // in R2, and WaveSurfer silently fails to become ready.
  try {
    const exists = await headObject(t.audioPath);
    if (!exists) return missing();
    const url = await presignGet(t.audioPath);
    return NextResponse.redirect(url, 302);
  } catch {
    return missing();
  }
}
