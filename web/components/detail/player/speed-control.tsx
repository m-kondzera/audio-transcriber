// web/components/detail/player/speed-control.tsx
"use client";

import { ChevronDown } from "lucide-react";
import { Popover } from "@/components/ui/popover";

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
type Speed = typeof SPEEDS[number];

export function SpeedControl({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: Speed) => void;
}) {
  const formatted = value.toFixed(2).replace(/\.?0+$/, "");
  return (
    <Popover
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className="h-9 px-2.5 rounded-lg text-[12px] font-mono font-semibold tabular-nums flex items-center gap-1 transition-colors cursor-pointer bg-[var(--surface-2)] hover:bg-[var(--border)]"
          style={{
            border: "1px solid var(--border)",
            color: "var(--fg)",
          }}
        >
          {formatted}×
          <ChevronDown size={11} style={{ color: "var(--muted)" }} />
        </button>
      )}
      content={({ close }) => (
        <div>
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { onChange(s); close(); }}
              className="block w-[72px] text-right px-3 py-1.5 text-[12px] font-mono cursor-pointer hover:bg-[var(--surface-2)]"
              style={{ color: s === value ? "var(--accent)" : "var(--fg)" }}
            >
              {s}×
            </button>
          ))}
        </div>
      )}
    />
  );
}
