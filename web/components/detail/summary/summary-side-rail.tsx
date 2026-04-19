"use client";

import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import { formatDuration } from "@/lib/format";
import { speakerColor, speakerLabel } from "@/lib/speakers";

function MetaRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <dt style={{ color: "var(--muted-2)" }}>{label}</dt>
      <dd className={`font-semibold${mono ? " font-mono tabular-nums" : ""}`}>{value}</dd>
    </div>
  );
}

export function SummarySideRail({
  durationSec,
  segments,
  chapters,
  highlights,
  speakers,
  language,
  onJumpHighlight,
}: {
  durationSec: number | null;
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  speakers: { id: string; pct: number }[];
  language: string | null;
  onJumpHighlight: (sec: number) => void;
}) {
  let words = 0;
  for (const s of segments) {
    words += s.text.trim().split(/\s+/).filter(Boolean).length;
  }
  const readingMin = Math.max(1, Math.round(words / 220));

  return (
    <div
      className="sticky self-start flex flex-col gap-4"
      style={{ top: "180px", maxHeight: "calc(100vh - 200px)" }}
    >
      {/* At a glance */}
      <div
        className="rounded-xl p-4"
        style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}
      >
        <div
          className="text-[10px] font-semibold uppercase tracking-wider"
          style={{ color: "var(--muted-2)" }}
        >
          At a glance
        </div>
        <dl className="mt-3 flex flex-col gap-2.5 text-[12px]">
          <MetaRow label="Duration" value={formatDuration(durationSec)} mono />
          <MetaRow label="Words" value={words.toLocaleString()} mono />
          <MetaRow label="Speakers" value={String(speakers.length)} />
          <MetaRow label="Language" value={language ?? "—"} />
          <MetaRow label="Chapters" value={String(chapters.length)} />
          <MetaRow label="Reading time" value={`~${readingMin} min`} />
        </dl>
      </div>

      {/* Pull quotes */}
      {highlights.length > 0 && (
        <div
          className="rounded-xl p-4"
          style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}
        >
          <div
            className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--muted-2)" }}
          >
            <span>Pull quotes</span>
          </div>
          <div className="mt-3 flex flex-col gap-3">
            {highlights.slice(0, 3).map((h, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onJumpHighlight(h.start)}
                className="rounded-lg p-2.5 text-left transition"
                style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
                onMouseEnter={(e) =>
                  (e.currentTarget.style.borderColor = "var(--accent)")
                }
                onMouseLeave={(e) =>
                  (e.currentTarget.style.borderColor = "var(--border)")
                }
              >
                <p
                  className="text-[12.5px] italic leading-relaxed"
                  style={{ color: "var(--foreground)" }}
                >
                  <span style={{ color: "var(--accent)" }}>"</span>
                  {h.text}
                  <span style={{ color: "var(--accent)" }}>"</span>
                </p>
                <div
                  className="mt-1.5 font-mono text-[10px] font-semibold"
                  style={{ color: "var(--muted-2)" }}
                >
                  {formatDuration(h.start)}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Speakers */}
      {speakers.length > 0 && (
        <div
          className="rounded-xl p-4"
          style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}
        >
          <div
            className="text-[10px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--muted-2)" }}
          >
            Speakers
          </div>
          <div className="mt-3 flex flex-col gap-2">
            {speakers.map((sp) => (
              <div key={sp.id} className="flex items-center gap-2 text-[12px]">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: speakerColor(sp.id) }}
                />
                <span className="font-semibold">{speakerLabel(sp.id)}</span>
                <span
                  className="ml-auto font-mono text-[10.5px]"
                  style={{ color: "var(--muted-2)" }}
                >
                  {sp.pct}%
                </span>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="mt-3 w-full rounded py-1.5 text-[11px] font-medium transition"
            style={{ color: "var(--accent)", background: "rgba(0,226,142,0.08)" }}
          >
            Rename speakers
          </button>
        </div>
      )}
    </div>
  );
}
