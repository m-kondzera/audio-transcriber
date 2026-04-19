"use client";

import { useCallback, useRef, useState } from "react";
import type { WaveformHandle } from "@/components/waveform-player";

export type DetailTab = "summary" | "transcript" | "chapters" | "highlights";

export function useDetailState() {
  const [activeTab, setActiveTab] = useState<DetailTab>("summary");
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const waveRef = useRef<WaveformHandle | null>(null);

  const changeTab = useCallback((t: DetailTab) => {
    setActiveTab(t);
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
