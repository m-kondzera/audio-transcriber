"use client";

import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import type WaveSurferType from "wavesurfer.js";
import { formatDuration } from "@/lib/format";

export type WaveformHandle = {
  seekTo(sec: number): void;
  play(): void;
  pause(): void;
  skip(deltaSec: number): void;
  setSpeed(rate: number): void;
};

export function WaveformPlayer({
  src,
  handleRef,
  onTimeUpdate,
  hideDefaultControls,
}: {
  src: string;
  handleRef?: React.Ref<WaveformHandle>;
  onTimeUpdate?: (sec: number) => void;
  hideDefaultControls?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<WaveSurferType | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [total, setTotal] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let ws: WaveSurferType | null = null;

    (async () => {
      const { default: WaveSurfer } = await import("wavesurfer.js");
      if (cancelled || !containerRef.current) return;
      ws = WaveSurfer.create({
        container: containerRef.current,
        waveColor: "rgba(0, 226, 142, 0.28)",
        progressColor: "#00e28e",
        cursorColor: "rgba(255,255,255,0.5)",
        cursorWidth: 1,
        height: 56,
        barWidth: 2,
        barGap: 1,
        barRadius: 2,
        normalize: true,
        url: src,
      });
      wsRef.current = ws;
      ws.on("ready", () => {
        if (!cancelled && ws) {
          setTotal(ws.getDuration());
          setReady(true);
        }
      });
      ws.on("play", () => setPlaying(true));
      ws.on("pause", () => setPlaying(false));
      ws.on("finish", () => setPlaying(false));
      ws.on("timeupdate", (t: number) => {
        setCurrent(t);
        onTimeUpdate?.(t);
      });
    })();

    return () => {
      cancelled = true;
      try {
        ws?.destroy();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, [src, onTimeUpdate]);

  useImperativeHandle(
    handleRef,
    () => ({
      seekTo(sec: number) {
        const ws = wsRef.current;
        if (!ws) return;
        const d = ws.getDuration() || 1;
        ws.seekTo(Math.max(0, Math.min(1, sec / d)));
      },
      play() {
        void wsRef.current?.play();
      },
      pause() {
        wsRef.current?.pause();
      },
      skip(deltaSec: number) {
        const ws = wsRef.current;
        if (!ws) return;
        const d = ws.getDuration() || 1;
        const next = Math.max(0, Math.min(d, ws.getCurrentTime() + deltaSec));
        ws.seekTo(next / d);
      },
      setSpeed(rate: number) {
        wsRef.current?.setPlaybackRate(rate);
      },
    }),
    [],
  );

  const toggle = () => {
    const ws = wsRef.current;
    if (!ws) return;
    if (ws.isPlaying()) ws.pause();
    else void ws.play();
  };

  return (
    <div className="flex w-full items-center gap-4">
      {!hideDefaultControls && (
        <button
          onClick={toggle}
          disabled={!ready}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground transition hover:opacity-90 disabled:opacity-40"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div ref={containerRef} className="min-h-[56px] w-full" />
        {!hideDefaultControls && (
          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-muted">
            <span>{formatDuration(current)}</span>
            <span>{formatDuration(total)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
