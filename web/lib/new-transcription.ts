import type { AsrModelId } from "./asr-catalog";

export type NewTranscriptionRequest =
  | {
      mode: "upload";
      file: File;
      language: string;
      translate: boolean;
      diarize: boolean;
      asrModel: AsrModelId;
      folderId?: string | null;
    }
  | {
      mode: "youtube";
      url: string;
      language: string;
      translate: boolean;
      diarize: boolean;
      asrModel: AsrModelId;
      folderId?: string | null;
    };

export type NewTranscriptionResult = { id: string };

export async function startNewTranscription(
  req: NewTranscriptionRequest,
): Promise<NewTranscriptionResult> {
  let sourceKey: string | undefined;
  let sourceName: string | undefined;

  if (req.mode === "upload") {
    const { file } = req;
    const presign = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        size: file.size,
      }),
    });
    if (!presign.ok) throw new Error((await presign.text()) || "Upload failed");
    const {
      uploadUrl,
      sourceKey: key,
      sourceName: name,
      contentType,
    } = (await presign.json()) as {
      uploadUrl: string;
      sourceKey: string;
      sourceName: string;
      contentType: string;
    };
    const put = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: file,
    });
    if (!put.ok) throw new Error(`Upload to storage failed (${put.status})`);
    sourceKey = key;
    sourceName = name;
  }

  const create = await fetch("/api/transcriptions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sourceType: req.mode,
      sourceKey,
      sourceUrl: req.mode === "youtube" ? req.url : undefined,
      sourceName,
      title: sourceName?.replace(/\.[^.]+$/, "") || undefined,
      language: req.language,
      translate: req.translate,
      diarize: req.diarize,
      asrModel: req.asrModel,
      folderId: req.folderId ?? undefined,
    }),
  });
  if (!create.ok) throw new Error((await create.text()) || "Creation failed");
  const { id } = (await create.json()) as { id: string };
  return { id };
}
