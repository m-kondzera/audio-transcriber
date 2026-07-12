"use client";

import type { Segment } from "@/lib/segments";
import type { TranslatedSegment } from "@/lib/translation";
import { TranscriptSegment } from "./segment";
import type { TranscriptView } from "./types";

export function RowsView({
  segments,
  translatedByIndex,
  view,
  onSeek,
  activeIndex,
  currentTime,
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
  currentTime: number;
  matchesBySegment: Map<number, Array<{ start: number; length: number }>>;
  activeMatchIndex: number;
  allMatches: Array<{ segmentIndex: number; start: number; length: number }>;
  registerSegmentRef: (index: number, el: HTMLElement | null) => void;
}) {
  return (
    <div className="space-y-1">
      {segments.map((s, originalIndex) => {
        const t = translatedByIndex.get(originalIndex);
        const segMatches = matchesBySegment.get(originalIndex) ?? [];
        return (
          <div
            key={`${originalIndex}-${s.start}`}
            ref={(el) => { registerSegmentRef(originalIndex, el); }}
          >
            <TranscriptSegment
              index={originalIndex}
              original={s.text}
              translated={t?.text ?? null}
              translatedFailed={!!t?.failed}
              speaker={s.speaker ?? null}
              start={s.start}
              view={view}
              onSeek={onSeek}
              isActive={originalIndex === activeIndex}
              words={s.words}
              activeTime={originalIndex === activeIndex ? currentTime : null}
              matches={segMatches.map((m) => {
                const isActive =
                  activeMatchIndex >= 0 &&
                  allMatches[activeMatchIndex]?.segmentIndex === originalIndex &&
                  allMatches[activeMatchIndex]?.start === m.start;
                return { ...m, isActiveMatch: isActive };
              })}
            />
          </div>
        );
      })}
    </div>
  );
}
