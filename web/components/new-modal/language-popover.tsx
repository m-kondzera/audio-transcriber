"use client";

import { ChevronDown, Globe } from "lucide-react";
import { Popover } from "@/components/ui/popover";
import { LANGUAGE_LABELS } from "@/lib/asr-catalog";

export function LanguagePopover({
  value,
  onChange,
  supported,
}: {
  value: string;
  onChange: (v: string) => void;
  supported: string[];
}) {
  const items = supported.map((code) => ({ code, label: LANGUAGE_LABELS[code] ?? code }));
  const current = items.find((i) => i.code === value) ?? items[0];

  return (
    <Popover
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className="w-full h-10 px-3 flex items-center gap-2 rounded-lg text-[12.5px] font-medium"
          style={{
            background: "var(--surface-2)",
            border: "1px solid var(--border)",
            color: "var(--fg)",
          }}
        >
          <Globe size={13} style={{ color: "var(--muted)" }} />
          {current?.label ?? "Auto-detect"}
          <ChevronDown size={13} className="ml-auto" style={{ color: "var(--muted)" }} />
        </button>
      )}
      content={({ close }) => (
        <div className="max-h-[300px] overflow-y-auto min-w-[240px]">
          {items.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => { onChange(l.code); close(); }}
              className="w-full text-left px-3 py-2 text-[12.5px] hover:bg-[var(--surface-2)]"
              style={{ color: l.code === value ? "var(--accent)" : "var(--fg)" }}
            >
              {l.label}
            </button>
          ))}
        </div>
      )}
      placement="bottom-start"
    />
  );
}
