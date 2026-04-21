"use client";

import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Segment } from "@/lib/segments";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { TranslationBanner } from "./translation-banner";
import { TranscriptSegment } from "./segment";
import { AutoscrollToggle, ResumeAutoscrollPill } from "./autoscroll-toggle";
import type { TranslationHook, TranslatedSegment } from "@/lib/translation";

type ViewMode = "original" | "translated" | "sidebyside";

export function TranscriptTab({
  segments,
  sourceLang,
  onSeek,
  translation,
  targetLang = "en",
  provider = "llm",
  currentTime,
  scrollContainerRef,
}: {
  segments: Segment[];
  sourceLang: string | null;
  onSeek: (sec: number) => void;
  translation: TranslationHook;
  targetLang?: string;
  provider?: string;
  currentTime: number;
  scrollContainerRef: React.RefObject<HTMLElement | null>;
}) {
  const [view, setView] = useState<ViewMode>("original");
  const [query, setQuery] = useState("");
  const [autoscroll, setAutoscroll] = useState<boolean>(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("scribe.detail.autoscroll");
      if (raw === "true") setAutoscroll(true);
    } catch {}
  }, []);

  const handleAutoscrollChange = (next: boolean) => {
    setAutoscroll(next);
    try {
      window.localStorage.setItem("scribe.detail.autoscroll", String(next));
    } catch {}
  };

  const ensureIfNeeded = (next: ViewMode) => {
    setView(next);
    if (next !== "original") translation.ensureSegments().catch(() => {});
  };

  const filtered = useMemo(() => {
    if (!query) return segments;
    const q = query.toLowerCase();
    return segments.filter((s) => s.text.toLowerCase().includes(q));
  }, [segments, query]);

  const translatedByIndex = useMemo(() => {
    const m = new Map<number, TranslatedSegment>();
    if (translation.segments) {
      for (const t of translation.segments) m.set(t.id, t);
    }
    return m;
  }, [translation.segments]);

  // Sticky-until-next: active is the last segment whose start is <= currentTime.
  // Binary search — segments are start-sorted by construction (segments_from_words
  // appends in word order).
  const activeIndex = useMemo(() => {
    if (segments.length === 0) return -1;
    if (currentTime < segments[0].start) return -1;
    let lo = 0;
    let hi = segments.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi + 1) / 2);
      if (segments[mid].start <= currentTime) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }, [segments, currentTime]);

  const segmentRefs = useRef<Array<HTMLDivElement | null>>([]);
  const suppressScrollUntilRef = useRef<number>(0);
  const [userScrollPaused, setUserScrollPaused] = useState(false);

  useEffect(() => {
    if (!autoscroll || userScrollPaused || activeIndex < 0) return;
    const container = scrollContainerRef.current;
    const el = segmentRefs.current[activeIndex];
    if (!container || !el) return;
    const target = el.offsetTop - container.clientHeight / 3;
    suppressScrollUntilRef.current = Date.now() + 200;
    container.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [activeIndex, autoscroll, userScrollPaused, scrollContainerRef]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const onScroll = () => {
      // Our own programmatic scrolls fire a burst of scroll events —
      // ignore them for 200ms after scrollTo fires.
      if (Date.now() < suppressScrollUntilRef.current) return;
      if (autoscroll) setUserScrollPaused(true);
    };
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, [autoscroll, scrollContainerRef]);

  // When autoscroll toggles off, clear paused state so the next on flip
  // starts fresh.
  useEffect(() => {
    if (!autoscroll) setUserScrollPaused(false);
  }, [autoscroll]);

  const items: TabItem<ViewMode>[] = [
    { id: "original",   label: "Original",     sub: (sourceLang ?? "—").toUpperCase() },
    { id: "translated", label: "Translation",  sub: targetLang.toUpperCase() },
    { id: "sidebyside", label: "Side-by-side", sub: `${(sourceLang ?? "—").toUpperCase()} · ${targetLang.toUpperCase()}` },
  ];

  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <Tabs items={items} active={view} onChange={ensureIfNeeded} variant="segment-sub" />
        <div className="flex-1" />
        <AutoscrollToggle enabled={autoscroll} onChange={handleAutoscrollChange} />
        <div
          className="flex items-center gap-2 h-8 px-3 rounded-lg w-[220px]"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <Search size={13} style={{ color: "var(--muted)" }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search transcript…"
            className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px]"
            style={{ color: "var(--fg)" }}
          />
        </div>
      </div>

      {view !== "original" ? (
        <TranslationBanner
          provider={provider}
          fromLang={sourceLang ?? "multi"}
          toLang={targetLang}
          state={translation.state}
          progress={translation.progress}
          error={translation.error}
          onRetranslate={() => { translation.retranslate().catch(() => {}); }}
        />
      ) : null}

      <div className="space-y-1">
        {filtered.map((s) => {
          const originalIndex = segments.indexOf(s);
          const t = translatedByIndex.get(originalIndex);
          return (
            <div
              key={`${originalIndex}-${s.start}`}
              ref={(el) => { segmentRefs.current[originalIndex] = el; }}
            >
              <TranscriptSegment
                index={originalIndex}
                original={s.text}
                translated={t?.text ?? null}
                translatedFailed={!!t?.failed}
                speaker={s.speaker ?? null}
                start={s.start}
                view={view}
                onSeek={onSeek}
                isActive={originalIndex === activeIndex}
              />
            </div>
          );
        })}
      </div>
      {autoscroll && userScrollPaused ? (
        <ResumeAutoscrollPill onClick={() => setUserScrollPaused(false)} />
      ) : null}
    </div>
  );
}
