import { NextResponse } from "next/server";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ensureStorage, newSourcePath } from "@/lib/storage";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  await getCurrentUser(); // ensures User row exists
  await ensureStorage();

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  const { id, path, ext } = newSourcePath(file.name);
  const readable = Readable.fromWeb(file.stream() as unknown as import("stream/web").ReadableStream);
  const writable = createWriteStream(path);
  await pipeline(readable, writable);

  return NextResponse.json({
    sourceId: id,
    sourcePath: path,
    sourceName: file.name,
    size: file.size,
    extension: ext,
  });
}
