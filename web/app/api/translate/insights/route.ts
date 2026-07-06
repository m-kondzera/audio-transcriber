import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseBigSummary } from "@/lib/big-summary";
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
    select: { id: true, summaryJson: true, language: true },
  });
  if (!t) return new Response("not found", { status: 404 });

  const summary = parseBigSummary(t.summaryJson);
  if (!summary) return new Response("no summary", { status: 409 });

  const cached = await prisma.translation.findUnique({
    where: {
      transcriptId_targetLang_provider: {
        transcriptId: t.id, targetLang, provider,
      },
    },
  });
  if (cached && cached.tldrShort) {
    return new Response(
      `data: ${JSON.stringify({ type: "done", cache: true, row: {
        tldrShort: cached.tldrShort,
        tldrLong: cached.tldrLong,
        keyPointTitles: cached.keyPointTitles,
      }})}\n\n`,
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }

  const keyPoints = summary.keyPoints.map((k, idx) => ({ idx, title: k.title }));

  const upstream = await fetch(`${API_BASE_URL}/translate/insights`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...API_AUTH_HEADERS },
    body: JSON.stringify({
      transcript_id: t.id,
      target_lang: targetLang,
      source_lang: t.language ?? "multi",
      provider,
      tldr: summary.tldr,
      tldr_long: summary.tldrLong ?? null,
      key_points: keyPoints,
    }),
  });

  if (!upstream.ok || !upstream.body) {
    return new Response(
      `data: ${JSON.stringify({ type: "error", fatal: true, message: `upstream_${upstream.status}` })}\n\n`,
      { headers: { "Content-Type": "text/event-stream" } },
    );
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let bufferText = "";
  let resultPayload: {
    tldr: string; tldr_long: string | null; key_point_titles: { idx: number; title: string }[];
  } | null = null;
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
            if (obj.type === "result") {
              resultPayload = {
                tldr: String(obj.tldr ?? ""),
                tldr_long: (obj.tldr_long as string | null) ?? null,
                key_point_titles: (obj.key_point_titles as { idx: number; title: string }[]) ?? [],
              };
            }
          } catch {}
          await safeWrite(encoder.encode(`data: ${line}\n\n`));
        }
      }

      if (resultPayload) {
        const titles: Record<number, string> = {};
        for (const k of resultPayload.key_point_titles) titles[k.idx] = k.title;
        await prisma.translation.upsert({
          where: {
            transcriptId_targetLang_provider: {
              transcriptId: t.id, targetLang, provider,
            },
          },
          create: {
            transcriptId: t.id,
            targetLang,
            provider,
            sourceLang: t.language ?? "multi",
            segmentsJson: cached?.segmentsJson ?? [],
            tldrShort: resultPayload.tldr,
            tldrLong: resultPayload.tldr_long,
            keyPointTitles: titles,
          },
          update: {
            tldrShort: resultPayload.tldr,
            tldrLong: resultPayload.tldr_long,
            keyPointTitles: titles,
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
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" },
  });
}
