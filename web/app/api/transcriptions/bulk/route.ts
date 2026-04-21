import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteTranscriptObjects } from "@/lib/storage";

export const runtime = "nodejs";

export async function DELETE(): Promise<Response> {
  const user = await getCurrentUser();

  const list = await prisma.transcript.findMany({
    where: { userId: user.id },
    select: { id: true, sourcePath: true, audioPath: true },
  });

  const errors: string[] = [];
  for (const t of list) {
    try {
      await deleteTranscriptObjects({ sourcePath: t.sourcePath, audioPath: t.audioPath });
    } catch (e) {
      errors.push(t.id);
      console.error(`[bulk-delete] storage cleanup failed for ${t.id}`, e);
    }
  }

  const del = await prisma.transcript.deleteMany({ where: { userId: user.id } });

  return NextResponse.json({ count: del.count, errors });
}
