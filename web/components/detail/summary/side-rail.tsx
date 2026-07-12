import type { BigSummary } from "@/lib/big-summary";
import type { Highlight } from "@/lib/insights";
import { formatDuration, formatNumber } from "@/lib/format";

export function SideRail({
  summary,
  highlights,
  durationSec,
  language,
  speakerCount,
  chapterCount,
}: {
  summary: BigSummary;
  highlights: Highlight[];
  durationSec: number | null;
  language: string | null;
  speakerCount: number;
  chapterCount: number;
}) {
  const words = (summary.tldrLong ?? summary.tldr).trim().split(/\s+/).length;
  const readingMin = Math.max(1, Math.round(words / 220));
  const stats: { label: string; value: string; mono: boolean }[] = [
    { label: "Duration",     value: durationSec ? formatDuration(durationSec) : "—", mono: true },
    { label: "Words",        value: formatNumber(words),                               mono: true },
    { label: "Speakers",     value: String(speakerCount),                              mono: true },
    { label: "Language",     value: (language ?? "—").toUpperCase(),                   mono: true },
    { label: "Chapters",     value: String(chapterCount),                              mono: true },
    { label: "Reading time", value: `~${readingMin} min`,                              mono: false },
  ];

  return (
    <aside className="w-[260px] shrink-0 space-y-4">
      <div
        className="p-4 rounded-xl"
        style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
      >
        <div
          className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-3"
          style={{ color: "var(--muted)" }}
        >
          At a glance
        </div>
        <div className="space-y-2">
          {stats.map((s) => (
            <div key={s.label} className="flex items-baseline justify-between">
              <span className="text-[12px]" style={{ color: "var(--muted)" }}>
                {s.label}
              </span>
              <span
                className={`text-[12.5px] ${s.mono ? "font-mono tabular-nums" : ""} font-semibold`}
                style={{ color: "var(--fg)" }}
              >
                {s.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {highlights.length > 0 ? (
        <div
          className="p-4 rounded-xl"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <div
            className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-3"
            style={{ color: "var(--muted)" }}
          >
            Full quotes
          </div>
          <div className="space-y-3">
            {highlights.map((h, i) => (
              <div key={i} className="text-[12px] leading-relaxed">
                <div className="font-serif-italic" style={{ color: "var(--fg)" }}>
                  {`\u201C${h.text}\u201D`}
                </div>
                <div
                  className="mt-0.5 font-mono text-[10.5px]"
                  style={{ color: "var(--accent)" }}
                >
                  {formatDuration(h.start)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
