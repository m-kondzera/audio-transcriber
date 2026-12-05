import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { API_AUTH_HEADERS, API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Params): Promise<Response> {
  const user = await getCurrentUser();
  const { id } = await ctx.params;

  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    select: { id: true, status: true },
  });
  if (!t) return new Response("not found", { status: 404 });

  if (t.status === "done") {
    return new Response(`data: ${JSON.stringify({ type: "done" })}\n\n`, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });
  }

  // Backend down or erroring is transient from the job's point of view (it
  // resumes when the backend is back) — answer 502 so the client reconnects
  // instead of showing the job as failed.
  let upstream: Response;
  try {
    upstream = await fetch(`${API_BASE_URL}/transcribe/watch/${id}`, {
      headers: { Accept: "text/event-stream", ...API_AUTH_HEADERS },
      signal: req.signal,
    });
  } catch {
    return new Response("backend unreachable", { status: 502 });
  }
  if (!upstream.ok || !upstream.body) {
    return new Response("backend error", { status: 502 });
  }

  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
