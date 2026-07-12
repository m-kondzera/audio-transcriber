import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { deleteTranscriptObjects } from "@/lib/storage";
import { Prisma } from "@prisma/client";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;
  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    include: {
      translations: {
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!t) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ transcript: t });
}

type PatchBody = {
  title?: string;
  folderId?: string | null;
  segments?: unknown;
  text?: string;
  actionsState?: Record<string, boolean>;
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
  if (body.folderId !== undefined) {
    // S-3: verify the target folder belongs to the user (null = clear folder).
    if (body.folderId !== null) {
      const folder = await prisma.folder.findFirst({
        where: { id: body.folderId, userId: user.id },
        select: { id: true },
      });
      if (!folder) {
        return NextResponse.json({ error: "folder not found" }, { status: 404 });
      }
    }
    data.folderId = body.folderId;
  }
  if (body.segments !== undefined) data.segments = JSON.stringify(body.segments);
  if (typeof body.text === "string") data.text = body.text;
  if (body.actionsState !== undefined) {
    if (!isValidActionsState(body.actionsState)) {
      return NextResponse.json({ error: "invalid actionsState" }, { status: 400 });
    }
    data.actionsState = body.actionsState as Prisma.InputJsonValue;
  }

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

  await deleteTranscriptObjects({ sourcePath: t.sourcePath, audioPath: t.audioPath });
  await prisma.transcript.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

function isValidActionsState(v: unknown): v is Record<string, boolean> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (!/^\d+$/.test(k)) return false;
    if (typeof val !== "boolean") return false;
  }
  return true;
}
