import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { newSourceKey } from "@/lib/storage";
import { UploadTooLargeError, writeStreamToKey } from "@/lib/storage-fs";

export const runtime = "nodejs";

// Hard cap on upload size (S-4). Default 1 GiB; override via env.
const UPLOAD_MAX_BYTES = Number(process.env.UPLOAD_MAX_BYTES ?? 1_073_741_824);

export async function POST(req: Request): Promise<Response> {
  await getCurrentUser();

  const rawName = req.headers.get("x-filename");
  let filename = "";
  try {
    filename = rawName ? decodeURIComponent(rawName) : "";
  } catch {
    // malformed encoding → fall through to the 400 below
  }
  if (!filename) {
    return NextResponse.json({ error: "x-filename header is required" }, { status: 400 });
  }
  if (!req.body) {
    return NextResponse.json({ error: "file body is required" }, { status: 400 });
  }
  // Fast reject on the declared size; the streaming cap below is authoritative.
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > UPLOAD_MAX_BYTES) {
    return NextResponse.json({ error: "file too large" }, { status: 413 });
  }

  const { id, key, ext } = newSourceKey(filename);
  try {
    await writeStreamToKey(key, req.body, UPLOAD_MAX_BYTES);
  } catch (err) {
    if (err instanceof UploadTooLargeError) {
      return NextResponse.json({ error: "file too large" }, { status: 413 });
    }
    throw err;
  }

  return NextResponse.json({
    sourceId: id,
    sourceKey: key,
    sourceName: filename,
    extension: ext,
  });
}
