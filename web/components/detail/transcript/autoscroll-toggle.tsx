"use client";

import { AlignVerticalJustifyCenter } from "lucide-react";

export function AutoscrollToggle({
  enabled,
  onChange,
}: {
  enabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!enabled)}
      className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11.5px] transition-colors"
      style={{
        background: enabled ? "rgba(0,226,142,0.08)" : "var(--surface)",
        border: `1px solid ${enabled ? "rgba(0,226,142,0.4)" : "var(--border)"}`,
        color: enabled ? "var(--accent)" : "var(--muted)",
      }}
      title={enabled ? "Autoscroll on — click to disable" : "Autoscroll off — click to enable"}
      aria-pressed={enabled}
    >
      <AlignVerticalJustifyCenter size={13} />
      Autoscroll
    </button>
  );
}
