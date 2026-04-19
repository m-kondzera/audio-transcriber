"use client";

import { useEffect, useMemo, useRef, useState, type JSX } from "react";
import type { Segment } from "@/lib/segments";
import type { Chapter } from "@/lib/insights";
import { SegmentList, type SegmentListHandle } from "@/components/segment-list";

type TranscriptMode = "speakers" | "paragraphs";

// ---------------------------------------------------------------------------
// localStorage helpers
// ---------------------------------------------------------------------------

function lsGet<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function lsSet<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota exceeded or SSR — silently ignore
  }
}

// ---------------------------------------------------------------------------
// Collapse logic: merge consecutive same-speaker segments into one paragraph
// ---------------------------------------------------------------------------

function collapseSegments(segments: Segment[]): Segment[] {
  if (segments.length === 0) return [];
  const result: Segment[] = [];
  let current: Segment = { ...segments[0] };

  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    const sameSpeaker = (current.speaker ?? null) === (seg.speaker ?? null);
    if (sameSpeaker) {
      current = {
        ...current,
        end: seg.end,
        text: current.text + " " + seg.text,
      };
    } else {
      result.push(current);
      current = { ...seg };
    }
  }
  result.push(current);
  return result;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function TranscriptTab({
  segments,
  chapters,
  currentTime,
  editable,
  onSeek,
  onEditSegment,
}: {
  segments: Segment[];
  chapters: Chapter[];
  currentTime: number;
  editable: boolean;
  onSeek: (sec: number) => void;
  onEditSegment: (index: number, nextText: string) => void;
}): JSX.Element {
  // Lazy initialisers: read localStorage once on first render, no hydration flicker
  const [mode, setModeState] = useState<TranscriptMode>(() =>
    lsGet<TranscriptMode>("scribe.detail.transcript-mode", "speakers"),
  );
  const [timestamps, setTimestampsState] = useState<boolean>(() =>
    lsGet<boolean>("scribe.detail.timestamps", true),
  );
  const [autoscroll, setAutoscrollState] = useState<boolean>(() =>
    lsGet<boolean>("scribe.detail.autoscroll", false),
  );

  // Setters that also persist to localStorage
  const setMode = (v: TranscriptMode) => {
    lsSet("scribe.detail.transcript-mode", v);
    setModeState(v);
  };
  const setTimestamps = (v: boolean) => {
    lsSet("scribe.detail.timestamps", v);
    setTimestampsState(v);
  };
  const setAutoscroll = (v: boolean) => {
    lsSet("scribe.detail.autoscroll", v);
    setAutoscrollState(v);
  };

  // Ref forwarded to SegmentList for imperative scrollToTime
  const segmentListRef = useRef<SegmentListHandle>(null);

  // Auto-scroll: call scrollToTime whenever currentTime changes (if enabled)
  useEffect(() => {
    if (autoscroll) {
      segmentListRef.current?.scrollToTime(currentTime);
    }
  }, [currentTime, autoscroll]);

  // Derived segment array: paragraphs mode collapses same-speaker runs
  const displayed = useMemo(
    () => (mode === "paragraphs" ? collapseSegments(segments) : segments),
    [mode, segments],
  );

  // SegmentList expects chapters as { title: string; start: number }[]
  // Chapter from @/lib/insights adds .end — compatible as a structural subtype.
  const chapterSlim = chapters as { title: string; start: number }[];

  return (
    <div className="flex flex-col gap-3">
      {/* ── Top bar ── */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Mode pill-toggle */}
        <div className="flex rounded-full border border-border bg-surface p-0.5 text-sm">
          <button
            onClick={() => setMode("speakers")}
            className={
              "rounded-full px-3 py-1 transition " +
              (mode === "speakers"
                ? "bg-accent text-white"
                : "text-muted hover:text-foreground")
            }
          >
            With speakers
          </button>
          <button
            onClick={() => setMode("paragraphs")}
            className={
              "rounded-full px-3 py-1 transition " +
              (mode === "paragraphs"
                ? "bg-accent text-white"
                : "text-muted hover:text-foreground")
            }
          >
            Paragraphs
          </button>
        </div>

        {/* Timestamps checkbox */}
        <label className="flex cursor-pointer select-none items-center gap-1.5 text-sm text-muted">
          <input
            type="checkbox"
            checked={timestamps}
            onChange={(e) => setTimestamps(e.target.checked)}
            className="accent-accent"
          />
          Timestamps
        </label>

        {/* Auto-scroll checkbox */}
        <label className="flex cursor-pointer select-none items-center gap-1.5 text-sm text-muted">
          <input
            type="checkbox"
            checked={autoscroll}
            onChange={(e) => setAutoscroll(e.target.checked)}
            className="accent-accent"
          />
          Auto-scroll
        </label>
      </div>

      {/* ── Segment list ── */}
      <SegmentList
        ref={segmentListRef}
        segments={displayed}
        chapters={chapterSlim}
        activeTime={currentTime}
        onSeek={onSeek}
        onEditSegment={onEditSegment}
        editable={editable}
      />
    </div>
  );
}
