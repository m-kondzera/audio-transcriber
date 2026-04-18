import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const folderId = url.searchParams.get("folderId") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;

  const rows = await prisma.transcript.findMany({
    where: {
      userId: user.id,
      ...(folderId ? { folderId } : {}),
      ...(status ? { status } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q } },
              { text: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      title: true,
      status: true,
      progress: true,
      stage: true,
      language: true,
      translate: true,
      diarize: true,
      sourceType: true,
      sourceName: true,
      durationSec: true,
      folderId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return NextResponse.json({ transcripts: rows });
}

type CreateBody = {
  title?: string;
  sourceType: "upload" | "youtube";
  sourcePath?: string;
  sourceUrl?: string;
  sourceName?: string;
  language?: string;
  translate?: boolean;
  diarize?: boolean;
  folderId?: string | null;
  asrModel?: string;
};

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const body = (await req.json()) as CreateBody;

  if (body.sourceType === "upload" && !body.sourcePath) {
    return NextResponse.json(
      { error: "sourcePath required for upload" },
      { status: 400 },
    );
  }
  if (body.sourceType === "youtube" && !body.sourceUrl) {
    return NextResponse.json(
      { error: "sourceUrl required for youtube" },
      { status: 400 },
    );
  }

  const title =
    body.title?.trim() ||
    body.sourceName?.replace(/\.[^.]+$/, "") ||
    (body.sourceType === "youtube" ? "YouTube transcript" : "Untitled transcript");

  const asrModel = body.asrModel ?? "parakeet-1.1b-rnnt-multilingual";
  const t = await prisma.transcript.create({
    data: {
      userId: user.id,
      folderId: body.folderId ?? null,
      title,
      sourceType: body.sourceType,
      sourceUrl: body.sourceUrl ?? null,
      sourceName: body.sourceName ?? null,
      sourcePath: body.sourceType === "upload" ? body.sourcePath : null,
      audioPath: body.sourcePath ?? "",
      language: body.language ?? "multi",
      translate: !!body.translate,
      diarize: !!body.diarize,
      asrModel,
      requestedAsrModel: asrModel,
      status: "pending",
    },
  });

  return NextResponse.json({ id: t.id });
}
