import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  const folders = await prisma.folder.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { transcripts: true } } },
  });
  return NextResponse.json({ folders });
}

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const { name } = (await req.json()) as { name?: string };
  const n = (name ?? "").trim();
  if (!n) return NextResponse.json({ error: "name required" }, { status: 400 });
  const folder = await prisma.folder.create({ data: { userId: user.id, name: n } });
  return NextResponse.json({ folder });
}
