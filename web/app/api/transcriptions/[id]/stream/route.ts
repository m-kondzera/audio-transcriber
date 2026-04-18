import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { API_BASE_URL, AUDIO_DIR } from "@/lib/config";
import { join } from "node:path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

type InsightKind = "summary" | "chapters" | "highlights";
type InsightEvent =
  | { type: "insight"; kind: InsightKind; status: "start" }
  | { type: "insight"; kind: InsightKind; status: "done"; data: unknown }
  | { type: "insight"; kind: InsightKind; status: "error"; message: string };

type PipelineEvent =
  | { type: "progress"; stage: string; pct: number; chunk?: number; chunks?: number }
  | {
      type: "result";
      language: string | null;
      duration_sec: number;
      segments: unknown[];
      text: string;
      diarization_available: boolean | null;
      asr_model: string;
    }
  | { type: "asr_fallback"; from: string; to: string; reason: string; detail?: string }
  | InsightEvent
  | { type: "done" }
  | { type: "error"; message: string };

/**
 * Open an SSE to the FastAPI backend, forward every event to the browser,
 * and persist progress/segments into Prisma as they arrive so a page
 * refresh shows current state.
 */
export async function GET(_req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;

  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t) return new Response("not found", { status: 404 });

  // Idempotent reopen: if the pipeline already produced a result, don't re-run.
  // A prior client disconnect can have left status="failed" even though the
  // transcript persisted successfully — recover it here.
  const hasResult = !!t.text && !!t.segments;
  if (t.status === "done" || hasResult) {
    if (t.status !== "done") {
      await prisma.transcript.update({
        where: { id },
        data: { status: "done", progress: 100, stage: "done", error: null },
      });
    }
    return new Response(`data: ${JSON.stringify({ type: "done" })}\n\n`, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  // Kick off processing. Reset asrModel to the user's original selection and
  // clear asrFallback so a retry after a prior fallback starts fresh (if it
  // falls back again the event handler below will set both again).
  await prisma.transcript.update({
    where: { id },
    data: {
      status: "processing",
      progress: 0,
      stage: "starting",
      error: null,
      asrModel: t.requestedAsrModel,
      asrFallback: false,
    },
  });

  const backendUrl =
    t.sourceType === "youtube"
      ? `${API_BASE_URL}/transcribe/youtube`
      : `${API_BASE_URL}/transcribe/run`;

  const backendBody =
    t.sourceType === "youtube"
      ? {
          url: t.sourceUrl ?? "",
          transcript_id: t.id,
          language: t.language ?? "multi",
          translate: t.translate,
          diarize: t.diarize,
          asr_model: t.requestedAsrModel,
        }
      : {
          transcript_id: t.id,
          source_path: t.sourcePath ?? t.audioPath,
          language: t.language ?? "multi",
          translate: t.translate,
          diarize: t.diarize,
          asr_model: t.requestedAsrModel,
        };

  const upstream = await fetch(backendUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(backendBody),
  });

  if (!upstream.ok || !upstream.body) {
    const err = await upstream.text().catch(() => "backend error");
    await prisma.transcript.update({
      where: { id },
      data: { status: "failed", error: err.slice(0, 500) },
    });
    return new Response(`data: ${JSON.stringify({ type: "error", message: err })}\n\n`, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = upstream.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      // Once the client disconnects, enqueue throws. We still want to keep
      // consuming upstream so persist() records the final state — just stop
      // forwarding to the (gone) browser.
      let clientGone = false;

      const flushEvent = async (raw: string) => {
        const line = raw.trim();
        if (!line.startsWith("data:")) return;
        const payload = line.slice(5).trim();
        if (!payload) return;

        let event: PipelineEvent;
        try {
          event = JSON.parse(payload) as PipelineEvent;
        } catch {
          return;
        }

        await persist(id, event);

        if (clientGone) return;
        try {
          controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
        } catch {
          clientGone = true;
        }
      };

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) await flushEvent(part);
        }
        if (buffer.trim()) await flushEvent(buffer);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "stream error";
        if (!clientGone) {
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: "error", message: msg })}\n\n`),
            );
          } catch {
            clientGone = true;
          }
        }
        // Only mark failed if the pipeline didn't already persist a result.
        // A client disconnect after `result`/`done` must not overwrite success.
        const current = await prisma.transcript.findUnique({
          where: { id },
          select: { status: true, text: true },
        });
        if (current && current.status !== "done" && !current.text) {
          await prisma.transcript.update({
            where: { id },
            data: { status: "failed", error: msg.slice(0, 500) },
          });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

async function persist(id: string, event: PipelineEvent): Promise<void> {
  if (event.type === "progress") {
    await prisma.transcript.update({
      where: { id },
      data: {
        status: "processing",
        progress: Math.max(0, Math.min(100, event.pct ?? 0)),
        stage: event.stage,
      },
    });
    return;
  }
  if (event.type === "asr_fallback") {
    await prisma.transcript.update({
      where: { id },
      data: { asrModel: event.to, asrFallback: true },
    });
    return;
  }
  if (event.type === "result") {
    // When YouTube, backend may have downloaded to a new path; keep audio path as-is.
    const audioPath = join(AUDIO_DIR, `${id}.wav`);
    await prisma.transcript.update({
      where: { id },
      data: {
        language: event.language ?? undefined,
        durationSec: event.duration_sec ?? undefined,
        segments: JSON.stringify(event.segments ?? []),
        text: event.text ?? "",
        audioPath,
        asrModel: event.asr_model,
      },
    });
    return;
  }
  if (event.type === "insight" && event.status === "done") {
    if (event.kind === "summary") {
      const value =
        typeof event.data === "object" && event.data && "summary" in (event.data as Record<string, unknown>)
          ? String((event.data as Record<string, unknown>).summary ?? "")
          : null;
      await prisma.transcript.update({ where: { id }, data: { summary: value } });
    } else if (event.kind === "chapters") {
      const payload = event.data == null ? null : JSON.stringify(event.data);
      await prisma.transcript.update({ where: { id }, data: { chapters: payload } });
    } else if (event.kind === "highlights") {
      const payload = event.data == null ? null : JSON.stringify(event.data);
      await prisma.transcript.update({ where: { id }, data: { highlights: payload } });
    }
    return;
  }
  if (event.type === "done") {
    await prisma.transcript.update({
      where: { id },
      data: { status: "done", progress: 100, stage: "done" },
    });
    return;
  }
  if (event.type === "error") {
    await prisma.transcript.update({
      where: { id },
      data: { status: "failed", error: (event.message ?? "error").slice(0, 500) },
    });
  }
}
