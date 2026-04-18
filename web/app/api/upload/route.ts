import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { newSourceKey } from "@/lib/storage";
import { presignPut } from "@/lib/r2";

export const runtime = "nodejs";

type Body = { filename: string; contentType?: string; size?: number };

export async function POST(req: Request): Promise<Response> {
  await getCurrentUser();

  const body = (await req.json()) as Body;
  if (!body?.filename) {
    return NextResponse.json({ error: "filename is required" }, { status: 400 });
  }

  const { id, key, ext } = newSourceKey(body.filename);
  const contentType = body.contentType || "application/octet-stream";
  const uploadUrl = await presignPut(key, contentType);

  return NextResponse.json({
    sourceId: id,
    sourceKey: key,
    sourceName: body.filename,
    extension: ext,
    uploadUrl,
    contentType,
  });
}
