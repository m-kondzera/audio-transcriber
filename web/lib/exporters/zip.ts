import archiver from "archiver";
import { Readable } from "node:stream";

export function zipStream(
  entries: AsyncIterable<{ name: string; body: Buffer | string }>,
): ReadableStream<Uint8Array> {
  const archive = archiver("zip", { zlib: { level: 6 } });
  const nodeStream = archive as unknown as Readable;

  // Kick off entry ingestion without awaiting.
  (async () => {
    try {
      for await (const e of entries) archive.append(e.body, { name: e.name });
      await archive.finalize();
    } catch (err) {
      archive.abort();
    }
  })();

  return Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
}
