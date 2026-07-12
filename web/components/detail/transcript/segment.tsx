"use client";

import { memo, useMemo } from "react";
import { Check, Copy, Play, X } from "lucide-react";
import { formatDuration } from "@/lib/format";
import type { Word } from "@/lib/segments";
import { mapWordsToText } from "@/lib/word-map";
import { renderWithMatches, renderWordSpans } from "./segment-helpers";
import { useCopyFeedback } from "../use-copy-feedback";
import type { TranscriptView } from "./types";

function TranscriptSegmentImpl({
  index,
  original,
  translated,
  translatedFailed,
  speaker,
  start,
  view,
  onSeek,
  isActive,
  matches,
  words,
  activeTime,
}: {
  index: number;
  original: string;
  translated: string | null;
  translatedFailed: boolean;
  speaker: string | null;
  start: number;
  view: TranscriptView;
  onSeek: (sec: number) => void;
  isActive: boolean;
  matches: Array<{ start: number; length: number; isActiveMatch: boolean }>;
  words?: Word[];
  // Playback position while this row is active, else null. Only the active
  // row receives ticks, so the memo comparator keeps the rest of the list
  // from re-rendering.
  activeTime: number | null;
}) {
  void index;
  // Word→char-range mapping for word-level seek/highlight. Empty when the
  // backend produced no word timestamps or the text was edited (mapping
  // bails) — rendering then falls back to plain text.
  const mappedWords = useMemo(
    () => (words && words.length > 0 ? mapWordsToText(original, words) : []),
    [original, words],
  );
  const useWordSpans = mappedWords.length > 0 && matches.length === 0;
  const { copy, status: copyStatus } = useCopyFeedback();
  const CopyIcon = copyStatus === "copied" ? Check : copyStatus === "failed" ? X : Copy;
  const copyColor =
    copyStatus === "copied"
      ? "var(--accent)"
      : copyStatus === "failed"
      ? "var(--danger)"
      : "var(--muted)";
  const copyTitle =
    copyStatus === "copied" ? "Copied" : copyStatus === "failed" ? "Copy failed" : "Copy";
  const copyActive = copyStatus !== "idle";
  const handleRowClick = () => {
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) return;
    onSeek(start);
  };
  return (
    <div
      className={[
        "group flex gap-3 p-3 rounded-lg transition-colors cursor-pointer",
        isActive
          ? "bg-[rgba(0,226,142,0.06)] border border-[rgba(0,226,142,0.4)]"
          : "border border-transparent hover:bg-[var(--surface)]",
      ].join(" ")}
      onClick={handleRowClick}
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onSeek(start); }}
        className="shrink-0 font-mono text-[10.5px] tabular-nums h-6 px-2 flex items-center gap-1 rounded self-start transition-colors"
        style={{ background: "var(--surface-2)", color: "var(--accent)" }}
        aria-label={`Jump to ${formatDuration(start)}`}
      >
        <Play size={9} />
        {formatDuration(start)}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-0.5">
          {speaker ? (
            <span
              className="text-[10.5px] font-mono font-semibold"
              style={{ color: "var(--muted)" }}
            >
              {speaker}
            </span>
          ) : null}
        </div>

        {view === "original" ? (
          <p className="text-[15px] leading-[1.65]" style={{ color: "var(--fg)" }}>
            {useWordSpans
              ? renderWordSpans(original, mappedWords, activeTime, onSeek)
              : renderWithMatches(original, matches)}
          </p>
        ) : null}

        {view === "translated" ? (
          <p
            className="text-[15px] leading-[1.65]"
            style={{
              color: translatedFailed ? "var(--muted)" : "var(--fg)",
              fontStyle: translatedFailed ? "italic" : "normal",
            }}
          >
            {translated ?? original}
          </p>
        ) : null}

        {view === "sidebyside" ? (
          <div className="grid grid-cols-2 gap-5">
            <p className="text-[14px] leading-[1.65]" style={{ color: "var(--fg)" }}>{original}</p>
            <p
              className={`text-[14px] leading-[1.65] pl-3 ${translated && !translatedFailed ? "" : "italic"}`}
              style={{
                color: translatedFailed
                  ? "var(--danger)"
                  : translated
                    ? "var(--fg)"
                    : "var(--muted)",
                borderLeft: `2px solid color-mix(in srgb, ${
                  translatedFailed ? "var(--danger)" : "var(--accent)"
                } ${translated && !translatedFailed ? "45%" : "25%"}, transparent)`,
              }}
            >
              {translated ?? (translatedFailed ? "Translation failed for this segment" : "—")}
            </p>
          </div>
        ) : null}
      </div>

      <div
        className={
          "transition-opacity flex gap-1 " +
          (copyActive ? "opacity-100" : "opacity-0 group-hover:opacity-100")
        }
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            copy(view === "translated" ? (translated ?? original) : original);
          }}
          className={
            "h-6 w-6 flex items-center justify-center rounded cursor-pointer transition-colors " +
            (copyStatus === "copied"
              ? "bg-[color-mix(in_srgb,var(--accent)_14%,transparent)]"
              : copyStatus === "failed"
              ? "bg-[color-mix(in_srgb,var(--danger)_14%,transparent)]"
              : "hover:bg-[var(--surface-2)]")
          }
          style={{ color: copyColor }}
          title={copyTitle}
          aria-label={copyTitle === "Copy" ? "Copy segment" : copyTitle}
        >
          <CopyIcon size={11} />
        </button>
      </div>
    </div>
  );
}

type SegmentProps = Parameters<typeof TranscriptSegmentImpl>[0];

// Memoized: playback ticks re-render the whole list from the parent, but a
// tick only changes `isActive` on the two boundary rows. `matches` is a
// fresh array each render, so compare it by content, not identity.
export const TranscriptSegment = memo(TranscriptSegmentImpl, (prev: SegmentProps, next: SegmentProps) => {
  return (
    prev.index === next.index &&
    prev.original === next.original &&
    prev.translated === next.translated &&
    prev.translatedFailed === next.translatedFailed &&
    prev.speaker === next.speaker &&
    prev.start === next.start &&
    prev.view === next.view &&
    prev.onSeek === next.onSeek &&
    prev.isActive === next.isActive &&
    prev.words === next.words &&
    prev.activeTime === next.activeTime &&
    prev.matches.length === next.matches.length &&
    prev.matches.every((m, i) => {
      const n = next.matches[i];
      return m.start === n.start && m.length === n.length && m.isActiveMatch === n.isActiveMatch;
    })
  );
});
