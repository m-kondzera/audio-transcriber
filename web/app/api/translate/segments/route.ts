import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseSegments } from "@/lib/segments";
import { API_AUTH_HEADERS, API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";

type Body = { transcriptId: string; targetLang?: string; provider?: string };

export async function POST(req: Request): Promise<Response> {
  const user = await getCurrentUser();
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return new Response("invalid body", { status: 400 });
  }
  const { transcriptId, targetLang = "en", provider = "llm" } = body;

  const t = await prisma.transcript.findFirst({
    where: { id: transcriptId, userId: user.id },
    select: {
      id: true,
      segments: true,
      language: true,
    },
  });
  if (!t) return new Response("not found", { status: 404 });

  const cached = await prisma.translation.findUnique({
    where: {
      transcriptId_targetLang_provider: {
        transcriptId: t.id,
        targetLang,
        provider,
      },
    },
  });

  if (cached) {
    return sseSingle({
      type: "done",
      cache: true,
      row: serialize(cached),
    });
  }

  const segments = parseSegments(t.segments).map((s, i) => ({
    id: i,
    text: s.text,
    start: s.start,
    end: s.end,
  }));

  const upstream = await fetch(`${API_BASE_URL}/translate/segments`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...API_AUTH_HEADERS },
    body: JSON.stringify({
      transcript_id: t.id,
      target_lang: targetLang,
      source_lang: t.language ?? "multi",
      provider,
      segments,
    }),
  });

  if (!upstream.ok || !upstream.body) {
    return new Response(
      sseLine({ type: "error", fatal: true, message: `upstream_${upstream.status}` }),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let bufferText = "";
  let resultPayload: { segments: unknown } | null = null;
  let clientGone = false;

  const safeWrite = async (data: Uint8Array) => {
    if (clientGone) return;
    try {
      await writer.write(data);
    } catch {
      clientGone = true;
    }
  };

  (async () => {
    const reader = upstream.body!.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bufferText += decoder.decode(value, { stream: true });
        const chunks = bufferText.split("\n\n");
        bufferText = chunks.pop() ?? "";
        for (const c of chunks) {
          const line = c.replace(/^data:\s*/, "").trim();
          if (!line) continue;
          try {
            const obj = JSON.parse(line) as Record<string, unknown>;
            if (obj.type === "result" && Array.isArray(obj.segments)) {
              resultPayload = { segments: obj.segments };
            }
          } catch {}
          await safeWrite(encoder.encode(`data: ${line}\n\n`));
        }
      }

      if (resultPayload) {
        await prisma.translation.upsert({
          where: {
            transcriptId_targetLang_provider: {
              transcriptId: t.id,
              targetLang,
              provider,
            },
          },
          create: {
            transcriptId: t.id,
            targetLang,
            provider,
            sourceLang: t.language ?? "multi",
            segmentsJson: resultPayload.segments as object,
          },
          update: {
            sourceLang: t.language ?? "multi",
            segmentsJson: resultPayload.segments as object,
          },
        });
      }
    } finally {
      await writer.close().catch(() => {});
    }
  })().catch(() => {
    // Client aborted mid-stream or upstream errored — already handled above.
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}

function sseLine(obj: unknown): string {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

function sseSingle(obj: unknown): Response {
  return new Response(sseLine(obj), {
    headers: { "Content-Type": "text/event-stream" },
  });
}

function serialize(t: {
  segmentsJson: unknown;
  tldrShort: string | null;
  tldrLong: string | null;
  keyPointTitles: unknown;
  sourceLang: string;
  targetLang: string;
  provider: string;
}) {
  return {
    segments: t.segmentsJson,
    tldrShort: t.tldrShort,
    tldrLong: t.tldrLong,
    keyPointTitles: t.keyPointTitles,
    sourceLang: t.sourceLang,
    targetLang: t.targetLang,
    provider: t.provider,
  };
}
