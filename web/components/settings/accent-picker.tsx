// web/components/settings/accent-picker.tsx
"use client";

import { Check, RotateCcw } from "lucide-react";
import { usePreferences } from "@/components/shell/preferences-provider";
import { ACCENT_META, ACCENTS } from "@/lib/accents";
import type { AccentName } from "@/lib/accents";

export function AccentPicker() {
  const { prefs, patch } = usePreferences();
  const isLight = prefs.theme === "light";

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {ACCENT_META.map((m) => (
          <AccentRadio
            key={m.id}
            active={prefs.accent === m.id}
            onClick={() => { patch({ accent: m.id }).catch(() => {}); }}
            meta={m}
            swatch={ACCENTS[m.id]}
            isLight={isLight}
          />
        ))}
      </div>
      {prefs.accent !== "mint" && (
        <button
          type="button"
          onClick={() => { patch({ accent: "mint" }).catch(() => {}); }}
          className="text-[11.5px] flex items-center gap-1 hover:underline cursor-pointer"
          style={{ color: "var(--muted)" }}
        >
          <RotateCcw size={10} />
          Reset to default (Mint)
        </button>
      )}
    </div>
  );
}

function AccentRadio({
  active,
  onClick,
  meta,
  swatch,
  isLight,
}: {
  active: boolean;
  onClick: () => void;
  meta: { id: AccentName; label: string; note: string };
  swatch: typeof ACCENTS["mint"];
  isLight: boolean;
}) {
  const color = isLight ? swatch.light : swatch.accent;
  const checkFg = isLight ? swatch.lightFg : swatch.fg;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left p-3 rounded-xl transition-all relative cursor-pointer border ${
        active
          ? ""
          : "bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--surface-2)] hover:border-[var(--muted)]"
      }`}
      style={
        active
          ? {
              background: "color-mix(in srgb, var(--accent) 8%, var(--surface))",
              borderColor: "color-mix(in srgb, var(--accent) 55%, transparent)",
              boxShadow: "0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent)",
            }
          : undefined
      }
    >
      <div className="flex items-center gap-2.5">
        <div className="relative">
          <span
            className="block h-6 w-6 rounded-full"
            style={{ background: color, boxShadow: "0 1px 2px rgba(0,0,0,0.2)" }}
          />
          {active ? (
            <span
              className="absolute inset-0 flex items-center justify-center"
              style={{ color: checkFg }}
            >
              <Check size={12} strokeWidth={3} />
            </span>
          ) : null}
        </div>
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold" style={{ color: "var(--fg)" }}>
            {meta.label}
            {meta.id === "mint" ? (
              <span
                className="ml-1.5 font-mono text-[8.5px] uppercase tracking-wider px-1 py-0.5 rounded"
                style={{
                  background: "color-mix(in srgb, var(--accent) 18%, transparent)",
                  color: "var(--accent)",
                }}
              >
                Default
              </span>
            ) : null}
          </div>
          <div
            className="text-[10.5px] leading-tight mt-0.5 truncate"
            style={{ color: "var(--muted)" }}
          >
            {meta.note}
          </div>
        </div>
      </div>
    </button>
  );
}
