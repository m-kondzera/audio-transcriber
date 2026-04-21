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
      {themes.map(({ id, Icon, label }) => {
        const active = prefs.theme === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => { patch({ theme: id }).catch(() => {}); }}
            className={`flex-1 h-7 flex items-center justify-center rounded-lg transition-all ${active ? "" : "hover:bg-[var(--surface)]"}`}
            style={
              active
                ? {
                    background: "var(--surface)",
                    color: "var(--accent)",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.15)",
                  }
                : { color: "var(--muted)" }
            }
            aria-label={label}
            title={label}
          >
            <Icon size={13} />
          </button>
        );
      })}
    </div>
  );
}
