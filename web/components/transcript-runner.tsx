"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Segment } from "@/lib/segments";
import { SegmentList } from "./segment-list";
import { ExportMenu } from "./export-menu";
import { WaveformPlayer, type WaveformHandle } from "./waveform-player";

type PipelineEvent =
  | { type: "progress"; stage: string; pct: number; chunk?: number; chunks?: number }
  | {
      type: "result";
      language: string | null;
      duration_sec: number;
      segments: Segment[];
      text: string;
    }
  | { type: "done" }
  | { type: "error"; message: string };

export function TranscriptRunner({
  id,
  initialStatus,
  initialProgress,
  initialStage,
  initialSegments,
  initialError,
}: {
  id: string;
  initialStatus: string;
  initialProgress: number;
  initialStage: string | null;
  initialSegments: Segment[];
  initialError: string | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [progress, setProgress] = useState(initialProgress);
  const [stage, setStage] = useState<string | null>(initialStage);
  const [segments, setSegments] = useState<Segment[]>(initialSegments);
  const [error, setError] = useState<string | null>(initialError);
  const [currentTime, setCurrentTime] = useState(0);
  const waveRef = useRef<WaveformHandle | null>(null);

  // Kick off / resume streaming while not yet terminal.
  useEffect(() => {
    if (status === "done" || status === "failed") return;

    const controller = new AbortController();
    let buffer = "";

    async function run() {
      try {
        const res = await fetch(`/api/transcriptions/${id}/stream`, {
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          setStatus("failed");
          setError(await res.text());
          return;
        }
        const reader = res.body.getReader();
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
        if (controller.signal.aborted) return;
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

    run();
    return () => controller.abort();
  }, [id, status, router]);

  const audioSrc = `/api/transcriptions/${id}/audio`;

  const seekTo = useCallback((sec: number) => {
    waveRef.current?.seekTo(sec);
    waveRef.current?.play();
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

  const isReady = segments.length > 0;

  return (
    <div className="flex flex-1 flex-col px-6 py-6">
      {status === "processing" || status === "pending" ? (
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
          segments={segments}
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
