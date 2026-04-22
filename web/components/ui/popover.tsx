"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type PopoverProps = {
  trigger: (opts: { open: boolean; toggle: () => void }) => React.ReactNode;
  content: (opts: { close: () => void }) => React.ReactNode;
  /** Position relative to the trigger. */
  placement?: "bottom-end" | "bottom-start" | "top-end" | "top-start";
};

export function Popover({ trigger, content, placement = "bottom-end" }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties>({});
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const calcPosition = useCallback(() => {
    if (!triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
    const s: React.CSSProperties = { position: "fixed" };
    if (placement === "bottom-start" || placement === "bottom-end") {
      s.top = r.bottom + 6;
    } else {
      s.bottom = window.innerHeight - r.top + 6;
    }
    if (placement === "bottom-start" || placement === "top-start") {
      s.left = r.left;
    } else {
      s.right = window.innerWidth - r.right;
    }
    setPanelStyle(s);
  }, [placement]);

  useEffect(() => {
    if (!open) return;
    calcPosition();
    const onDown = (e: MouseEvent) => {
      if (
        triggerRef.current?.contains(e.target as Node) ||
        panelRef.current?.contains(e.target as Node)
      ) return;
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onEsc);
    window.addEventListener("scroll", calcPosition, true);
    window.addEventListener("resize", calcPosition);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onEsc);
      window.removeEventListener("scroll", calcPosition, true);
      window.removeEventListener("resize", calcPosition);
    };
  }, [open, calcPosition]);

  const panel = open ? (
    <div
      ref={panelRef}
      className="z-[9999] animate-in"
      style={{
        ...panelStyle,
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: 12,
        boxShadow: "0 16px 40px rgba(0,0,0,0.4)",
      }}
    >
      {content({ close: () => setOpen(false) })}
    </div>
  ) : null;

  return (
    <div ref={triggerRef} className="relative inline-block">
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {typeof window !== "undefined" && createPortal(panel, document.body)}
    </div>
  );
}
