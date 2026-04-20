// web/components/detail/summary/quotes.tsx
import { Quote as QuoteIcon } from "lucide-react";
import type { Highlight } from "@/lib/insights";
import { formatDuration } from "@/lib/format";

export function Quotes({ highlights }: { highlights: Highlight[] }) {
  if (highlights.length === 0) {
    return (
      <div
        className="p-6 rounded-xl text-center text-[12.5px]"
        style={{
          background: "var(--surface)",
          border: "1px dashed var(--border)",
          color: "var(--muted)",
        }}
      >
        No quotes yet. Click Regenerate on the Highlights tab.
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {highlights.map((q, i) => (
        <div
          key={i}
          className="p-5 rounded-xl relative"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <QuoteIcon
            size={20}
            style={{
              color: "color-mix(in srgb, var(--accent) 50%, transparent)",
              position: "absolute",
              top: 14,
              left: 14,
            }}
          />
          <p
            className="font-serif italic text-[18px] leading-snug pl-7"
            style={{ color: "var(--fg)" }}
          >
            {`\u201C${q.text}\u201D`}
          </p>
          <div
            className="pl-7 mt-2 font-mono text-[11px]"
            style={{ color: "var(--accent)" }}
          >
            {formatDuration(q.start)}
          </div>
        </div>
      ))}
    </div>
  );
}
