// web/components/ui/dialog.tsx
"use client";

import { useEffect, useRef } from "react";

export function Dialog({
  open,
  onClose,
  children,
  labelledBy,
  maxWidth = 560,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  labelledBy?: string;
  maxWidth?: number;
}) {
  const contentRef = useRef<HTMLDivElement>(null);

  // Escape key closes.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Focus trap: auto-focus first focusable on open.
  useEffect(() => {
    if (!open || !contentRef.current) return;
    const focusables = contentRef.current.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])',
    );
    focusables[0]?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{
        background: "color-mix(in srgb, var(--bg) 70%, transparent)",
        backdropFilter: "blur(8px)",
      }}
      onClick={onClose}
    >
      <div
        ref={contentRef}
        onClick={(e) => e.stopPropagation()}
        className="modal-in relative w-full rounded-2xl overflow-hidden"
        style={{
          maxWidth,
          background: "var(--surface)",
          border: "1px solid var(--border)",
          boxShadow:
            "0 30px 80px -20px rgba(0,0,0,0.5), 0 0 0 1px color-mix(in srgb, var(--fg) 3%, transparent)",
        }}
      >
        {children}
      </div>
    </div>
  );
}
