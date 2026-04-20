"use client";

import { useState } from "react";

export function Tooltip({
  label,
  children,
  side = "bottom",
}: {
  label: string;
  children: React.ReactElement;
  side?: "top" | "bottom";
}) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open ? (
        <span
          role="tooltip"
          className="absolute left-1/2 -translate-x-1/2 px-2 py-1 text-[11px] font-medium rounded pointer-events-none whitespace-nowrap z-50"
          style={{
            background: "var(--surface-2)",
            color: "var(--fg)",
            border: "1px solid var(--border)",
            top: side === "bottom" ? "calc(100% + 6px)" : "auto",
            bottom: side === "top" ? "calc(100% + 6px)" : "auto",
          }}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
