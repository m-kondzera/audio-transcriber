// web/components/detail/summary/actions.tsx
"use client";

import { Check } from "lucide-react";
import type { BigSummary } from "@/lib/big-summary";

export function Actions({
  summary,
  actionsState,
  onToggle,
}: {
  summary: BigSummary;
  actionsState: Record<string, boolean>;
  onToggle: (index: number, next: boolean) => void;
}) {
  return (
    <div className="space-y-2">
      {summary.actions.map((a, i) => {
        const done = !!actionsState[String(i)];
        return (
          <div
            key={i}
            className="flex items-start gap-3 p-4 rounded-xl"
            style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
          >
            <button
              type="button"
              onClick={() => onToggle(i, !done)}
              className="h-5 w-5 shrink-0 mt-0.5 rounded flex items-center justify-center"
              style={{
                border: done
                  ? "1.5px solid var(--accent)"
                  : "1.5px solid var(--border)",
                background: done ? "var(--accent)" : "transparent",
                color: done ? "var(--accent-fg)" : "transparent",
              }}
              aria-pressed={done}
              aria-label={done ? "Mark not done" : "Mark done"}
            >
              <Check size={11} />
            </button>
            <span
              className="text-[13.5px] leading-relaxed"
              style={{
                color: "var(--fg)",
                textDecoration: done ? "line-through" : "none",
                opacity: done ? 0.6 : 1,
              }}
            >
              {a.text}
            </span>
          </div>
        );
      })}
    </div>
  );
}
