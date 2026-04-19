"use client";

import type { ActionsState } from "@/lib/big-summary";

export function ActionsSection({
  actions,
  actionsState,
  onToggle,
}: {
  actions: { text: string }[];
  actionsState: ActionsState;
  onToggle: (index: number) => void;
}) {
  const openCount = actions.filter((_, i) => !actionsState[String(i)]).length;

  return (
    <div className="max-w-3xl">
      <div className="flex items-center gap-3">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-md"
          style={{ background: "rgba(0,226,142,0.1)", color: "var(--accent)" }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <h2 className="text-[12px] font-bold uppercase tracking-[0.15em]">
          Action items · {openCount} open
        </h2>
        <div className="h-px flex-1" style={{ background: "var(--border)" }} />
      </div>
      <div className="mt-4 flex flex-col gap-2">
        {actions.map((a, i) => {
          const done = actionsState[String(i)] === true;
          return (
            <label
              key={i}
              className="flex cursor-pointer items-start gap-3 rounded-lg p-3 transition"
              style={{
                background: "var(--overlay-1)",
                border: "1px solid var(--overlay-2)",
                opacity: done ? 0.5 : 1,
              }}
            >
              <input
                type="checkbox"
                checked={done}
                onChange={() => onToggle(i)}
                className="mt-0.5"
              />
              <span
                className="text-[14px]"
                style={{ textDecoration: done ? "line-through" : "none" }}
              >
                {a.text}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
