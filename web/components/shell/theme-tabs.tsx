"use client";

import { Moon, Sun, Monitor } from "lucide-react";
import { usePreferences } from "./preferences-provider";

export function ThemeTabs() {
  const { prefs, patch } = usePreferences();
  const themes = [
    { id: "dark" as const,   Icon: Moon,    label: "Dark" },
    { id: "light" as const,  Icon: Sun,     label: "Light" },
    { id: "system" as const, Icon: Monitor, label: "System" },
  ];
  return (
    <div
      className="p-1 flex rounded-xl"
      style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
    >
      {themes.map(({ id, Icon, label }) => (
        <button
          key={id}
          type="button"
          onClick={() => { patch({ theme: id }).catch(() => {}); }}
          className="flex-1 h-7 flex items-center justify-center rounded-lg transition-all"
          style={{
            background: prefs.theme === id ? "var(--surface)" : "transparent",
            color: prefs.theme === id ? "var(--accent)" : "var(--muted)",
            boxShadow: prefs.theme === id ? "0 1px 3px rgba(0,0,0,0.15)" : "none",
          }}
          aria-label={label}
          title={label}
        >
          <Icon size={13} />
        </button>
      ))}
    </div>
  );
}
