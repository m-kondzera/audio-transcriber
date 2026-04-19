"use client";

import { useMemo, useRef, useState } from "react";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary, ActionsState } from "@/lib/big-summary";
import { speakingPercentByTotal } from "@/lib/speakers";
import { TldrBlock } from "./summary/tldr-block";
import { KeyPointCard } from "./summary/key-point-card";
import { ActionsSection } from "./summary/actions-section";
import { QuestionsSection } from "./summary/questions-section";
import { SummarySideRail } from "./summary/summary-side-rail";

type Sub = "overview" | "actions" | "questions";

export function SummaryTab({
  transcriptId, summary, actionsState, state,
  segments, chapters, highlights, language, durationSec,
  onJump, onRegenerate,
}: {
  transcriptId: string;
  summary: BigSummary | null;
  actionsState: ActionsState;
  state: "idle" | "loading" | "error";
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  language: string | null;
  durationSec: number | null;
  onJump: (sec: number) => void;
  onRegenerate: () => void;
}) {
  const [sub, setSub] = useState<Sub>("overview");
  const [local, setLocal] = useState(actionsState);
  const confirmedRef = useRef(actionsState);

  const words = useMemo(() => {
    let n = 0;
    for (const s of segments)
      n += s.text.trim().split(/\s+/).filter(Boolean).length;
    return n;
  }, [segments]);
  const readingMin = Math.max(1, Math.round(words / 220));

  const speakers = useMemo(() => {
    const pct = speakingPercentByTotal(segments, durationSec ?? 0);
    return Object.entries(pct)
      .sort(([, a], [, b]) => b - a)
      .map(([id, p]) => ({ id, pct: p }));
  }, [segments, durationSec]);

  const openActions =
    summary?.actions.filter((_, i) => !local[String(i)]).length ?? 0;

  const toggleAction = (idx: number) => {
    const key = String(idx);
    const next = { ...local, [key]: !local[key] };
    setLocal(next);
    void fetch(`/api/transcriptions/${transcriptId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actionsState: next }),
    })
      .then((r) => {
        if (!r.ok) throw new Error("patch failed");
        confirmedRef.current = next;
      })
      .catch(() => {
        setLocal(confirmedRef.current);
      });
  };

  if (state === "loading" && !summary) {
    return <div className="px-6 py-12 text-sm text-muted">Generating summary…</div>;
  }
  if (!summary) {
    return (
      <div className="flex items-center justify-between px-6 py-12 text-sm text-muted">
        <span>No summary yet.</span>
        <button
          type="button"
          onClick={onRegenerate}
          className="rounded-lg bg-accent/10 px-3 py-1.5 text-[12px] font-semibold text-accent hover:bg-accent/15"
        >
          Generate summary
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1100px]">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <SubTabs sub={sub} onChange={setSub} openActions={openActions} questionsCount={summary.questions.length} />
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onRegenerate}
            disabled={state === "loading"}
            className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-foreground disabled:opacity-40"
          >
            Regenerate
          </button>
        </div>
      </div>

      {sub === "overview" ? (
        <div className="grid gap-8" style={{ gridTemplateColumns: "minmax(0,1fr) 300px" }}>
          <div className="min-w-0">
            <TldrBlock tldr={summary.tldr} wordCount={words} readingMin={readingMin} />
            <div className="mt-10">
              <div className="mb-3 text-[12px] font-bold uppercase tracking-[0.15em]">
                Key points · {summary.keyPoints.length}
              </div>
              <div className="flex flex-col gap-3">
                {summary.keyPoints.map((p, i) => (
                  <KeyPointCard key={i} point={p} index={i} onJump={onJump} />
                ))}
              </div>
            </div>
          </div>
          <SummarySideRail
            durationSec={durationSec}
            segments={segments}
            chapters={chapters}
            highlights={highlights}
            speakers={speakers}
            language={language}
            onJumpHighlight={onJump}
          />
        </div>
      ) : sub === "actions" ? (
        <ActionsSection actions={summary.actions} actionsState={local} onToggle={toggleAction} />
      ) : (
        <QuestionsSection questions={summary.questions} />
      )}
    </div>
  );
}

function SubTabs({
  sub, onChange, openActions, questionsCount,
}: { sub: Sub; onChange: (s: Sub) => void; openActions: number; questionsCount: number }) {
  const pills: { v: Sub; label: string; count?: number }[] = [
    { v: "overview", label: "Overview" },
    { v: "actions", label: "Actions", count: openActions },
    { v: "questions", label: "Q&A", count: questionsCount },
  ];
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-0.5">
      {pills.map((p) => {
        const active = sub === p.v;
        return (
          <button
            key={p.v}
            type="button"
            onClick={() => onChange(p.v)}
            className={
              "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium transition " +
              (active
                ? "bg-surface text-foreground shadow-[0_1px_0_rgba(255,255,255,0.05)_inset,0_2px_8px_rgba(0,0,0,0.3)]"
                : "text-muted hover:text-foreground")
            }
          >
            {p.label}
            {p.count != null && p.count > 0 ? (
              <span className="rounded bg-[var(--overlay-1)] px-1 font-mono text-[10px] font-bold text-muted/70">
                {p.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
