import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

type Body = { kind: "summary" | "chapters" | "highlights" };

export async function POST(req: NextRequest, ctx: Params): Promise<Response> {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  const t = await prisma.transcript.findFirst({ where: { id, userId: user.id } });
  if (!t) return new Response("not found", { status: 404 });

  const body = (await req.json()) as Body;
  if (!body?.kind || !["summary", "chapters", "highlights"].includes(body.kind)) {
    return new Response("bad kind", { status: 400 });
  }

  const segments = t.segments ? (JSON.parse(t.segments) as unknown[]) : [];
  const upstream = await fetch(`${API_BASE_URL}/insights/${body.kind}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript_id: t.id, segments, text: t.text ?? "" }),
  });
  if (!upstream.ok || !upstream.body) {
    const err = await upstream.text().catch(() => "backend error");
    return new Response(`data: ${JSON.stringify({ type: "insight", kind: body.kind, status: "error", message: err })}\n\n`, {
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
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
              const ev = JSON.parse(payload) as
                | { type: "insight"; kind: Body["kind"]; status: "done"; data: unknown }
                | { type: "insight"; kind: Body["kind"]; status: "start" | "error"; message?: string };
              if (ev.type === "insight" && ev.status === "done") {
                if (body.kind === "summary") {
                  const s = typeof ev.data === "object" && ev.data && "summary" in (ev.data as Record<string, unknown>)
                    ? String((ev.data as Record<string, unknown>).summary ?? "")
                    : null;
                  await prisma.transcript.update({ where: { id }, data: { summary: s } });
                } else if (body.kind === "chapters") {
                  await prisma.transcript.update({ where: { id }, data: { chapters: ev.data ? JSON.stringify(ev.data) : null } });
                } else {
                  await prisma.transcript.update({ where: { id }, data: { highlights: ev.data ? JSON.stringify(ev.data) : null } });
                }
              }
            } catch {}
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          }
        }
      } finally {
        controller.close();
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
