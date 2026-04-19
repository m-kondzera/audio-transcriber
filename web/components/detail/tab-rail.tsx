"use client";
import type { DetailTab } from "./use-detail-state";

export function TabRail({
  active, counts, onChange,
}: {
  active: DetailTab;
  counts: { transcript: number; chapters: number; highlights: number };
  onChange: (t: DetailTab) => void;
}) {
  const tabs: { id: DetailTab; label: string; count?: number }[] = [
    { id: "summary", label: "Summary" },
    { id: "transcript", label: "Transcript", count: counts.transcript },
    { id: "chapters", label: "Chapters", count: counts.chapters },
    { id: "highlights", label: "Highlights", count: counts.highlights },
  ];
  return (
    <div className="border-b border-[var(--overlay-1)] px-6 pt-6">
      <div className="flex items-center gap-7 text-[13px] font-semibold">
        {tabs.map((o) => {
          const isActive = active === o.id;
          return (
            <button
              key={o.id}
              onClick={() => onChange(o.id)}
              className={
                "relative pb-2.5 transition-colors " +
                (isActive
                  ? "text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-sm after:bg-accent"
                  : "text-muted hover:text-foreground")
              }
            >
              {o.label}
              {o.count != null ? (
                <span className="ml-1.5 text-[11px] font-medium text-muted/70">
                  {o.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
