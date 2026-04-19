"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
  description?: string;
};

export function Select({
  value,
  onChange,
  options,
  className = "",
  placeholder = "Select…",
  align = "start",
  minWidth,
}: {
  value: string;
  onChange: (v: string) => void;
  options: SelectOption[];
  className?: string;
  placeholder?: string;
  align?: "start" | "end";
  minWidth?: number;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = options.find((o) => o.value === value);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-3 py-1.5 text-left text-[12px] font-medium text-foreground outline-none transition hover:border-foreground/20 focus:border-accent/50 focus:ring-2 focus:ring-accent/20"
      >
        <span className="truncate">
          {current?.label ?? <span className="text-muted">{placeholder}</span>}
        </span>
        <ChevronDown
          className={
            "h-3.5 w-3.5 shrink-0 text-muted transition-transform " +
            (open ? "rotate-180" : "")
          }
        />
      </button>

      {open ? (
        <ul
          role="listbox"
          className={
            "absolute top-full z-50 mt-1 max-h-72 overflow-auto rounded-lg border border-border bg-surface p-1 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.7)] " +
            (align === "end" ? "right-0" : "left-0")
          }
          style={{ minWidth: minWidth ?? "100%" }}
        >
          {options.map((o) => {
            const active = o.value === value;
            return (
              <li key={o.value} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  className={
                    "flex w-full items-start gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] transition " +
                    (active
                      ? "bg-accent/10 text-accent"
                      : "text-foreground hover:bg-[var(--overlay-1)]")
                  }
                >
                  <Check
                    className={
                      "mt-0.5 h-3.5 w-3.5 shrink-0 " +
                      (active ? "opacity-100" : "opacity-0")
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{o.label}</span>
                    {o.description ? (
                      <span className="block truncate text-[11px] text-muted/80">
                        {o.description}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
