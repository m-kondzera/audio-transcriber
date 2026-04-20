// web/components/settings/density-toggle.tsx
"use client";

import { usePreferences } from "@/components/shell/preferences-provider";

export function DensityToggle() {
  const { prefs, patch } = usePreferences();
  const options: ("compact" | "comfortable")[] = ["compact", "comfortable"];
  return (
    <div
      className="flex p-0.5 rounded-lg w-fit"
      style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
    >
      {options.map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => { patch({ density: t }).catch(() => {}); }}
          className="h-8 px-3 rounded-md text-[12px] font-semibold capitalize transition-all"
          style={{
            background: prefs.density === t ? "var(--surface)" : "transparent",
            color: prefs.density === t ? "var(--fg)" : "var(--muted)",
          }}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
