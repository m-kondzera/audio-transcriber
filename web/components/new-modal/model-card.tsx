"use client";

import type { AsrModel } from "@/lib/asr-catalog";
import { Meter } from "./meter";

export function ModelCard({
  model,
  active,
  onClick,
}: {
  model: AsrModel;
  active: boolean;
  onClick: () => void;
}) {
  const disabled = !model.available;
  return (
    <button
      type="button"
      onClick={() => !disabled && onClick()}
      disabled={disabled}
      className="text-left p-3 rounded-xl transition-all relative disabled:cursor-not-allowed"
      style={{
        background: active
          ? "color-mix(in srgb, var(--accent) 10%, var(--surface-2))"
          : "var(--surface-2)",
        border: active
          ? "1px solid color-mix(in srgb, var(--accent) 55%, transparent)"
          : "1px solid var(--border)",
        boxShadow: active
          ? "0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent)"
          : "none",
        opacity: disabled ? 0.55 : 1,
      }}
    >
      {model.badge ? (
        <span
          className="absolute -top-1.5 right-2 font-mono text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider"
          style={{
            background: model.badge === "New" ? "var(--lilac)" : "var(--accent)",
            color: model.badge === "New" ? "#1a1528" : "var(--accent-fg)",
          }}
        >
          {disabled ? "Soon" : model.badge}
        </span>
      ) : null}
      <div className="flex items-center gap-1.5 mb-1.5">
        <div
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: active ? "var(--accent)" : "var(--muted)" }}
        />
        <div className="text-[12px] font-semibold" style={{ color: "var(--fg)" }}>
          {model.short}
        </div>
      </div>
      <div
        className="text-[10.5px] leading-tight mb-2"
        style={{ color: "var(--muted)" }}
      >
        {model.tagline}
      </div>
      <div className="flex items-center gap-2">
        <Meter label="⚡" value={model.speed} />
        <Meter label="◎" value={model.quality} />
      </div>
    </button>
  );
}
