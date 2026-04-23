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
    let cancelled = false;

    // Preflight: the audio route returns 404 with body {code:"AUDIO_MISSING"}
    // when the R2 object isn't there (e.g. the pipeline's WAV upload
    // previously failed). Without this check WaveSurfer silently never
    // reaches `ready` and the play button looks broken forever.
    //
    // `redirect: "manual"` stops the browser from following the 302 to the
    // presigned R2 URL. The signature is scoped to GET, so a HEAD on it 403s,
    // and some fetch-wrapping browser extensions surface that as an
    // unhandled "Failed to fetch". We only need our own route's status.
    (async () => {
      try {
        const res = await fetch(src, { method: "HEAD", redirect: "manual" });
        if (cancelled) return;
        if (res.status === 404) {
          callbacksRef.current.onAudioMissing?.();
          return;
        }
      } catch {
        // Genuine network failure: let WaveSurfer try — its own error path
        // is more informative than a swallowed preflight.
      }
      if (cancelled || !containerRef.current) return;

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

      waveRef.current = {
        play: () => ws.play(),
        pause: () => ws.pause(),
        seekTo: (sec) => {
          const d = ws.getDuration() || 1;
          ws.seekTo(Math.max(0, Math.min(1, sec / d)));
        },
        setSpeed: (r) => ws.setPlaybackRate(r, false),
      };
    })();

    return () => {
      cancelled = true;
      waveRef.current = null;
      setReady(false);
      if (wsRef.current) {
        wsRef.current.destroy();
        wsRef.current = null;
      }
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
