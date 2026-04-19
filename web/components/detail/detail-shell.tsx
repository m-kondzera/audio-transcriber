"use client";

import { useCallback, useMemo, useState } from "react";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import { getModel } from "@/lib/asr-catalog";
import { useTranscriptionStream } from "./use-transcription-stream";
import { useDetailState } from "./use-detail-state";
import { DetailHeader } from "./detail-header";
import { PlayerBar } from "./player-bar";
import { TabRail } from "./tab-rail";
import { TranscriptTab } from "./transcript-tab";
import { ChaptersTab } from "./chapters-tab";
import { HighlightsTab } from "./highlights-tab";
import { SummaryTab } from "./summary-tab";
import { ExportModal } from "./export-modal/export-modal";

const VALID_SPEEDS = [0.75, 1, 1.25, 1.5];

function readStoredSpeed(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.localStorage.getItem("scribe.detail.speed");
    if (raw !== null) {
      const parsed = parseFloat(raw);
      if (VALID_SPEEDS.includes(parsed)) return parsed;
    }
  } catch {}
  return 1;
}

export function DetailShell({
  transcript,
  initial,
  requestedAsrModel,
}: {
  transcript: {
    id: string;
    title: string;
    language: string | null;
    durationSec: number | null;
    translate: boolean;
    diarize: boolean;
    asrModel: string;
    folderId: string | null;
  };
  initial: Parameters<typeof useTranscriptionStream>[0]["initial"];
  requestedAsrModel: string;
}) {
  const stream = useTranscriptionStream({ id: transcript.id, initial, requestedAsrModel });
  const state = useDetailState();
  const [speed, setSpeed] = useState<number>(readStoredSpeed);
  const [exportOpen, setExportOpen] = useState(false);

  const speakerCount = useMemo(() => {
    const set = new Set<string>();
    for (const s of stream.segments) if (s.speaker) set.add(s.speaker);
    return set.size;
  }, [stream.segments]);

  const isReady = stream.segments.length > 0;

  const cycleSpeed = useCallback(() => {
    const rates = [0.75, 1, 1.25, 1.5];
    const next = rates[(rates.indexOf(speed) + 1) % rates.length];
    setSpeed(next);
    try { window.localStorage.setItem("scribe.detail.speed", String(next)); } catch {}
    state.waveRef.current?.setSpeed(next);
  }, [speed, state.waveRef]);

  const onJumpToTranscript = (sec: number) => state.jumpToTab("transcript", sec);

  return (
    <div className="flex flex-1 flex-col">
      <DetailHeader
        transcript={transcript}
        onExportClick={() => setExportOpen(true)}
        speakerCount={speakerCount}
      />

      {isReady ? (
        <div
          className="sticky z-10 border-b border-[var(--overlay-1)] px-6 py-3 backdrop-blur-xl"
          style={{ top: 64, background: "color-mix(in srgb, var(--background) 85%, transparent)" }}
        >
          <PlayerBar
            src={`/api/transcriptions/${transcript.id}/audio`}
            durationSec={transcript.durationSec}
            currentTime={state.currentTime}
            playing={state.playing}
            speed={speed}
            onTimeUpdate={state.setCurrentTime}
            onSkip={(delta) => state.seekAndPlay(Math.max(0, state.currentTime + delta))}
            onTogglePlay={() => {
              const ref = state.waveRef.current;
              if (!ref) return;
              if (state.playing) ref.pause(); else ref.play();
            }}
            onSpeedChange={cycleSpeed}
            waveRef={state.waveRef}
          />
        </div>
      ) : null}

      {stream.asrFallback ? (
        <FallbackBanner
          requested={requestedAsrModel}
          used={stream.asrModel}
          reason={stream.fallbackReason}
        />
      ) : null}

      {stream.status === "failed" ? (
        <div className="mx-6 mt-6 flex items-start justify-between gap-4 rounded-xl border border-danger/40 bg-danger/10 p-5 text-sm text-danger">
          <div className="min-w-0">
            <div className="font-medium">Transcription failed</div>
            {stream.error ? (
              <div className="mt-1 break-words font-mono text-xs">{stream.error}</div>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="Retry transcription"
            onClick={stream.retry}
            className="shrink-0 rounded-md border border-danger px-3 py-1.5 text-xs font-medium transition hover:bg-danger hover:text-background"
          >
            Retry
          </button>
        </div>
      ) : null}

      {(stream.status === "processing" || stream.status === "pending") && !isReady ? (
        <ProgressPanel stage={stream.stage} progress={stream.progress} />
      ) : null}

      <TabRail
        active={state.activeTab}
        counts={{
          transcript: stream.segments.length,
          chapters: stream.chapters.length,
          highlights: stream.highlights.length,
        }}
        onChange={state.setActiveTab}
      />

      <section className="flex-1 px-6 py-8 pb-24">
        {state.activeTab === "summary" ? (
          <SummaryTab
            transcriptId={transcript.id}
            summary={stream.bigSummary}
            actionsState={stream.actionsState}
            state={stream.bigSummaryState}
            segments={stream.segments}
            chapters={stream.chapters}
            highlights={stream.highlights}
            language={transcript.language}
            durationSec={transcript.durationSec}
            onJump={onJumpToTranscript}
            onRegenerate={() => stream.regenerate("big_summary")}
          />
        ) : state.activeTab === "transcript" ? (
          isReady ? (
            <TranscriptTab
              segments={stream.segments}
              chapters={stream.chapters}
              currentTime={state.currentTime}
              editable={stream.status === "done"}
              onSeek={state.seekAndPlay}
              onEditSegment={stream.saveSegment}
            />
          ) : null
        ) : state.activeTab === "chapters" ? (
          <ChaptersTab
            chapters={stream.chapters}
            currentTime={state.currentTime}
            onJump={onJumpToTranscript}
            onRegenerate={() => stream.regenerate("chapters")}
            state={stream.chaptersState}
          />
        ) : (
          <HighlightsTab
            highlights={stream.highlights}
            onJump={onJumpToTranscript}
            onRegenerate={() => stream.regenerate("highlights")}
            state={stream.highlightsState}
          />
        )}
      </section>

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        mode={{
          kind: "single",
          transcript: {
            id: transcript.id,
            title: transcript.title,
            segments: stream.segments,
            chapters: stream.chapters,
            highlights: stream.highlights,
            summary: stream.bigSummary,
          },
        }}
      />
    </div>
  );
}

function ProgressPanel({ stage, progress }: { stage: string | null; progress: number }) {
  return (
    <div className="mx-6 mt-6 rounded-xl border border-border bg-surface p-5">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium capitalize">{stage ?? "starting"}…</span>
        <span className="font-mono text-muted">{progress}%</span>
      </div>
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-background">
        <div className="h-full bg-accent transition-all duration-300" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

function FallbackBanner({
  requested, used, reason,
}: { requested: string; used: string; reason: string | null }) {
  const reqLabel = getModel(requested).label;
  const usedLabel = getModel(used).label;
  const reasonText =
    reason === "unsupported_language" ? "unsupported language" :
    reason === "grpc_error" ? "backend error" :
    reason === "transcribe_error" ? "transcription error" : null;
  return (
    <div className="mx-6 mt-6 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
      <div className="font-medium">
        Ran with {usedLabel}{" "}
        <span className="text-muted">
          (requested {reqLabel}{reasonText ? ` — ${reasonText}` : ""})
        </span>
      </div>
    </div>
  );
}
