// web/components/detail/summary/overview.tsx
"use client";

import { List } from "lucide-react";
import { TldrCard } from "./tldr-card";
import { KeyPointCard } from "./key-point-card";
import type { BigSummary } from "@/lib/big-summary";

export function Overview({
  summary,
  translated,
  translatedTldrShort,
  translatedTldrLong,
  translatedKeyPointTitles,
  onSeek,
}: {
  summary: BigSummary;
  translated: boolean;
  translatedTldrShort?: string | null;
  translatedTldrLong?: string | null;
  translatedKeyPointTitles?: Record<number, string>;
  onSeek: (sec: number) => void;
}) {
  const short = translated && translatedTldrShort ? translatedTldrShort : summary.tldr;
  const long =
    translated && translatedTldrLong
      ? translatedTldrLong
      : !translated
      ? summary.tldrLong ?? null
      : null;

  return (
    <div className="space-y-6">
      <TldrCard short={short} long={long} />
      <div>
        <div className="flex items-center gap-2 mb-3">
          <List size={12} style={{ color: "var(--muted)" }} />
          <span
            className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
            style={{ color: "var(--muted)" }}
          >
            Key points · {summary.keyPoints.length}
          </span>
          <div className="flex-1 h-px" style={{ background: "var(--border)" }} />
        </div>
        <div className="space-y-2">
          {summary.keyPoints.map((k, i) => (
            <KeyPointCard
              key={i}
              k={k}
              index={i}
              translated={translated}
              translatedTitle={translatedKeyPointTitles?.[i]}
              onSeek={onSeek}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
