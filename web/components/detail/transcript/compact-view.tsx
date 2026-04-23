"use client";

import { useMemo } from "react";
import type { Segment } from "@/lib/segments";
import type { TranslatedSegment } from "@/lib/translation";
import { SegmentSpan } from "./segment-span";
import type { TranscriptView } from "./types";

type SpeakerRun = {
  speaker: string | null;
  items: Array<{ segment: Segment; index: number }>;
};

function groupBySpeaker(segments: Segment[]): SpeakerRun[] {
  const groups: SpeakerRun[] = [];
  segments.forEach((segment, index) => {
    const speaker = segment.speaker ?? null;
    const last = groups[groups.length - 1];
    if (last && last.speaker === speaker) {
      last.items.push({ segment, index });
    } else {
      groups.push({ speaker, items: [{ segment, index }] });
    }
  });
  return groups;
}

export function CompactView({
  segments,
  translatedByIndex,
  view,
  onSeek,
  activeIndex,
  matchesBySegment,
  activeMatchIndex,
  allMatches,
  registerSegmentRef,
}: {
  segments: Segment[];
  translatedByIndex: Map<number, TranslatedSegment>;
  view: TranscriptView;
  onSeek: (sec: number) => void;
  activeIndex: number;
  matchesBySegment: Map<number, Array<{ start: number; length: number }>>;
  activeMatchIndex: number;
  allMatches: Array<{ segmentIndex: number; start: number; length: number }>;
  registerSegmentRef: (index: number, el: HTMLElement | null) => void;
}) {
  const groups = useMemo(() => groupBySpeaker(segments), [segments]);

  return (
    <article
      className="max-w-[72ch] text-[15px] leading-[1.7]"
      style={{ color: "var(--fg)" }}
    >
      {groups.map((group) => (
        <p key={group.items[0].index} className="mb-5">
          {group.speaker ? (
            <span
              className="block mb-1 text-[10.5px] font-mono font-semibold uppercase tracking-wide"
              style={{ color: "var(--muted)" }}
            >
              {group.speaker}
            </span>
          ) : null}
          {group.items.map(({ segment, index }) => {
            const t = translatedByIndex.get(index);
            const segMatches = matchesBySegment.get(index) ?? [];
            const matches = segMatches.map((m) => {
              const isActiveMatch =
                activeMatchIndex >= 0 &&
                allMatches[activeMatchIndex]?.segmentIndex === index &&
                allMatches[activeMatchIndex]?.start === m.start;
              return { ...m, isActiveMatch };
            });
            // view is narrowed to "original" | "translated" in practice —
            // effectiveLayout in tab.tsx forces Rows when view === "sidebyside".
            const text =
              view === "translated" ? (t?.text ?? segment.text) : segment.text;
            const translatedFailed = view === "translated" && !!t?.failed;
            return (
              <SegmentSpan
                key={`${index}-${segment.start}`}
                index={index}
                start={segment.start}
                text={text}
                matches={matches}
                translatedFailed={translatedFailed}
                isActive={index === activeIndex}
                onSeek={onSeek}
                registerRef={registerSegmentRef}
              />
            );
          })}
        </p>
      ))}
    </article>
  );
}
