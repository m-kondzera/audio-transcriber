// web/components/detail/player/waveform.tsx
"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import type { MutableRefObject } from "react";
import { WaveformSkeleton } from "./waveform-skeleton";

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
  onAudioMissing?: () => void;
};

export function Waveform({
  src,
  onReady,
  onTimeUpdate,
  onPlayStateChange,
  onAudioMissing,
  waveRef,
  speed,
}: {
  src: string;
  onReady: (durationSec: number) => void;
  onTimeUpdate: (sec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onAudioMissing?: () => void;
  waveRef: MutableRefObject<Ctl | null>;
  speed: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const [ready, setReady] = useState(false);
  const callbacksRef = useRef<Callbacks>({
    onReady,
    onTimeUpdate,
    onPlayStateChange,
    onAudioMissing,
  });

  useLayoutEffect(() => {
    callbacksRef.current = { onReady, onTimeUpdate, onPlayStateChange, onAudioMissing };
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

    ws.on("ready", () => {
      setReady(true);
      callbacksRef.current.onReady(ws.getDuration());
    });
    ws.on("audioprocess", () => callbacksRef.current.onTimeUpdate(ws.getCurrentTime()));
    ws.on("seeking", () => callbacksRef.current.onTimeUpdate(ws.getCurrentTime()));
    ws.on("play", () => callbacksRef.current.onPlayStateChange(true));
    ws.on("pause", () => callbacksRef.current.onPlayStateChange(false));
    ws.on("finish", () => callbacksRef.current.onPlayStateChange(false));
    // The audio route 404s ({code:"AUDIO_MISSING"}) when the WAV isn't in
    // local storage; WaveSurfer surfaces that (and any other load failure)
    // through its error event.
    ws.on("error", () => callbacksRef.current.onAudioMissing?.());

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
      setReady(false);
      ws.destroy();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(() => {
    wsRef.current?.setPlaybackRate(speed, false);
  }, [speed]);

  return (
    <div className="relative h-[44px]">
      <div
        ref={containerRef}
        className="absolute inset-0 cursor-pointer transition-opacity duration-[220ms] ease-out"
        style={{ opacity: ready ? 1 : 0 }}
      />
      <div
        className="absolute inset-0 transition-opacity duration-[220ms] ease-out"
        style={{ opacity: ready ? 0 : 1, pointerEvents: ready ? "none" : "auto" }}
      >
        {!ready ? <WaveformSkeleton /> : null}
      </div>
    </div>
  );
}
