"use client";

import { Link2, UploadCloud } from "lucide-react";

type Mode = "upload" | "youtube";

export function SourceTabs({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const tabs: { id: Mode; Icon: typeof UploadCloud; label: string }[] = [
    { id: "upload",  Icon: UploadCloud, label: "Upload file" },
    { id: "youtube", Icon: Link2,       label: "YouTube URL" },
  ];
  return (
    <div
      className="flex p-1 rounded-xl"
      style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
    >
      {tabs.map(({ id, Icon, label }) => {
        const active = mode === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className="flex-1 h-9 flex items-center justify-center gap-2 rounded-lg text-[12.5px] font-semibold transition-all"
            style={{
              background: active ? "var(--surface)" : "transparent",
              color: active ? "var(--fg)" : "var(--muted)",
              boxShadow: active ? "0 1px 3px rgba(0,0,0,0.2)" : "none",
              border: active ? "1px solid var(--border)" : "1px solid transparent",
            }}
          >
            <Icon size={14} style={{ color: active ? "var(--accent)" : "var(--muted)" }} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
