"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Segment } from "@/lib/segments";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { TranslationBanner } from "./translation-banner";
import { RowsView } from "./rows-view";
import { CompactView } from "./compact-view";
import { AutoscrollToggle, ResumeAutoscrollPill } from "./autoscroll-toggle";
import { SearchBar } from "./search-bar";
import { LayoutToggle, type Layout } from "./layout-toggle";
import type { TranslationHook, TranslatedSegment } from "@/lib/translation";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";
import type { TranscriptView } from "./types";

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
  const [view, setView] = useState<TranscriptView>("original");
  const [query, setQuery] = useState("");
  const [autoscroll, setAutoscroll] = useState<boolean>(false);
  const prefersReducedMotion = usePrefersReducedMotion();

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

  const [layout, setLayout] = useState<Layout>("compact");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("scribe.detail.transcriptLayout");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (raw === "compact" || raw === "rows") setLayout(raw);
    } catch {}
  }, []);

  const handleLayoutChange = (next: Layout) => {
    setLayout(next);
    try {
      window.localStorage.setItem("scribe.detail.transcriptLayout", next);
    } catch {}
  };

  const ensureIfNeeded = (next: TranscriptView) => {
    setView(next);
    if (next !== "original") translation.ensureSegments().catch(() => {});
  };

  // Highlight-only search: every match is { segmentIndex, start, length }.
  const allMatches = useMemo(() => {
    const out: Array<{ segmentIndex: number; start: number; length: number }> = [];
    const q = query.toLowerCase();
    if (!q) return out;
    segments.forEach((s, i) => {
      const hay = s.text.toLowerCase();
      let from = 0;
      while (from <= hay.length - q.length) {
        const at = hay.indexOf(q, from);
        if (at < 0) break;
        out.push({ segmentIndex: i, start: at, length: q.length });
        from = at + q.length;
      }
    });
    return out;
  }, [segments, query]);

  const matchesBySegment = useMemo(() => {
    const m = new Map<number, Array<{ start: number; length: number }>>();
    for (const hit of allMatches) {
      const arr = m.get(hit.segmentIndex) ?? [];
      arr.push({ start: hit.start, length: hit.length });
      m.set(hit.segmentIndex, arr);
    }
    return m;
  }, [allMatches]);

  const [activeMatchIndex, setActiveMatchIndex] = useState<number>(-1);

  // Reset active match when the query changes. 0 if matches exist, -1 otherwise.
  useEffect(() => {
    setActiveMatchIndex(allMatches.length > 0 ? 0 : -1);
  }, [query, allMatches.length]);

  const scrollMatchIntoView = (idx: number) => {
    const hit = allMatches[idx];
    if (!hit) return;
    const el = segmentRefs.current[hit.segmentIndex];
    const container = scrollContainerRef.current;
    if (!el || !container) return;
    const target = el.offsetTop - container.clientHeight / 3;
    suppressScrollUntilRef.current = Date.now() + 200;
    container.scrollTo({
      top: Math.max(0, target),
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  };

  const nextMatch = () => {
    if (allMatches.length === 0) return;
    const nextIdx = (activeMatchIndex + 1) % allMatches.length;
    setActiveMatchIndex(nextIdx);
    scrollMatchIntoView(nextIdx);
    if (autoscroll) setUserScrollPaused(true);
  };

  const prevMatch = () => {
    if (allMatches.length === 0) return;
    const prevIdx = (activeMatchIndex - 1 + allMatches.length) % allMatches.length;
    setActiveMatchIndex(prevIdx);
    scrollMatchIntoView(prevIdx);
    if (autoscroll) setUserScrollPaused(true);
  };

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

  const segmentRefs = useRef<Array<HTMLElement | null>>([]);
  const suppressScrollUntilRef = useRef<number>(0);
  const [userScrollPaused, setUserScrollPaused] = useState(false);

  const registerSegmentRef = useCallback(
    (index: number, el: HTMLElement | null) => {
      segmentRefs.current[index] = el;
    },
    [],
  );

  const effectiveLayout: Layout = view === "sidebyside" ? "rows" : layout;

  useEffect(() => {
    if (!autoscroll || userScrollPaused || activeIndex < 0) return;
    const container = scrollContainerRef.current;
    const el = segmentRefs.current[activeIndex];
    if (!container || !el) return;
    const target = el.offsetTop - container.clientHeight / 3;
    suppressScrollUntilRef.current = Date.now() + 200;
    container.scrollTo({
      top: Math.max(0, target),
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }, [activeIndex, autoscroll, userScrollPaused, scrollContainerRef, prefersReducedMotion]);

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

  const items: TabItem<TranscriptView>[] = [
    { id: "original",   label: "Original",     sub: (sourceLang ?? "—").toUpperCase() },
    { id: "translated", label: "Translation",  sub: targetLang.toUpperCase() },
    { id: "sidebyside", label: "Side-by-side", sub: `${(sourceLang ?? "—").toUpperCase()} · ${targetLang.toUpperCase()}` },
  ];

  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <Tabs items={items} active={view} onChange={ensureIfNeeded} variant="segment-sub" />
        <div className="flex-1" />
        <LayoutToggle
          layout={layout}
          onChange={handleLayoutChange}
          forcedRows={view === "sidebyside"}
        />
        <AutoscrollToggle enabled={autoscroll} onChange={handleAutoscrollChange} />
        <SearchBar
          query={query}
          onQueryChange={setQuery}
          matchCount={allMatches.length}
          activeMatchIndex={activeMatchIndex}
          onPrev={prevMatch}
          onNext={nextMatch}
        />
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

      {effectiveLayout === "rows" ? (
        <RowsView
          segments={segments}
          translatedByIndex={translatedByIndex}
          view={view}
          onSeek={onSeek}
          activeIndex={activeIndex}
          currentTime={currentTime}
          matchesBySegment={matchesBySegment}
          activeMatchIndex={activeMatchIndex}
          allMatches={allMatches}
          registerSegmentRef={registerSegmentRef}
        />
      ) : (
        <CompactView
          segments={segments}
          translatedByIndex={translatedByIndex}
          view={view}
          onSeek={onSeek}
          activeIndex={activeIndex}
          matchesBySegment={matchesBySegment}
          activeMatchIndex={activeMatchIndex}
          allMatches={allMatches}
          registerSegmentRef={registerSegmentRef}
        />
      )}
      {autoscroll && userScrollPaused ? (
        <ResumeAutoscrollPill onClick={() => setUserScrollPaused(false)} />
      ) : null}
    </div>
  );
}
