"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import { getModel } from "@/lib/asr-catalog";
import { SegmentList, type SegmentListHandle } from "./segment-list";
import { ExportMenu } from "./export-menu";
import { InsightsPanel } from "./insights-panel";
import { WaveformPlayer, type WaveformHandle } from "./waveform-player";

// Tag our own AbortErrors so a module-scoped `unhandledrejection` handler can
// suppress them without affecting any other aborts in the app. Calling
// `controller.abort(reason)` on a pending fetch produces multiple rejections
// with the same `reason` object — one on the fetch's returned promise (which
// we handle via try/catch) and one or more on promises inside the fetch
// implementation that we can't attach handlers to. All of them carry the same
// marked object, so we preventDefault on exactly those.
const TR_ABORT_MARKER = "__transcript_runner_abort__";

if (typeof window !== "undefined") {
  const w = window as unknown as { __trAbortHandlerInstalled?: boolean };
  if (!w.__trAbortHandlerInstalled) {
    w.__trAbortHandlerInstalled = true;
    window.addEventListener("unhandledrejection", (event) => {
      const reason = event.reason;
      if (
        reason &&
        typeof reason === "object" &&
        (reason as Record<string, unknown>)[TR_ABORT_MARKER] === true
      ) {
        event.preventDefault();
      }
    });
  }
}

type InsightKind = "summary" | "chapters" | "highlights";
type PipelineEvent =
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

export function TranscriptRunner({
  id,
  initialStatus,
  initialProgress,
  initialStage,
  initialSegments,
  initialError,
  initialSummary,
  initialChapters,
  initialHighlights,
  initialAsrModel,
  initialRequestedAsrModel,
  initialAsrFallback,
}: {
  id: string;
  initialStatus: string;
  initialProgress: number;
  initialStage: string | null;
  initialSegments: Segment[];
  initialError: string | null;
  initialSummary: string | null;
  initialChapters: Chapter[];
  initialHighlights: Highlight[];
  initialAsrModel: string;
  initialRequestedAsrModel: string;
  initialAsrFallback: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [progress, setProgress] = useState(initialProgress);
  const [stage, setStage] = useState<string | null>(initialStage);
  const [segments, setSegments] = useState<Segment[]>(initialSegments);
  const [error, setError] = useState<string | null>(initialError);
  const [currentTime, setCurrentTime] = useState(0);
  const [summary, setSummary] = useState<string | null>(initialSummary);
  const [chapters, setChapters] = useState<Chapter[]>(initialChapters);
  const [highlights, setHighlights] = useState<Highlight[]>(initialHighlights);
  const [summaryState, setSummaryState] = useState<"idle" | "loading" | "error">("idle");
  const [chaptersState, setChaptersState] = useState<"idle" | "loading" | "error">("idle");
  const [highlightsState, setHighlightsState] = useState<"idle" | "loading" | "error">("idle");
  const [asrModel, setAsrModel] = useState(initialAsrModel);
  const [asrFallback, setAsrFallback] = useState(initialAsrFallback);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [streamNonce, setStreamNonce] = useState(0);
  const waveRef = useRef<WaveformHandle | null>(null);
  const segmentListRef = useRef<SegmentListHandle | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;

  // Kick off / resume streaming while not yet terminal. We intentionally
  // exclude `status` from the dep array so mid-stream status updates from
  // our own events don't abort and restart the fetch. `streamNonce` is the
  // explicit retry trigger.
  useEffect(() => {
    if (statusRef.current === "done" || statusRef.current === "failed") return;

    // AbortController is required so React 19 Strict Mode's simulated unmount
    // actually cancels the pending fetch — otherwise both strict-mode mounts
    // hit the backend, which for YouTube runs two concurrent yt-dlp processes
    // that race on the same destination file and the CDN returns HTTP 416 to
    // one of them. We tag the abort reason with TR_ABORT_MARKER so the
    // module-scoped `unhandledrejection` handler above can preventDefault on
    // the phantom rejection that `abort(reason)` leaks through the fetch
    // internals.
    const controller = new AbortController();
    const abortReason = Object.assign(
      new DOMException("TranscriptRunner cleanup", "AbortError"),
      { [TR_ABORT_MARKER]: true as const },
    );
    let cancelled = false;
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let buffer = "";

    async function run() {
      try {
        const res = await fetch(`/api/transcriptions/${id}/stream`, {
          signal: controller.signal,
        });
        if (cancelled) {
          res.body?.cancel().catch(() => { });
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
          event.kind === "summary"
            ? setSummaryState
            : event.kind === "chapters"
              ? setChaptersState
              : setHighlightsState;
        if (event.status === "start") {
          setter("loading");
        } else if (event.status === "error") {
          setter("error");
        } else {
          setter("idle");
          if (event.kind === "summary") {
            const s =
              typeof event.data === "object" &&
                event.data &&
                "summary" in (event.data as Record<string, unknown>)
                ? String((event.data as Record<string, unknown>).summary ?? "")
                : null;
            setSummary(s);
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
        reader.cancel().catch(() => { });
      } else {
        // Fetch still pending — abort it so the backend doesn't start a
        // redundant FastAPI call (yt-dlp concurrency → HTTP 416). The
        // module-scoped handler suppresses the unhandled-rejection that
        // would otherwise leak from inside fetch's internals.
        controller.abort(abortReason);
      }
    };
  }, [id, streamNonce, router]);

  const audioSrc = `/api/transcriptions/${id}/audio`;

  const seekTo = useCallback((sec: number) => {
    waveRef.current?.seekTo(sec);
    waveRef.current?.play();
    segmentListRef.current?.scrollToTime(sec);
  }, []);

  const saveSegment = useCallback(
    async (index: number, nextText: string) => {
      const next = segments.map((s, i) => (i === index ? { ...s, text: nextText } : s));
      setSegments(next);
      const flatText = next.map((s) => s.text).join(" ");
      await fetch(`/api/transcriptions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ segments: next, text: flatText }),
      });
    },
    [id, segments],
  );

  const regenerate = useCallback(
    async (kind: "summary" | "chapters" | "highlights") => {
      const setter =
        kind === "summary"
          ? setSummaryState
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
                if (kind === "summary") {
                  const s =
                    typeof ev.data === "object" && ev.data && "summary" in ev.data
                      ? String(ev.data.summary ?? "")
                      : null;
                  setSummary(s);
                } else if (kind === "chapters") {
                  setChapters(Array.isArray(ev.data) ? ev.data : []);
                } else {
                  setHighlights(Array.isArray(ev.data) ? ev.data : []);
                }
                setter("idle");
              } else if (ev.type === "insight" && ev.status === "error") {
                setter("error");
              }
            } catch { }
          }
        }
      } catch {
        setter("error");
      }
    },
    [id],
  );

  const isReady = segments.length > 0;

  return (
    <div className="flex flex-1">
      <div className="flex flex-1 flex-col px-6 py-6">
        {asrFallback ? (
          <FallbackBanner
            requested={initialRequestedAsrModel}
            used={asrModel}
            reason={fallbackReason}
          />
        ) : null}

        {(status === "processing" || status === "pending") && !isReady ? (
          <ProgressPanel stage={stage} progress={progress} />
        ) : null}

        {status === "failed" ? (
          <div className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-danger/40 bg-danger/10 p-5 text-sm text-danger">
            <div className="min-w-0">
              <div className="font-medium">Transcription failed</div>
              {error ? <div className="mt-1 break-words font-mono text-xs">{error}</div> : null}
            </div>
            <button
              onClick={() => {
                setStatus("pending");
                setProgress(0);
                setStage("starting");
                setError(null);
                setAsrModel(initialRequestedAsrModel);
                setAsrFallback(false);
                setFallbackReason(null);
                setStreamNonce((n) => n + 1);
              }}
              className="shrink-0 rounded-md border border-danger px-3 py-1.5 text-xs font-medium transition hover:bg-danger hover:text-background"
            >
              Retry
            </button>
          </div>
        ) : null}

        {isReady ? (
          <div className="mb-6 flex items-center gap-3 rounded-xl border border-border bg-surface p-4">
            <div className="min-w-0 flex-1">
              <WaveformPlayer
                src={audioSrc}
                handleRef={waveRef}
                onTimeUpdate={setCurrentTime}
              />
            </div>
            <ExportMenu id={id} />
          </div>
        ) : null}

        {isReady ? (
          <SegmentList
            ref={segmentListRef}
            segments={segments}
            chapters={chapters}
            activeTime={currentTime}
            onSeek={seekTo}
            onEditSegment={saveSegment}
            editable={status === "done"}
          />
        ) : status === "done" ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
            No segments returned.
          </div>
        ) : null}
      </div>
      {isReady && status !== "failed" ? (
        <InsightsPanel
          transcriptId={id}
          summary={summary}
          chapters={chapters}
          highlights={highlights}
          summaryState={summaryState}
          chaptersState={chaptersState}
          highlightsState={highlightsState}
          onRegenerate={regenerate}
          onSeek={seekTo}
        />
      ) : null}
    </div>
  );
}

function ProgressPanel({ stage, progress }: { stage: string | null; progress: number }) {
  return (
    <div className="mb-6 rounded-xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium capitalize">{stage ?? "starting"}…</span>
        <span className="font-mono text-muted">{progress}%</span>
      </div>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-background">
        <div
          className="h-full bg-accent transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}

function FallbackBanner({
  requested,
  used,
  reason,
}: {
  requested: string;
  used: string;
  reason: string | null;
}) {
  const reqLabel = getModel(requested).label;
  const usedLabel = getModel(used).label;
  const reasonText =
    reason === "unsupported_language"
      ? "unsupported language"
      : reason === "grpc_error"
        ? "backend error"
        : reason === "transcribe_error"
          ? "transcription error"
          : null;
  return (
    <div className="mb-6 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
      <div className="font-medium">
        Ran with {usedLabel} <span className="text-muted">(requested {reqLabel}
          {reasonText ? ` — ${reasonText}` : ""})</span>
      </div>
    </div>
  );
}
