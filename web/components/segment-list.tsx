"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { Segment } from "@/lib/segments";
import { formatDuration } from "@/lib/format";

export type SegmentListHandle = {
  scrollToIndex: (index: number) => void;
  scrollToTime: (sec: number) => void;
};

const SPEAKER_COLORS = [
  "bg-[#00e28e]/15 text-[#00e28e]",
  "bg-[#60a5fa]/15 text-[#60a5fa]",
  "bg-[#f472b6]/15 text-[#f472b6]",
  "bg-[#fbbf24]/15 text-[#fbbf24]",
  "bg-[#a78bfa]/15 text-[#a78bfa]",
  "bg-[#34d399]/15 text-[#34d399]",
];

function speakerColor(speaker: string | null | undefined): string {
  if (!speaker) return "";
  let hash = 0;
  for (const ch of speaker) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return SPEAKER_COLORS[Math.abs(hash) % SPEAKER_COLORS.length];
}

export const SegmentList = forwardRef<SegmentListHandle, {
  segments: Segment[];
  chapters?: { title: string; start: number }[];
  onSeek?: (sec: number) => void;
  onEditSegment?: (index: number, nextText: string) => void;
  activeTime?: number;
  editable?: boolean;
}>(function SegmentList({
  segments,
  chapters,
  onSeek,
  onEditSegment,
  activeTime,
  editable = false,
}, ref) {
  const activeIdx = findActive(segments, activeTime);
  const listRef = useRef<HTMLOListElement>(null);

  useImperativeHandle(ref, () => ({
    scrollToIndex(i: number) {
      const el = listRef.current?.children[i] as HTMLElement | undefined;
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
    scrollToTime(sec: number) {
      const i = findActive(segments, sec);
      if (i < 0) return;
      const el = listRef.current?.children[i] as HTMLElement | undefined;
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    },
  }), [segments]);

  const chapterStartBySegmentIndex = new Map<number, string>();
  if (chapters) {
    for (const ch of chapters) {
      let bestIdx = -1;
      let bestDelta = Infinity;
      for (let i = 0; i < segments.length; i++) {
        const d = Math.abs(segments[i].start - ch.start);
        if (d < bestDelta) {
          bestDelta = d;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0 && bestDelta <= 0.5) {
        chapterStartBySegmentIndex.set(bestIdx, ch.title);
      }
    }
  }

  return (
    <ol ref={listRef} className="flex flex-col gap-2">
      {segments.map((seg, i) => (
        <div key={i}>
          {chapterStartBySegmentIndex.has(i) ? (
            <div className="mb-2 mt-4 flex items-center gap-2 text-xs uppercase tracking-wide text-accent">
              <span>{chapterStartBySegmentIndex.get(i)}</span>
              <div className="h-px flex-1 bg-accent/30" />
            </div>
          ) : null}
          <SegmentRow
            index={i}
            segment={seg}
            active={i === activeIdx}
            activeTime={activeTime}
            onSeek={onSeek}
            onEdit={editable ? onEditSegment : undefined}
          />
        </div>
      ))}
    </ol>
  );
});

function SegmentRow({
  index,
  segment,
  active,
  activeTime,
  onSeek,
  onEdit,
}: {
  index: number;
  segment: Segment;
  active: boolean;
  activeTime?: number;
  onSeek?: (sec: number) => void;
  onEdit?: (index: number, nextText: string) => void;
}) {
  const [text, setText] = useState(segment.text);
  const textRef = useRef<HTMLDivElement | HTMLParagraphElement | null>(null);

  useEffect(() => {
    setText(segment.text);
  }, [segment.text]);

  const isEditable = !!onEdit;
  const hasWords = !!segment.words && segment.words.length > 0;
  const commit = () => {
    const trimmed = text.trim();
    if (trimmed === segment.text.trim()) return;
    onEdit?.(index, trimmed);
  };

  // Seek within the segment's time range based on where the click landed in
  // the text. Whisper-large-v3 NIM doesn't return word timestamps, so we
  // linearly interpolate: if the user clicks halfway through a 30s segment's
  // text, we seek to start + 15s. Clicks outside the text (timestamp column,
  // padding) seek to the segment's start.
  const handleRowClickFallback = (e: React.MouseEvent<HTMLLIElement>) => {
    const dur = Math.max(0.001, segment.end - segment.start);
    const target = e.target as Node;
    const textEl = textRef.current;
    let ratio = 0;

    if (textEl && textEl.contains(target) && text.length > 0) {
      const offset = charOffsetFromPoint(textEl, e.clientX, e.clientY);
      if (offset != null) {
        ratio = Math.max(0, Math.min(1, offset / Math.max(1, text.length)));
      }
    }
    onSeek?.(segment.start + ratio * dur);
  };

  const onRowClick = hasWords ? undefined : handleRowClickFallback;

  return (
    <li
      onClick={onRowClick}
      className={
        "group flex cursor-pointer gap-4 rounded-lg border px-3 py-3 transition " +
        (active
          ? "border-accent/40 bg-accent/5"
          : "border-transparent hover:border-border hover:bg-surface")
      }
    >
      <span
        aria-label={`Starts at ${formatDuration(segment.start)}`}
        className={
          "shrink-0 select-none font-mono text-xs tabular-nums transition " +
          (active ? "text-accent" : "text-muted group-hover:text-foreground")
        }
      >
        {formatDuration(segment.start)}
      </span>
      <div className="min-w-0 flex-1">
        {segment.speaker ? (
          <span
            className={`mb-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${speakerColor(
              segment.speaker,
            )}`}
          >
            {segment.speaker}
          </span>
        ) : null}
        {hasWords ? (
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
            {segment
              .words!.map((w, i) => {
                const wActive =
                  activeTime !== undefined &&
                  activeTime >= w.start &&
                  activeTime <= w.end + 0.05;
                return (
                  <span
                    key={i}
                    role="button"
                    tabIndex={0}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onSeek?.(w.start);
                    }}
                    className={
                      "cursor-pointer rounded px-0.5 transition " +
                      (wActive ? "bg-accent/20 text-accent" : "hover:bg-surface")
                    }
                  >
                    {w.word}
                  </span>
                );
              })
              .reduce<React.ReactNode[]>((acc, el, idx) => {
                if (idx > 0) acc.push(" ");
                acc.push(el);
                return acc;
              }, [])}
          </p>
        ) : isEditable ? (
          <div
            ref={textRef as React.Ref<HTMLDivElement>}
            role="textbox"
            contentEditable
            suppressContentEditableWarning
            onInput={(e) => setText((e.currentTarget.textContent ?? "").trim())}
            onBlur={commit}
            className="cursor-text whitespace-pre-wrap text-[15px] leading-relaxed outline-none focus:text-foreground"
          >
            {segment.text}
          </div>
        ) : (
          <p
            ref={textRef as React.Ref<HTMLParagraphElement>}
            className="whitespace-pre-wrap text-[15px] leading-relaxed"
          >
            {segment.text}
          </p>
        )}
      </div>
    </li>
  );
}

function findActive(segments: Segment[], t?: number): number {
  if (t == null) return -1;
  for (let i = 0; i < segments.length; i++) {
    if (t >= segments[i].start && t <= segments[i].end + 0.05) return i;
  }
  return -1;
}

/**
 * Return the character offset within ``container`` that corresponds to the
 * point ``(x, y)`` in viewport coordinates, or ``null`` if the browser can't
 * determine one. We use caretPositionFromPoint (spec) with a caretRangeFromPoint
 * fallback (WebKit/Chromium legacy). The returned offset is cumulative across
 * all text nodes under ``container``, not just the one the click landed on.
 */
function charOffsetFromPoint(
  container: Node,
  x: number,
  y: number,
): number | null {
  type CaretPos = { offsetNode: Node; offset: number };
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => CaretPos | null;
  };

  let node: Node | null = null;
  let offsetInNode = 0;

  if (typeof doc.caretPositionFromPoint === "function") {
    const pos = doc.caretPositionFromPoint(x, y);
    if (pos) {
      node = pos.offsetNode;
      offsetInNode = pos.offset;
    }
  } else if (typeof document.caretRangeFromPoint === "function") {
    const range = document.caretRangeFromPoint(x, y);
    if (range) {
      node = range.startContainer;
      offsetInNode = range.startOffset;
    }
  }

  if (!node) return null;

  // Walk all text nodes under the container in document order, summing their
  // lengths until we hit the node the caret landed in.
  let total = 0;
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    if (current === node) return total + offsetInNode;
    total += current.textContent?.length ?? 0;
    current = walker.nextNode();
  }
  return null;
}
