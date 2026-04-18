"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";

export function UserMenu({
  name,
  email,
  image,
}: {
  name: string | null;
  email: string | null;
  image: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const label = name || email || "Account";
  const initial = (name || email || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/50 bg-surface/40 p-2 backdrop-blur-xl">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-accent to-emerald-500 text-xs font-semibold text-white">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="h-full w-full object-cover" />
        ) : (
          initial
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-semibold text-foreground">{label}</div>
        {email && name ? (
          <div className="truncate text-[11px] text-muted">{email}</div>
        ) : null}
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          signOut({ redirectTo: "/" });
        }}
        title="Sign out"
        aria-label="Sign out"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/60 transition-colors hover:bg-[var(--overlay-1)] hover:text-foreground disabled:opacity-60"
      >
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

