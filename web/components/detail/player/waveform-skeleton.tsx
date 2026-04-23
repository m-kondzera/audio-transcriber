"use client";

import { useMemo } from "react";

const BAR_COUNT = 160;

// Deterministic multi-harmonic sine pattern — reads as an organic audio
// waveform, not a periodic ripple. Pre-computed once per component so the
// skeleton is stable (no CLS, no hydration mismatch).
function useWaveformPattern(): number[] {
  return useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < BAR_COUNT; i++) {
      const t = i / BAR_COUNT;
      const h =
        0.38 +
        0.26 * Math.sin(t * Math.PI * 6) +
        0.16 * Math.sin(t * Math.PI * 13 + 1.3) +
        0.1 * Math.sin(t * Math.PI * 23 + 0.7);
      out.push(Math.max(0.14, Math.min(1, h)));
    }
    return out;
  }, []);
}

export function WaveformSkeleton() {
  const bars = useWaveformPattern();
  return (
    <div
      className="absolute inset-0 overflow-hidden rounded-[3px]"
      aria-hidden
    >
      {/* Bar silhouette — accent at low opacity, continuous with the real waveform palette */}
      <div className="absolute inset-0 flex items-center gap-[1.2px] waveform-bar-breathe">
        {bars.map((h, i) => (
          <div
            key={i}
            className="flex-1 rounded-[1px]"
            style={{
              height: `${Math.round(h * 100)}%`,
              background: "color-mix(in srgb, var(--accent) 22%, transparent)",
            }}
          />
        ))}
      </div>
      {/* Shimmer sweep — narrow accent gradient that travels across the bars */}
      <div
        className="absolute inset-y-0 waveform-shimmer-sweep pointer-events-none"
        style={{
          left: 0,
          width: "40%",
          background:
            "linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent) 55%, transparent) 50%, transparent 100%)",
          mixBlendMode: "screen",
        }}
      />
      <span className="sr-only">Loading audio waveform…</span>
    </div>
  );
}
