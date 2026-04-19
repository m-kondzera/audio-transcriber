"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";

type ModalProps = {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  labelledBy?: string;
};

export function Modal({ open, onClose, children, labelledBy }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === ref.current) onClose();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={onClose}
      onClick={handleBackdropClick}
      className="
        m-auto w-[min(92vw,440px)] rounded-2xl p-0 text-foreground outline-none
        bg-transparent backdrop:bg-black/50 backdrop:backdrop-blur-sm
        open:opacity-100 open:translate-y-0
        opacity-0 -translate-y-1
        transition-all duration-200 ease-out
        starting:open:opacity-0 starting:open:-translate-y-1
      "
    >
      <div
        className="
          glass-panel relative overflow-hidden rounded-2xl
          shadow-[0_20px_60px_-15px_rgba(79,70,229,0.35),0_0_0_1px_rgba(255,255,255,0.04)_inset]
        "
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/40 to-transparent"
        />
        {children}
      </div>
    </dialog>
  );
}

export function ModalHeader({
  title,
  description,
  icon,
  id,
  onClose,
  tone = "neutral",
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  id?: string;
  onClose?: () => void;
  tone?: "neutral" | "danger";
}) {
  return (
    <div className="flex items-start gap-4 px-6 pt-6 pb-4">
      {icon && (
        <div
          className={
            tone === "danger"
              ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger ring-1 ring-inset ring-danger/20"
              : "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-600/20 text-indigo-300 ring-1 ring-inset ring-indigo-400/20"
          }
        >
          {icon}
        </div>
      )}
      <div className="flex-1 pt-0.5">
        <h2 id={id} className="text-base font-semibold tracking-tight text-foreground">
          {title}
        </h2>
        {description && (
          <p className="mt-1.5 text-sm leading-relaxed text-muted">{description}</p>
        )}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-[var(--overlay-1)] hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function ModalBody({ children }: { children: React.ReactNode }) {
  return <div className="px-6 pb-2">{children}</div>;
}

export function ModalFooter({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-end gap-2 border-t border-border/50 bg-[var(--overlay-1)] px-6 py-4">
      {children}
    </div>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "ghost" | "accent" | "danger";
};

export function ModalButton({
  variant = "ghost",
  className = "",
  ...rest
}: ButtonProps) {
  const base =
    "inline-flex h-9 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-all active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none";
  const variants = {
    ghost:
      "text-foreground/80 hover:bg-[var(--overlay-1)] hover:text-foreground border border-transparent",
    accent:
      "bg-gradient-to-b from-[#00c482] to-[#00a068] text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.2)_inset,0_4px_14px_-8px_rgba(0,196,130,0.38)] hover:shadow-[0_1px_0_rgba(255,255,255,0.24)_inset,0_8px_20px_-10px_rgba(0,196,130,0.5)] hover:scale-[1.01]",
    danger:
      "bg-danger/90 text-white shadow-md hover:bg-danger hover:shadow-lg hover:shadow-danger/25",
  } as const;
  return <button className={`${base} ${variants[variant]} ${className}`} {...rest} />;
}
