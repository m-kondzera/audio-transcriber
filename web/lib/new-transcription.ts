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
    const up = await fetch("/api/upload", {
      method: "POST",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-Filename": encodeURIComponent(file.name),
      },
      body: file,
    });
    if (up.status === 413) throw new Error("File is too large");
    if (!up.ok) throw new Error((await up.text()) || "Upload failed");
    const { sourceKey: key, sourceName: name } = (await up.json()) as {
      sourceKey: string;
      sourceName: string;
    };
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
