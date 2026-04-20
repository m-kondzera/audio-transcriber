// web/components/detail/player/waveform.tsx
"use client";

import { useEffect, useRef } from "react";
import WaveSurfer from "wavesurfer.js";
import type { MutableRefObject } from "react";

type Ctl = {
  play: () => void;
  pause: () => void;
  seekTo: (ratio: number) => void;
  setSpeed: (r: number) => void;
};

export function Waveform({
  src,
  onReady,
  onTimeUpdate,
  onPlayStateChange,
  waveRef,
  speed,
}: {
  src: string;
  onReady: (durationSec: number) => void;
  onTimeUpdate: (sec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  waveRef: MutableRefObject<Ctl | null>;
  speed: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    const ws = WaveSurfer.create({
      container: containerRef.current,
      height: 44,
      waveColor: "color-mix(in srgb, var(--accent) 22%, transparent)",
      progressColor: "var(--accent)",
      cursorColor: "var(--fg)",
      barWidth: 1.8,
      barRadius: 1,
      barGap: 1.2,
      normalize: true,
      url: src,
    });
    wsRef.current = ws;

    ws.on("ready", () => {
      onReady(ws.getDuration());
    });
    ws.on("audioprocess", () => onTimeUpdate(ws.getCurrentTime()));
    ws.on("seeking", () => onTimeUpdate(ws.getCurrentTime()));
    ws.on("play", () => onPlayStateChange(true));
    ws.on("pause", () => onPlayStateChange(false));
    ws.on("finish", () => onPlayStateChange(false));

    waveRef.current = {
      play: () => ws.play(),
      pause: () => ws.pause(),
      seekTo: (r) => ws.seekTo(r),
      setSpeed: (r) => ws.setPlaybackRate(r, false),
    };

    return () => {
      waveRef.current = null;
      ws.destroy();
      wsRef.current = null;
    };
  }, [src, onReady, onTimeUpdate, onPlayStateChange, waveRef]);

  useEffect(() => {
    wsRef.current?.setPlaybackRate(speed, false);
  }, [speed]);

  return <div ref={containerRef} className="relative h-[44px] cursor-pointer" />;
}
