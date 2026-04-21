"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type TranslatedSegment = {
  id: number;
  text: string;
  start?: number;
  end?: number;
  failed?: boolean;
};

type State = "idle" | "loading" | "streaming" | "done" | "error";

export type TranslationHook = {
  segments: TranslatedSegment[] | null;
  tldr: string | null;
  tldrLong: string | null;
  keyPointTitles: Record<number, string> | null;
  state: State;
  progress: { done: number; total: number } | null;
  error: string | null;
  ensureSegments: () => Promise<void>;
  ensureInsights: () => Promise<void>;
  retranslate: () => Promise<void>;
};

type Initial = {
  segmentsJson?: unknown;
  tldrShort?: string | null;
  tldrLong?: string | null;
  keyPointTitles?: unknown;
};

export function useTranslation(
  transcriptId: string,
  targetLang: string,
  initial: Initial | null,
): TranslationHook {
  const [segments, setSegments] = useState<TranslatedSegment[] | null>(() => {
    const raw = initial?.segmentsJson;
    return Array.isArray(raw) ? (raw as TranslatedSegment[]) : null;
  });
  const [tldr, setTldr] = useState<string | null>(initial?.tldrShort ?? null);
  const [tldrLong, setTldrLong] = useState<string | null>(initial?.tldrLong ?? null);
  const [keyPointTitles, setKeyPointTitles] = useState<Record<number, string> | null>(() => {
    const raw = initial?.keyPointTitles;
    return raw && typeof raw === "object" ? (raw as Record<number, string>) : null;
  });
  const [state, setState] = useState<State>("idle");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const stateRef = useRef<State>("idle");
  stateRef.current = state;
  const retranslatingRef = useRef(false);

  const runStream = useCallback(async (
    url: string,
    body: Record<string, unknown>,
    onResult: (row: Record<string, unknown>) => void,
  ) => {
    abortRef.current?.abort(new DOMException("superseded", "AbortError"));
    const ctl = new AbortController();
    abortRef.current = ctl;
    setState("streaming");
    setError(null);
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const chunks = buf.split("\n\n");
        buf = chunks.pop() ?? "";
        for (const c of chunks) {
          const line = c.replace(/^data:\s*/, "").trim();
          if (!line) continue;
          let obj: Record<string, unknown>;
          try { obj = JSON.parse(line); } catch { continue; }
          if (obj.type === "progress") {
            setProgress({ done: Number(obj.done ?? 0), total: Number(obj.total ?? 0) });
          } else if (obj.type === "result") {
            onResult(obj);
          } else if (obj.type === "done") {
            if (obj.cache === true && obj.row) onResult({ type: "result", ...(obj.row as object) });
            setState("done");
          } else if (obj.type === "error") {
            setError(String(obj.message ?? "translation_failed"));
            setState("error");
          }
        }
      }
      if (stateRef.current !== "error") setState("done");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError((e as Error).message);
      setState("error");
    } finally {
      if (reader) {
        reader.cancel().catch(() => {});
        try { reader.releaseLock(); } catch { /* already released */ }
      }
    }
  }, []);

  const ensureSegments = useCallback(async () => {
    if (segments && segments.length > 0) return;
    await runStream(
      "/api/translate/segments",
      { transcriptId, targetLang },
      (obj) => {
        const segs = obj.segments as TranslatedSegment[] | undefined;
        if (segs) setSegments(segs);
      },
    );
  }, [segments, runStream, transcriptId, targetLang]);

  const ensureInsights = useCallback(async () => {
    if (tldr) return;
    await runStream(
      "/api/translate/insights",
      { transcriptId, targetLang },
      (obj) => {
        if (typeof obj.tldr === "string") setTldr(obj.tldr);
        if (typeof obj.tldr_long === "string" || obj.tldr_long === null) {
          setTldrLong(obj.tldr_long as string | null);
        }
        const titles = obj.key_point_titles;
        if (Array.isArray(titles)) {
          const rec: Record<number, string> = {};
          for (const t of titles as { idx: number; title: string }[]) {
            rec[t.idx] = t.title;
          }
          setKeyPointTitles(rec);
        } else if (obj.keyPointTitles && typeof obj.keyPointTitles === "object") {
          setKeyPointTitles(obj.keyPointTitles as Record<number, string>);
        }
        if (typeof obj.tldrShort === "string") setTldr(obj.tldrShort);
        if (typeof obj.tldrLong === "string" || obj.tldrLong === null) {
          setTldrLong(obj.tldrLong as string | null);
        }
      },
    );
  }, [tldr, runStream, transcriptId, targetLang]);

  const retranslate = useCallback(async () => {
    if (retranslatingRef.current) return;
    retranslatingRef.current = true;
    try {
      await fetch(`/api/translate/cache?transcriptId=${transcriptId}&targetLang=${targetLang}`, {
        method: "DELETE",
      });
      setSegments(null);
      setTldr(null);
      setTldrLong(null);
      setKeyPointTitles(null);
      await runStream(
        "/api/translate/segments",
        { transcriptId, targetLang },
        (obj) => {
          const segs = obj.segments as TranslatedSegment[] | undefined;
          if (segs) setSegments(segs);
        },
      );
      await runStream(
        "/api/translate/insights",
        { transcriptId, targetLang },
        (obj) => {
          if (typeof obj.tldr === "string") setTldr(obj.tldr);
          if (typeof obj.tldr_long === "string" || obj.tldr_long === null) {
            setTldrLong(obj.tldr_long as string | null);
          }
          const titles = obj.key_point_titles;
          if (Array.isArray(titles)) {
            const rec: Record<number, string> = {};
            for (const t of titles as { idx: number; title: string }[]) {
              rec[t.idx] = t.title;
            }
            setKeyPointTitles(rec);
          }
        },
      );
    } finally {
      retranslatingRef.current = false;
    }
  }, [transcriptId, targetLang, runStream]);

  useEffect(() => () => abortRef.current?.abort(), []);

  return useMemo(
    () => ({
      segments,
      tldr,
      tldrLong,
      keyPointTitles,
      state,
      progress,
      error,
      ensureSegments,
      ensureInsights,
      retranslate,
    }),
    [segments, tldr, tldrLong, keyPointTitles, state, progress, error, ensureSegments, ensureInsights, retranslate],
  );
}
