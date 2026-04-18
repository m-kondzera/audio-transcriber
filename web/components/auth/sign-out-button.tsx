"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        signOut({ redirectTo: "/" });
      }}
      className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground/80 transition-colors hover:bg-[var(--overlay-1)] hover:text-foreground disabled:opacity-60"
    >
      <LogOut className="h-3.5 w-3.5" />
      Sign out
    </button>
  );
}
