"use client";

import { useState } from "react";
import { Loader2, RefreshCcw } from "lucide-react";
import type { Chapter, Highlight } from "@/lib/insights";
import { formatDuration } from "@/lib/format";

type CardState = "idle" | "loading" | "error";

type Props = {
  transcriptId: string;
  summary: string | null;
  chapters: Chapter[];
  highlights: Highlight[];
  summaryState: CardState;
  chaptersState: CardState;
  highlightsState: CardState;
  onRegenerate: (kind: "summary" | "chapters" | "highlights") => void;
  onSeek: (sec: number) => void;
};

export function InsightsPanel({
  summary,
  chapters,
  highlights,
  summaryState,
  chaptersState,
  highlightsState,
  onRegenerate,
  onSeek,
}: Props) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("audiotx.insights-collapsed") === "1";
  });

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem("audiotx.insights-collapsed", next ? "1" : "0");
    } catch {}
  };

  if (collapsed) {
    return (
      <aside className="sticky top-16 h-[calc(100vh-4rem)] w-10 shrink-0 border-l border-border bg-surface">
        <button
          onClick={toggle}
          className="h-full w-full text-xs text-muted hover:text-foreground"
          aria-label="Show insights"
        >
          ←
        </button>
      </aside>
    );
  }

  return (
    <aside className="sticky top-16 flex h-[calc(100vh-4rem)] w-[360px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-border bg-surface p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs uppercase tracking-wide text-muted">Insights</h2>
        <button
          onClick={toggle}
          className="text-xs text-muted hover:text-foreground"
          aria-label="Hide insights"
        >
          →
        </button>
      </div>

      <Card
        title="Summary"
        state={summaryState}
        hasData={!!summary}
        onRegenerate={() => onRegenerate("summary")}
      >
        {summary ? <p className="text-sm leading-relaxed">{summary}</p> : null}
      </Card>

      <Card
        title="Chapters"
        state={chaptersState}
        hasData={chapters.length > 0}
        onRegenerate={() => onRegenerate("chapters")}
      >
        <ul className="flex flex-col gap-1">
          {chapters.map((c, i) => (
            <li key={i}>
              <button
                onClick={() => onSeek(c.start)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-background"
              >
                <span className="truncate">{c.title}</span>
                <span className="shrink-0 font-mono text-xs text-muted">
                  {formatDuration(c.start)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        title="Highlights"
        state={highlightsState}
        hasData={highlights.length > 0}
        onRegenerate={() => onRegenerate("highlights")}
      >
        <div className="flex flex-col gap-2">
          {highlights.map((h, i) => (
            <button
              key={i}
              onClick={() => onSeek(h.start)}
              className="rounded-md border border-border bg-background p-2 text-left text-xs leading-relaxed hover:border-accent"
            >
              &ldquo;{h.text}&rdquo;
              <span className="ml-2 font-mono text-muted">{formatDuration(h.start)}</span>
            </button>
          ))}
        </div>
      </Card>
    </aside>
  );
}

function Card({
  title,
  state,
  hasData,
  onRegenerate,
  children,
}: {
  title: string;
  state: CardState;
  hasData: boolean;
  onRegenerate: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-border bg-background p-3">
      <header className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-medium">{title}</h3>
        <button
          onClick={onRegenerate}
          disabled={state === "loading"}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted hover:bg-surface hover:text-foreground disabled:opacity-50"
          aria-label={`Regenerate ${title}`}
        >
          {state === "loading" ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <RefreshCcw className="h-3 w-3" />
          )}
        </button>
      </header>
      {state === "loading" && !hasData ? (
        <p className="text-xs text-muted">Generating {title.toLowerCase()}…</p>
      ) : null}
      {state === "error" && !hasData ? (
        <p className="text-xs text-danger">Couldn&rsquo;t generate — try again.</p>
      ) : null}
      {hasData ? children : null}
    </section>
  );
}
