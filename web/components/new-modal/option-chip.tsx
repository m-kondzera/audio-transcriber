"use client";

import { Languages, Users } from "lucide-react";

type Kind = "translate" | "diarize";

export function OptionChip({
  kind,
  checked,
  onClick,
  disabled,
  label,
}: {
  kind: Kind;
  checked: boolean;
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  const Icon = kind === "translate" ? Languages : Users;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex-1 h-10 px-3 flex items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold transition-all disabled:opacity-35 disabled:cursor-not-allowed"
      style={{
        background: checked
          ? "color-mix(in srgb, var(--accent) 14%, transparent)"
          : "var(--surface-2)",
        border: checked
          ? "1px solid color-mix(in srgb, var(--accent) 50%, transparent)"
          : "1px solid var(--border)",
        color: checked ? "var(--accent)" : "var(--muted)",
      }}
    >
      <Icon size={12} />
      {label}
    </button>
  );
}
