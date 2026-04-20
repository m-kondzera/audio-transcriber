// web/components/detail/summary/qa.tsx
import type { BigSummary } from "@/lib/big-summary";

export function QA({ summary }: { summary: BigSummary }) {
  return (
    <div className="space-y-3">
      {summary.questions.map((q, i) => (
        <div
          key={i}
          className="p-4 rounded-xl"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <div className="flex items-start gap-2.5 mb-2">
            <span
              className="font-mono text-[10px] font-bold mt-1 px-1.5 py-0.5 rounded"
              style={{
                background: "color-mix(in srgb, var(--lilac) 20%, transparent)",
                color: "var(--lilac)",
              }}
            >
              Q
            </span>
            <span className="font-semibold text-[13.5px]" style={{ color: "var(--fg)" }}>
              {q}
            </span>
          </div>
        </div>
      ))}
      {summary.questions.length === 0 ? (
        <EmptyPanel label="No questions captured for this transcript." />
      ) : null}
    </div>
  );
}

function EmptyPanel({ label }: { label: string }) {
  return (
    <div
      className="p-6 rounded-xl text-center text-[12.5px]"
      style={{
        background: "var(--surface)",
        border: "1px dashed var(--border)",
        color: "var(--muted)",
      }}
    >
      {label}
    </div>
  );
}
