"use client";

import { Check } from "lucide-react";
import type { CSSProperties, MouseEvent } from "react";

export function Checkbox({
  checked,
  onChange,
  onClick,
  disabled,
  className,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  onClick?: (e: MouseEvent<HTMLLabelElement>) => void;
  disabled?: boolean;
  className?: string;
  ariaLabel: string;
}) {
  return (
    <label
      onClick={onClick}
      className={[
        "relative inline-flex h-4 w-4 shrink-0 items-center justify-center align-middle",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className ?? "",
      ].join(" ")}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
        aria-label={ariaLabel}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none flex h-4 w-4 items-center justify-center rounded-[4px] border transition-colors peer-focus-visible:ring-2"
        style={{
          background: checked ? "var(--accent)" : "transparent",
          borderColor: checked ? "var(--accent)" : "var(--border)",
          ["--tw-ring-color" as string]:
            "color-mix(in srgb, var(--accent) 35%, transparent)",
        } as CSSProperties}
      >
        {checked ? (
          <Check size={12} strokeWidth={3} style={{ color: "var(--accent-fg)" }} />
        ) : null}
      </span>
    </label>
  );
}
