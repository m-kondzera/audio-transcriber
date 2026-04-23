"use client";

import { AlignVerticalJustifyCenter, ArrowDown } from "lucide-react";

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
      className={
        "flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11.5px] transition-colors cursor-pointer " +
        (enabled
          ? "bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_22%,transparent)]"
          : "bg-[var(--surface)] hover:bg-[var(--surface-2)]")
      }
      style={{
        border: `1px solid ${enabled ? "color-mix(in srgb, var(--accent) 40%, transparent)" : "var(--border)"}`,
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

export function ResumeAutoscrollPill({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="fixed bottom-28 right-8 flex items-center gap-1.5 h-8 px-3 rounded-full text-[12px] font-medium shadow-lg transition-colors cursor-pointer"
      style={{
        background: "var(--accent)",
        color: "var(--background)",
      }}
    >
      <ArrowDown size={13} />
      Resume autoscroll
    </button>
  );
}
