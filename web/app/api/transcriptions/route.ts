import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { audioKey } from "@/lib/r2";
import { API_AUTH_HEADERS, API_BASE_URL } from "@/lib/config";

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
  sourceKey?: string;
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

  if (body.sourceType === "upload" && !body.sourceKey) {
    return NextResponse.json(
      { error: "sourceKey required for upload" },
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
      sourcePath: body.sourceType === "upload" ? body.sourceKey : null,
      // audioPath is assigned lazily once the pipeline produces the normalized
      // WAV. Pre-compute the canonical key so downstream playback can presign
      // it without extra round-trips.
      audioPath: "",
      language: body.language ?? "multi",
      translate: !!body.translate,
      diarize: !!body.diarize,
      asrModel,
      requestedAsrModel: asrModel,
      status: "pending",
    },
  });

  // Now that we have the transcript id, stamp the canonical audio key.
  await prisma.transcript.update({
    where: { id: t.id },
    data: { audioPath: audioKey(t.id) },
  });

  // Fire-and-forget enqueue. The FastAPI sweeper (30s) is the authoritative
  // trigger; this HTTP call just makes the fast path responsive.
  fetch(`${API_BASE_URL}/transcribe/enqueue`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...API_AUTH_HEADERS },
    body: JSON.stringify({ id: t.id }),
    signal: AbortSignal.timeout(2000),
  }).catch((e) => {
    console.warn("[transcriptions] enqueue failed; sweep will recover", e);
  });

  return NextResponse.json({ id: t.id });
}
