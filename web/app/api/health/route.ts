import { NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, reachable: true, error: `backend ${res.status}` },
        { status: 200 },
      );
    }
    const data = await res.json();
    return NextResponse.json({ ok: true, reachable: true, backend: data });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      reachable: false,
      error: err instanceof Error ? err.message : "backend unreachable",
    });
  }
}
