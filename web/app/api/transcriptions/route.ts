import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { API_AUTH_HEADERS, API_BASE_URL } from "@/lib/config";
import { DEFAULT_MODEL_ID } from "@/lib/asr-catalog";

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

// Uploads must reference a key our own upload route generated — this is a
// filesystem path downstream, so shape-validate it (defense in depth on top
// of resolveKey containment).
const SOURCE_KEY_RE =
  /^source\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,10}$/;

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  const body = (await req.json()) as CreateBody;

  if (
    body.sourceType === "upload" &&
    (!body.sourceKey || !SOURCE_KEY_RE.test(body.sourceKey))
  ) {
    return NextResponse.json(
      { error: "valid sourceKey required for upload" },
      { status: 400 },
    );
  }
  if (body.sourceType === "youtube" && !body.sourceUrl) {
    return NextResponse.json(
      { error: "sourceUrl required for youtube" },
      { status: 400 },
    );
  }

  // S-3: folderId is client-supplied — verify the folder belongs to the user
  // before writing it.
  if (body.folderId) {
    const folder = await prisma.folder.findFirst({
      where: { id: body.folderId, userId: user.id },
      select: { id: true },
    });
    if (!folder) {
      return NextResponse.json({ error: "folder not found" }, { status: 404 });
    }
  }

  const title =
    body.title?.trim() ||
    body.sourceName?.replace(/\.[^.]+$/, "") ||
    (body.sourceType === "youtube" ? "YouTube transcript" : "Untitled transcript");

  const asrModel = body.asrModel ?? DEFAULT_MODEL_ID;
  const t = await prisma.transcript.create({
    data: {
      userId: user.id,
      folderId: body.folderId ?? null,
      title,
      sourceType: body.sourceType,
      sourceUrl: body.sourceUrl ?? null,
      sourceName: body.sourceName ?? null,
      sourcePath: body.sourceType === "upload" ? body.sourceKey : null,
      // Stamped by the api only after the WAV actually lands in storage (C-6).
      audioPath: "",
      language: body.language ?? "multi",
      translate: !!body.translate,
      diarize: !!body.diarize,
      asrModel,
      requestedAsrModel: asrModel,
      status: "pending",
    },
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
