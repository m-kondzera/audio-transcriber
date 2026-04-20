// web/components/detail/summary/tldr-card.tsx
"use client";

import { ChevronDown, ChevronUp, Copy, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";

type Mode = "tldr" | "brief" | "full";

export function TldrCard({
  short,
  long,
}: {
  short: string;
  long?: string | null;
}) {
  const hasLong = !!long && long.trim().length > 0;
  const [mode, setMode] = useState<Mode>("tldr");

  const paragraphs = useMemo(
    () => (hasLong ? (long as string).split(/\n\n+/) : [short]),
    [long, hasLong, short],
  );
  const briefCutoff = 2;
  const briefText = paragraphs.slice(0, briefCutoff).join("\n\n");
  const text = mode === "tldr" ? short : mode === "brief" ? briefText : (long as string);
  const isClamped = mode === "brief" && paragraphs.length > briefCutoff;
  const wordCount = text.trim().split(/\s+/).length;

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {}
  };

  return (
    <div
      className="relative rounded-2xl overflow-hidden"
      style={{
        background: "color-mix(in srgb, var(--accent) 6%, var(--surface))",
        border: "1px solid color-mix(in srgb, var(--accent) 25%, var(--border))",
      }}
    >
      <div
        className="absolute top-0 right-0 w-48 h-48 rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--accent) 18%, transparent) 0%, transparent 70%)",
          transform: "translate(30%, -40%)",
        }}
      />

      <div className="relative px-5 pt-5 pb-0">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Sparkles size={13} style={{ color: "var(--accent)" }} />
          <span
            className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: "var(--accent)" }}
          >
            Summary
          </span>
          {hasLong ? (
            <div
              className="ml-2 inline-flex p-0.5 rounded-md"
              style={{
                background: "color-mix(in srgb, var(--bg) 40%, transparent)",
                border: "1px solid color-mix(in srgb, var(--accent) 20%, var(--border))",
              }}
            >
              <LenTab active={mode === "tldr"}  onClick={() => setMode("tldr")}  label="TL;DR" />
              <LenTab active={mode === "brief"} onClick={() => setMode("brief")} label="Brief" />
              <LenTab active={mode === "full"}  onClick={() => setMode("full")}  label="Full" />
            </div>
          ) : null}
          <span
            className="ml-auto text-[10.5px] font-mono"
            style={{ color: "var(--muted)" }}
          >
            {wordCount} words · ~{Math.max(1, Math.round(wordCount / 220))} min
          </span>
        </div>
      </div>

      <div className="relative px-5">
        <div
          className="font-serif leading-[1.5] whitespace-pre-wrap"
          style={{
            color: "var(--fg)",
            fontSize: mode === "full" ? 17 : 19,
          }}
        >
          {text}
        </div>
        {isClamped ? (
          <div
            className="pointer-events-none absolute left-0 right-0 bottom-0 h-16"
            style={{
              background:
                "linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--accent) 6%, var(--surface)) 100%)",
            }}
          />
        ) : null}
      </div>

      <div className="relative px-5 pt-3 pb-4 flex items-center gap-2">
        {hasLong && mode !== "full" ? (
          <button
            type="button"
            onClick={() => setMode("full")}
            className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors"
            style={{
              background: "color-mix(in srgb, var(--accent) 14%, transparent)",
              color: "var(--accent)",
            }}
          >
            <ChevronDown size={11} />
            Read full summary
          </button>
        ) : null}
        {hasLong && mode === "full" ? (
          <button
            type="button"
            onClick={() => setMode("tldr")}
            className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <ChevronUp size={11} />
            Collapse
          </button>
        ) : null}
        <div className="flex-1" />
        <button
          type="button"
          onClick={copy}
          className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          title="Copy"
          aria-label="Copy summary"
        >
          <Copy size={12} />
        </button>
      </div>
    </div>
  );
}

function LenTab({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-6 px-2.5 rounded text-[10.5px] font-semibold font-mono uppercase tracking-wider transition-all"
      style={{
        background: active ? "var(--accent)" : "transparent",
        color: active ? "var(--accent-fg)" : "var(--muted)",
      }}
    >
      {label}
    </button>
  );
}
