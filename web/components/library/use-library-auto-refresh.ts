"use client";

import { useEffect, useState } from "react";
import type { LibraryTranscript } from "./transcript-card";

export function useLibraryAutoRefresh(
  initial: LibraryTranscript[],
): LibraryTranscript[] {
  const [rows, setRows] = useState(initial);

  useEffect(() => {
    setRows(initial);
  }, [initial]);

  useEffect(() => {
    const anyActive = rows.some(
      (r) => r.status === "pending" || r.status === "processing",
    );
    if (!anyActive) return;

    let cancelled = false;
    let timer: number | null = null;
    let failures = 0;

    const tick = async () => {
      try {
        const res = await fetch("/api/transcriptions", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { transcripts: LibraryTranscript[] };
        if (cancelled) return;
        setRows(json.transcripts);
        failures = 0;
      } catch {
        failures++;
      }
      if (cancelled) return;
      const delay = Math.min(1500 * 2 ** failures, 10_000);
      timer = window.setTimeout(tick, delay);
    };

    timer = window.setTimeout(tick, 1500);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [rows]);

  return rows;
}
