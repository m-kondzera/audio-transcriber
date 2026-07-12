// web/components/detail/summary/tldr-card.tsx
"use client";

import { Check, ChevronDown, ChevronUp, Copy, Sparkles, X } from "lucide-react";
import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useCopyFeedback } from "../use-copy-feedback";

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
  // Brief = roughly the first ## section: keep paragraphs until we hit the
  // second ## heading. Falls back to a flat 4-paragraph cap when the source
  // isn't structured as markdown. `truncated` tracks whether anything was
  // actually dropped — comparing joined length against the raw string lies
  // when split(/\n\n+/) collapsed blank-line runs.
  const brief = useMemo(() => {
    if (!hasLong) return { text: short, truncated: false };
    const out: string[] = [];
    let h2s = 0;
    for (const p of paragraphs) {
      const isH2 = /^##\s+/.test(p.trim()) && !/^###/.test(p.trim());
      if (isH2) {
        h2s += 1;
        if (h2s === 2) break;
      }
      out.push(p);
      if (out.length >= 6) break;
    }
    return { text: out.join("\n\n"), truncated: out.length < paragraphs.length };
  }, [hasLong, short, paragraphs]);
  const briefText = brief.text;
  const fullText = hasLong ? (long as string) : short;
  const text = mode === "tldr" ? short : mode === "brief" ? briefText : fullText;
  const isClamped = mode === "brief" && hasLong && brief.truncated;
  const renderMarkdown = hasLong && (mode === "brief" || mode === "full");
  const wordCount = text.trim().split(/\s+/).length;

  const { copy, status: copyStatus } = useCopyFeedback();
  const CopyIcon = copyStatus === "copied" ? Check : copyStatus === "failed" ? X : Copy;
  const copyColor =
    copyStatus === "copied"
      ? "var(--accent)"
      : copyStatus === "failed"
      ? "var(--danger)"
      : "var(--muted)";
  const copyTitle =
    copyStatus === "copied" ? "Copied" : copyStatus === "failed" ? "Copy failed" : "Copy";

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
          className={
            "leading-[1.55] " + (renderMarkdown ? "summary-markdown" : "whitespace-pre-wrap")
          }
          style={{
            color: "var(--fg)",
            fontSize: mode === "full" ? 16 : mode === "brief" ? 17 : 19,
          }}
        >
          {renderMarkdown ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
          ) : (
            text
          )}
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
            className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_26%,transparent)]"
            style={{ color: "var(--accent)" }}
          >
            <ChevronDown size={11} />
            Read full summary
          </button>
        ) : null}
        {hasLong && mode === "full" ? (
          <button
            type="button"
            onClick={() => setMode("tldr")}
            className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <ChevronUp size={11} />
            Collapse
          </button>
        ) : null}
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => copy(text)}
          className={
            "h-7 w-7 flex items-center justify-center rounded-md cursor-pointer transition-colors " +
            (copyStatus === "copied"
              ? "bg-[color-mix(in_srgb,var(--accent)_14%,transparent)]"
              : copyStatus === "failed"
              ? "bg-[color-mix(in_srgb,var(--danger)_14%,transparent)]"
              : "hover:bg-[var(--surface-2)]")
          }
          style={{ color: copyColor }}
          title={copyTitle}
          aria-label={copyTitle === "Copy" ? "Copy summary" : copyTitle}
        >
          <CopyIcon size={12} />
        </button>
        <span className="sr-only" aria-live="polite">
          {copyStatus === "copied" ? "Copied to clipboard" : copyStatus === "failed" ? "Copy failed" : ""}
        </span>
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
      className={
        "h-6 px-2.5 rounded text-[10.5px] font-semibold font-mono uppercase tracking-wider transition-all cursor-pointer " +
        (active
          ? ""
          : "text-[var(--muted)] hover:bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] hover:text-[var(--accent)]")
      }
      style={
        active
          ? { background: "var(--accent)", color: "var(--accent-fg)" }
          : undefined
      }
    >
      {label}
    </button>
  );
}
