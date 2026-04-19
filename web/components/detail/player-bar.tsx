"use client";

import { useEffect } from "react";
import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { WaveformPlayer, type WaveformHandle } from "@/components/waveform-player";
import { formatDuration } from "@/lib/format";

const SPEED_STORAGE_KEY = "scribe.detail.speed";

export function PlayerBar({
  src,
  durationSec,
  currentTime,
  playing,
  speed,
  onTimeUpdate,
  onSkip,
  onTogglePlay,
  onSpeedChange,
  waveRef,
}: {
  src: string;
  durationSec: number | null;
  currentTime: number;
  playing: boolean;
  speed: number;
  onTimeUpdate: (sec: number) => void;
  onSkip: (deltaSec: number) => void;
  onTogglePlay: () => void;
  onSpeedChange: () => void;
  waveRef: React.Ref<WaveformHandle>;
}) {
  const total = durationSec ?? 0;
  const remaining = Math.max(0, total - currentTime);

  // Write speed to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(SPEED_STORAGE_KEY, String(speed));
    } catch {
      // ignore — SSR or storage blocked
    }
  }, [speed]);

  return (
    <div className="flex items-center gap-4">
      {/* -15s */}
      <button
        onClick={() => onSkip(-15)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition"
        style={{
          background: "var(--overlay-1)",
          border: "1px solid var(--overlay-2)",
          color: "var(--muted)",
        }}
        onMouseEnter={(e) =>
          (e.currentTarget.style.color = "var(--foreground)")
        }
        onMouseLeave={(e) =>
          (e.currentTarget.style.color = "var(--muted)")
        }
        aria-label="Rewind 15 seconds"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>

      {/* Play / Pause */}
      <button
        onClick={onTogglePlay}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition hover:opacity-90"
        style={{ background: "var(--accent)", color: "var(--accent-foreground, #000)" }}
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Play className="h-4 w-4" />
        )}
      </button>

      {/* +15s */}
      <button
        onClick={() => onSkip(15)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition"
        style={{
          background: "var(--overlay-1)",
          border: "1px solid var(--overlay-2)",
          color: "var(--muted)",
        }}
        onMouseEnter={(e) =>
          (e.currentTarget.style.color = "var(--foreground)")
        }
        onMouseLeave={(e) =>
          (e.currentTarget.style.color = "var(--muted)")
        }
        aria-label="Forward 15 seconds"
      >
        <RotateCw className="h-3.5 w-3.5" />
      </button>

      {/* Waveform + time readout */}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <WaveformPlayer
          src={src}
          handleRef={waveRef}
          onTimeUpdate={onTimeUpdate}
          hideDefaultControls
        />
        <div
          className="flex items-center justify-between font-mono text-[10px] tabular-nums"
          style={{ color: "var(--muted-2, var(--muted))" }}
        >
          <span>{formatDuration(currentTime)}</span>
          <span
            className="font-semibold"
            style={{ color: "var(--muted)" }}
          >
            {formatDuration(remaining)} remaining
          </span>
          <span>{formatDuration(total)}</span>
        </div>
      </div>

      {/* Speed pill */}
      <div className="flex items-center gap-1">
        <button
          onClick={onSpeedChange}
          className="rounded-lg px-2 py-1 font-mono text-[11px] font-bold transition"
          style={{
            background: "var(--overlay-1)",
            border: "1px solid var(--overlay-2)",
            color: "var(--muted)",
          }}
          aria-label={`Playback speed ${speed}×, click to cycle`}
        >
          {speed % 1 === 0 ? speed.toFixed(1) : speed}×
        </button>
      </div>
    </div>
  );
}
