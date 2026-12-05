"use client";

import { CheckCircle, FileText, Languages, MessageCircleQuestion, Quote, RefreshCw } from "lucide-react";
import { useState } from "react";
import type { BigSummary } from "@/lib/big-summary";
import type { Chapter, Highlight } from "@/lib/insights";
import type { Segment } from "@/lib/segments";
import type { TranslationHook } from "@/lib/translation";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { Overview } from "./overview";
import { Actions } from "./actions";
import { QA } from "./qa";
import { Quotes } from "./quotes";
import { SideRail } from "./side-rail";

type Sub = "overview" | "actions" | "qa" | "quotes";

export function SummaryTab({
  summary,
  actionsState,
  state,
  segments,
  chapters,
  highlights,
  language,
  durationSec,
  translation,
  onJump,
  onRegenerate,
  onToggleAction,
}: {
  summary: BigSummary | null;
  actionsState: Record<string, boolean>;
  state: "idle" | "loading" | "error";
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  language: string | null;
  durationSec: number | null;
  translation: TranslationHook;
  onJump: (sec: number) => void;
  onRegenerate: () => void;
  onToggleAction: (index: number, next: boolean) => void;
}) {
  const [sub, setSub] = useState<Sub>("overview");
  const [translated, setTranslated] = useState(false);

  if (!summary) {
    return (
      <EmptyOrLoading state={state} onRegenerate={onRegenerate} />
    );
  }

  const speakerCount = new Set(segments.map((s) => s.speaker).filter(Boolean) as string[]).size;

  const items: TabItem<Sub>[] = [
    { id: "overview", label: "Overview", icon: <FileText size={12} /> },
    { id: "actions",  label: "Actions",  icon: <CheckCircle size={12} /> },
    { id: "qa",       label: "Q&A",      icon: <MessageCircleQuestion size={12} /> },
    { id: "quotes",   label: "Quotes",   icon: <Quote size={12} /> },
  ];

  return (
    <div className="flex gap-6">
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-5">
          <Tabs items={items} active={sub} onChange={setSub} variant="segment" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const next = !translated;
                setTranslated(next);
                if (next) {
                  try { await translation.ensureInsights(); } catch { /* ignored */ }
                }
              }}
              className={
                "h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer " +
                (translated
                  ? "bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_26%,transparent)]"
                  : "bg-[var(--surface)] hover:bg-[var(--surface-2)]")
              }
              style={{
                border: "1px solid var(--border)",
                color: translated ? "var(--accent)" : "var(--muted)",
              }}
            >
              <Languages size={12} />
              {translated ? "EN" : "Original"}
            </button>
            <button
              type="button"
              onClick={onRegenerate}
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer bg-[var(--surface)] hover:bg-[var(--surface-2)]"
              style={{
                border: "1px solid var(--border)",
                color: "var(--muted)",
              }}
            >
              <RefreshCw size={11} />
              Regenerate
            </button>
          </div>
        </div>

        {sub === "overview" ? (
          <Overview
            summary={summary}
            translated={translated}
            translatedTldrShort={translation.tldr}
            translatedTldrLong={translation.tldrLong}
            translatedKeyPointTitles={translation.keyPointTitles ?? undefined}
            onSeek={onJump}
          />
        ) : sub === "actions" ? (
          <Actions summary={summary} actionsState={actionsState} onToggle={onToggleAction} />
        ) : sub === "qa" ? (
          <QA summary={summary} />
        ) : (
          <Quotes highlights={highlights} />
        )}
      </div>

      <SideRail
        summary={summary}
        highlights={highlights}
        durationSec={durationSec}
        language={language}
        speakerCount={speakerCount}
        chapterCount={chapters.length}
      />
    </div>
  );
}

function EmptyOrLoading({
  state,
  onRegenerate,
}: {
  state: "idle" | "loading" | "error";
  onRegenerate: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div
        className="h-14 w-14 rounded-2xl flex items-center justify-center mb-4"
        style={{
          background: "var(--surface)",
          border: "1px dashed var(--border)",
          color: "var(--muted)",
        }}
      >
        <FileText size={20} />
      </div>
      <div className="text-[18px] font-semibold tracking-tight" style={{ color: "var(--fg)" }}>
        {state === "loading" ? "Summarizing…" : state === "error" ? "Summary unavailable" : "No summary yet"}
      </div>
      <div className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
        {state === "loading"
          ? "Hold tight — the model is thinking."
          : "Click Regenerate to build a summary from the transcript."}
      </div>
      <button
        type="button"
        onClick={onRegenerate}
        className="mt-4 h-9 px-3.5 rounded-lg text-[13px] font-semibold"
        style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
      >
        Regenerate
      </button>
    </div>
  );
}
