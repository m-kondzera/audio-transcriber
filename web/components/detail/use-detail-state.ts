"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { WaveformHandle } from "@/components/waveform-player";

export type DetailTab = "summary" | "transcript" | "chapters" | "highlights";

const TAB_KEY = "scribe.detail.tab";

export function useDetailState() {
  const [activeTab, setActiveTab] = useState<DetailTab>("summary");
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const waveRef = useRef<WaveformHandle | null>(null);

  useEffect(() => {
    try {
      const t = window.localStorage.getItem(TAB_KEY);
      if (t === "summary" || t === "transcript" || t === "chapters" || t === "highlights") {
        setActiveTab(t);
      }
    } catch {}
  }, []);

  const changeTab = useCallback((t: DetailTab) => {
    setActiveTab(t);
    try { window.localStorage.setItem(TAB_KEY, t); } catch {}
  }, []);

  const seekAndPlay = useCallback((sec: number) => {
    waveRef.current?.seekTo(sec);
    waveRef.current?.play();
    setCurrentTime(sec);
    setPlaying(true);
  }, []);

  const jumpToTab = useCallback((t: DetailTab, sec: number) => {
    changeTab(t);
    seekAndPlay(sec);
  }, [changeTab, seekAndPlay]);

  return {
    activeTab, setActiveTab: changeTab,
    currentTime, setCurrentTime,
    playing, setPlaying,
    waveRef,
    seekAndPlay, jumpToTab,
  };
}
