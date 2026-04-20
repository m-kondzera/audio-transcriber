"use client";

import { useEffect, useRef, useState } from "react";

type PopoverProps = {
  trigger: (opts: { open: boolean; toggle: () => void }) => React.ReactNode;
  content: (opts: { close: () => void }) => React.ReactNode;
  /** Position relative to the trigger. */
  placement?: "bottom-end" | "bottom-start" | "top-end" | "top-start";
};

export function Popover({ trigger, content, placement = "bottom-end" }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Click-outside to close.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const pos: React.CSSProperties =
    placement === "bottom-end" ? { right: 0, top: "100%", marginTop: 6 } :
    placement === "bottom-start" ? { left: 0, top: "100%", marginTop: 6 } :
    placement === "top-end" ? { right: 0, bottom: "100%", marginBottom: 6 } :
    { left: 0, bottom: "100%", marginBottom: 6 };

  return (
    <div ref={ref} className="relative inline-block">
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open ? (
        <div
          className="absolute z-40 animate-in"
          style={{
            ...pos,
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
          }}
        >
          {content({ close: () => setOpen(false) })}
        </div>
      ) : null}
    </div>
  );
}
