import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { removeIfExists } from "@/lib/storage";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
  });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ transcript: t });
}

type PatchBody = {
  title?: string;
  folderId?: string | null;
  segments?: unknown;
  text?: string;
  status?: string;
};

export async function PATCH(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const existing = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ error: "not found" }, { status: 404 });

  const body = (await req.json()) as PatchBody;
  const data: Record<string, unknown> = {};
  if (typeof body.title === "string") data.title = body.title.trim() || "Untitled";
  if (body.folderId !== undefined) data.folderId = body.folderId;
  if (body.segments !== undefined) data.segments = JSON.stringify(body.segments);
  if (typeof body.text === "string") data.text = body.text;
  if (typeof body.status === "string") data.status = body.status;

  const updated = await prisma.transcript.update({ where: { id }, data });
  return NextResponse.json({ transcript: updated });
}

export async function DELETE(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
  });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });

  await removeIfExists(t.audioPath);
  if (t.sourcePath && t.sourcePath !== t.audioPath) {
    await removeIfExists(t.sourcePath);
  }
  await prisma.transcript.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
