"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import { parseBigSummary, type BigSummary, type ActionsState } from "@/lib/big-summary";

export type InsightKind = "big_summary" | "chapters" | "highlights";

export type PipelineEvent =
  | { type: "progress"; stage: string; pct: number; chunk?: number; chunks?: number }
  | {
      type: "result";
      language: string | null;
      duration_sec: number;
      segments: Segment[];
      text: string;
      diarization_available: boolean | null;
      asr_model: string;
    }
  | { type: "asr_fallback"; from: string; to: string; reason: string; detail?: string }
  | { type: "insight"; kind: InsightKind; status: "start" }
  | { type: "insight"; kind: InsightKind; status: "done"; data: unknown }
  | { type: "insight"; kind: InsightKind; status: "error"; message: string }
  | { type: "done" }
  | { type: "error"; message: string };

export type StreamState = {
  status: string;
  progress: number;
  stage: string | null;
  error: string | null;
  segments: Segment[];
  bigSummary: BigSummary | null;
  actionsState: ActionsState;
  chapters: Chapter[];
  highlights: Highlight[];
  bigSummaryState: "idle" | "loading" | "error";
  chaptersState: "idle" | "loading" | "error";
  highlightsState: "idle" | "loading" | "error";
  asrModel: string;
  asrFallback: boolean;
  fallbackReason: string | null;
};

export function useTranscriptionStream({
  id,
  initial,
  requestedAsrModel,
}: {
  id: string;
  initial: StreamState;
  requestedAsrModel: string;
}): StreamState & {
  setSegments: (segs: Segment[]) => void;
  retry: () => Promise<void>;
  regenerate: (kind: InsightKind) => Promise<void>;
  saveSegment: (index: number, nextText: string) => Promise<void>;
  toggleAction: (index: number, next: boolean) => Promise<void>;
} {
  const router = useRouter();

  const [status, setStatus] = useState(initial.status);
  const [progress, setProgress] = useState(initial.progress);
  const [stage, setStage] = useState<string | null>(initial.stage);
  const [segments, setSegments] = useState<Segment[]>(initial.segments);
  const [error, setError] = useState<string | null>(initial.error);
  const [bigSummary, setBigSummary] = useState<BigSummary | null>(initial.bigSummary);
  const [actionsState, setActionsState] = useState<ActionsState>(initial.actionsState);
  const [chapters, setChapters] = useState<Chapter[]>(initial.chapters);
  const [highlights, setHighlights] = useState<Highlight[]>(initial.highlights);
  const [bigSummaryState, setBigSummaryState] = useState<"idle" | "loading" | "error">(
    initial.bigSummaryState,
  );
  const [chaptersState, setChaptersState] = useState<"idle" | "loading" | "error">(
    initial.chaptersState,
  );
  const [highlightsState, setHighlightsState] = useState<"idle" | "loading" | "error">(
    initial.highlightsState,
  );
  const [asrModel, setAsrModel] = useState(initial.asrModel);
  const [asrFallback, setAsrFallback] = useState(initial.asrFallback);
  const [fallbackReason, setFallbackReason] = useState<string | null>(initial.fallbackReason);

  // `streamNonce` is the explicit retry trigger. Incrementing it causes
  // the useEffect below to re-run and start a new stream.
  const [streamNonce, setStreamNonce] = useState(0);

  // statusRef lets the useEffect closure read the current status without
  // adding it to the dep array (which would abort/restart mid-stream).
  const statusRef = useRef(status);
  statusRef.current = status;

  // segmentsRef mirrors `segments` so saveSegment always composes on the
  // latest array — two quick edits through the state value alone would have
  // the second built from a stale closure, dropping the first (C-8).
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;
  // Serializes segment PATCHes: without it two in-flight requests can land
  // out of order and the DB keeps the older payload.
  const saveChainRef = useRef<Promise<unknown>>(Promise.resolve());

  // Kick off / resume streaming while not yet terminal. We intentionally
  // exclude `status` from the dep array so mid-stream status updates from
  // our own events don't abort and restart the fetch. `streamNonce` is the
  // explicit retry trigger.
  useEffect(() => {
    if (statusRef.current === "done" || statusRef.current === "failed") return;

    const controller = new AbortController();
    let cancelled = false;
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let buffer = "";

    async function run() {
      try {
        const res = await fetch(`/api/transcriptions/${id}/stream`, {
          signal: controller.signal,
        });
        if (cancelled) {
          res.body?.cancel().catch(() => {});
          return;
        }
        if (!res.ok || !res.body) {
          setStatus("failed");
          setError(await res.text());
          return;
        }
        reader = res.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) handleLine(part);
        }
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setStatus("failed");
        setError(err instanceof Error ? err.message : "stream error");
      }
    }

    function handleLine(raw: string) {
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
      if (event.type === "progress") {
        setStatus("processing");
        setProgress(event.pct);
        setStage(event.stage);
      } else if (event.type === "result") {
        setSegments(event.segments ?? []);
        if (event.asr_model) setAsrModel(event.asr_model);
      } else if (event.type === "asr_fallback") {
        setAsrModel(event.to);
        setAsrFallback(true);
        setFallbackReason(event.reason);
      } else if (event.type === "insight") {
        const setter =
          event.kind === "big_summary"
            ? setBigSummaryState
            : event.kind === "chapters"
              ? setChaptersState
              : setHighlightsState;
        if (event.status === "start") {
          setter("loading");
        } else if (event.status === "error") {
          setter("error");
        } else {
          setter("idle");
          if (event.kind === "big_summary") {
            setBigSummary(parseBigSummary(event.data as Parameters<typeof parseBigSummary>[0]));
          } else if (event.kind === "chapters") {
            setChapters(Array.isArray(event.data) ? (event.data as Chapter[]) : []);
          } else {
            setHighlights(Array.isArray(event.data) ? (event.data as Highlight[]) : []);
          }
        }
        return;
      } else if (event.type === "done") {
        setStatus("done");
        setProgress(100);
        setStage("done");
        router.refresh();
      } else if (event.type === "error") {
        setStatus("failed");
        setError(event.message);
      }
    }

    run().catch(() => {
      // run()'s inner try/catch handles errors; defense-in-depth.
    });
    return () => {
      cancelled = true;
      if (reader) {
        // Graceful: close the stream without producing an AbortError.
        reader.cancel().catch(() => {});
      } else {
        controller.abort();
      }
    };
  }, [id, streamNonce, router]);

  const retry = useCallback(async () => {
    try {
      const res = await fetch(`/api/transcriptions/${id}/retry`, { method: "POST" });
      if (!res.ok) {
        setStatus("failed");
        setError(`retry failed (${res.status})`);
        return;
      }
      setStatus("pending");
      setProgress(0);
      setStage("starting");
      setError(null);
      setAsrModel(requestedAsrModel);
      setAsrFallback(false);
      setFallbackReason(null);
      setStreamNonce((n) => n + 1);
    } catch (e) {
      setStatus("failed");
      setError(e instanceof Error ? e.message : "retry failed");
    }
  }, [id, requestedAsrModel]);

  const saveSegment = useCallback(
    async (index: number, nextText: string) => {
      const next = segmentsRef.current.map((s, i) =>
        i === index ? { ...s, text: nextText } : s,
      );
      segmentsRef.current = next; // immediate: a same-tick second edit must see this one
      setSegments(next);
      // Mirror pipeline.run_job: " ".join of non-empty segment texts.
      const flatText = next
        .map((s) => s.text)
        .filter(Boolean)
        .join(" ")
        .trim();
      const send = () =>
        fetch(`/api/transcriptions/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ segments: next, text: flatText }),
        });
      saveChainRef.current = saveChainRef.current.then(send, send);
      await saveChainRef.current;
    },
    [id],
  );

  const toggleAction = useCallback(
    async (index: number, next: boolean) => {
      const key = String(index);
      const prev = actionsState;
      const nextState = { ...prev, [key]: next };
      setActionsState(nextState);
      try {
        const res = await fetch(`/api/transcriptions/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ actionsState: nextState }),
        });
        if (!res.ok) throw new Error("patch failed");
      } catch {
        setActionsState(prev);
      }
    },
    [actionsState, id],
  );

  const regenerate = useCallback(
    async (kind: InsightKind) => {
      const setter =
        kind === "big_summary"
          ? setBigSummaryState
          : kind === "chapters"
            ? setChaptersState
            : setHighlightsState;
      setter("loading");
      try {
        const res = await fetch(`/api/transcriptions/${id}/insights`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind }),
        });
        if (!res.ok || !res.body) throw new Error(await res.text());
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split("\n\n");
          buf = parts.pop() ?? "";
          for (const p of parts) {
            const line = p.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
              const ev = JSON.parse(payload);
              if (ev.type === "insight" && ev.status === "done") {
                if (kind === "big_summary") {
                  setBigSummary(parseBigSummary(ev.data));
                } else if (kind === "chapters") {
                  setChapters(Array.isArray(ev.data) ? ev.data : []);
                } else {
                  setHighlights(Array.isArray(ev.data) ? ev.data : []);
                }
                setter("idle");
              } else if (ev.type === "insight" && ev.status === "error") {
                setter("error");
              }
            } catch {}
          }
        }
      } catch {
        setter("error");
      }
    },
    [id],
  );

  return {
    // StreamState fields
    status,
    progress,
    stage,
    error,
    segments,
    bigSummary,
    actionsState,
    chapters,
    highlights,
    bigSummaryState,
    chaptersState,
    highlightsState,
    asrModel,
    asrFallback,
    fallbackReason,
    // Mutators / actions
    setSegments,
    retry,
    regenerate,
    saveSegment,
    toggleAction,
  };
}
