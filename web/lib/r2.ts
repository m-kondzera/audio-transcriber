import {
  S3Client,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

export const R2_BUCKET = process.env.R2_BUCKET ?? "";

if (!accountId || !accessKeyId || !secretAccessKey || !R2_BUCKET) {
  // Defer the throw until first use so prisma generate / build steps don't
  // explode when env isn't fully populated.
  console.warn("[r2] missing R2 env vars; uploads will fail at runtime");
}

export const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: accessKeyId ?? "",
    secretAccessKey: secretAccessKey ?? "",
  },
});

export function sourceKey(id: string, ext: string): string {
  const cleanExt = ext.startsWith(".") ? ext : `.${ext}`;
  return `source/${id}${cleanExt}`;
}

export function audioKey(id: string): string {
  return `audio/${id}.wav`;
}

export async function presignPut(
  key: string,
  contentType: string,
  expiresIn = 900,
): Promise<string> {
  return getSignedUrl(
    r2,
    new PutObjectCommand({ Bucket: R2_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn },
  );
}

export async function presignGet(key: string, expiresIn = 3600): Promise<string> {
  return getSignedUrl(
    r2,
    new GetObjectCommand({ Bucket: R2_BUCKET, Key: key }),
    { expiresIn },
  );
}

export async function headObject(key: string): Promise<boolean> {
  try {
    await r2.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }));
    return true;
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    if (name === "NotFound" || name === "NoSuchKey") return false;
    throw err;
  }
}

export async function deleteObject(key: string | null | undefined): Promise<void> {
  if (!key) return;
  try {
    await r2.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: key }));
  } catch {
    // ignore — deletes are best-effort
  }
}
