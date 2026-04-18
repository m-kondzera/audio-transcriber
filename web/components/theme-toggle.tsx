"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";

const OPTIONS = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "system", label: "System", Icon: Monitor },
  { value: "dark", label: "Dark", Icon: Moon },
] as const;

type Size = "sm" | "md";

export function ThemeToggle({ size = "sm", showLabels = false }: { size?: Size; showLabels?: boolean }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const active = mounted ? theme ?? "system" : null;
  const pad = size === "sm" ? "px-2 py-1.5" : "px-3 py-2";
  const iconSize = size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4";

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className="flex w-full items-center gap-1 rounded-xl border border-border/50 bg-surface/40 p-1 backdrop-blur-xl"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const isActive = active === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={isActive}
            aria-label={label}
            title={label}
            onClick={() => setTheme(value)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg ${pad} text-xs font-medium transition-colors ${
              isActive
                ? "bg-accent/15 text-accent"
                : "text-foreground/60 hover:bg-[var(--overlay-1)] hover:text-foreground"
            }`}
          >
            <Icon className={iconSize} />
            {showLabels ? <span>{label}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
