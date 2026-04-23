"use client";

import type { ReactNode } from "react";
import { AlignJustify, Rows3 } from "lucide-react";

export type Layout = "compact" | "rows";

export function LayoutToggle({
  layout,
  onChange,
  forcedRows = false,
}: {
  layout: Layout;
  onChange: (next: Layout) => void;
  forcedRows?: boolean;
}) {
  const effective: Layout = forcedRows ? "rows" : layout;
  return (
    <div
      role="group"
      aria-label="Transcript layout"
      className="flex p-0.5 rounded-lg"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
      title={forcedRows ? "Side-by-side always uses rows" : undefined}
    >
      <Seg
        active={effective === "compact"}
        onClick={() => onChange("compact")}
        icon={<AlignJustify size={13} />}
        label="Compact"
      />
      <Seg
        active={effective === "rows"}
        onClick={() => onChange("rows")}
        icon={<Rows3 size={13} />}
        label="Rows"
      />
    </div>
  );
}

function Seg({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex items-center gap-1.5 h-7 px-2 rounded-md text-[11.5px] font-medium transition-all cursor-pointer ${active ? "" : "text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"}`}
      style={
        active
          ? { background: "var(--surface-2)", color: "var(--fg)" }
          : undefined
      }
    >
      {icon}
      {label}
    </button>
  );
}
