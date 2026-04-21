// web/components/detail/player/waveform.tsx
"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import WaveSurfer from "wavesurfer.js";
import type { MutableRefObject } from "react";

type Ctl = {
  play: () => void;
  pause: () => void;
  seekTo: (sec: number) => void;
  setSpeed: (r: number) => void;
};

type Callbacks = {
  onReady: (durationSec: number) => void;
  onTimeUpdate: (sec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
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
  const callbacksRef = useRef<Callbacks>({ onReady, onTimeUpdate, onPlayStateChange });

  useLayoutEffect(() => {
    callbacksRef.current = { onReady, onTimeUpdate, onPlayStateChange };
  });

  useEffect(() => {
    if (!containerRef.current) return;
    const cs = getComputedStyle(containerRef.current);
    const accent = cs.getPropertyValue("--accent").trim() || "#7DD3A8";
    const fg = cs.getPropertyValue("--fg").trim() || "#F4F4F5";
    const ws = WaveSurfer.create({
      container: containerRef.current,
      height: 44,
      waveColor: `color-mix(in srgb, ${accent} 55%, transparent)`,
      progressColor: accent,
      cursorColor: fg,
      barWidth: 1.8,
      barRadius: 1,
      barGap: 1.2,
      normalize: true,
      url: src,
    });
    wsRef.current = ws;

    ws.on("ready", () => callbacksRef.current.onReady(ws.getDuration()));
    ws.on("audioprocess", () => callbacksRef.current.onTimeUpdate(ws.getCurrentTime()));
    ws.on("seeking", () => callbacksRef.current.onTimeUpdate(ws.getCurrentTime()));
    ws.on("play", () => callbacksRef.current.onPlayStateChange(true));
    ws.on("pause", () => callbacksRef.current.onPlayStateChange(false));
    ws.on("finish", () => callbacksRef.current.onPlayStateChange(false));

    waveRef.current = {
      play: () => ws.play(),
      pause: () => ws.pause(),
      seekTo: (sec) => {
        const d = ws.getDuration() || 1;
        ws.seekTo(Math.max(0, Math.min(1, sec / d)));
      },
      setSpeed: (r) => ws.setPlaybackRate(r, false),
    };

    return () => {
      waveRef.current = null;
      ws.destroy();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(() => {
    wsRef.current?.setPlaybackRate(speed, false);
  }, [speed]);

  return <div ref={containerRef} className="relative h-[44px] cursor-pointer" />;
}
