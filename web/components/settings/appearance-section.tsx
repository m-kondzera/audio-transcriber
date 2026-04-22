// web/components/settings/appearance-section.tsx
"use client";

import { Moon, Sun, Monitor } from "lucide-react";
import { usePreferences } from "@/components/shell/preferences-provider";
import { Row, Section } from "./section";
import { AccentPicker } from "./accent-picker";
import { DensityToggle } from "./density-toggle";

export function AppearanceSection() {
  const { prefs, patch } = usePreferences();
  const themes = [
    { id: "dark" as const,   Icon: Moon,    label: "Dark" },
    { id: "light" as const,  Icon: Sun,     label: "Light" },
    { id: "system" as const, Icon: Monitor, label: "System" },
  ];
  return (
    <Section title="Appearance" subtitle="How Scribe looks across the app.">
      <Row label="Accent color" help="Used for buttons, highlights, waveforms and links.">
        <AccentPicker />
      </Row>
      <Row label="Theme" help="Light uses a warm cream background; dark is graphite.">
        <div
          className="flex p-0.5 rounded-lg w-fit"
          style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
        >
          {themes.map(({ id, Icon, label }) => {
            const active = prefs.theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => { patch({ theme: id }).catch(() => {}); }}
                className={`h-8 px-3 rounded-md text-[12px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${active ? "" : "hover:bg-[var(--surface)] hover:text-[var(--fg)]"}`}
                style={
                  active
                    ? { background: "var(--surface)", color: "var(--fg)" }
                    : { color: "var(--muted)" }
                }
              >
                <Icon size={12} />
                {label}
              </button>
            );
          })}
        </div>
      </Row>
      <Row
        label="Density"
        help="Compact fits more on screen; comfortable adds breathing room. (Visual effect lands in a follow-up slice.)"
      >
        <DensityToggle />
      </Row>
    </Section>
  );
}
