export function MiniWaveform({
  seed = 0,
  width = 48,
  height = 16,
  bars = 18,
  fillMode = false,
}: {
  seed?: number;
  width?: number;
  height?: number;
  bars?: number;
  fillMode?: boolean;
}) {
  const values = Array.from({ length: bars }, (_, i) =>
    0.25 +
    Math.abs(Math.sin((i + seed) * 1.3)) * 0.72 +
    Math.abs(Math.sin((i + seed) * 0.4)) * 0.15,
  );
  const barW = fillMode ? (100 / bars) * 0.55 : 1.6;
  const gap = fillMode ? (100 / bars) * 0.45 : 1.0;
  const step = barW + gap;
  const vb = fillMode ? `0 0 100 ${height}` : `0 0 ${bars * 2.6} ${height}`;
  return (
    <svg
      width={fillMode ? "100%" : width}
      height={height}
      viewBox={vb}
      preserveAspectRatio={fillMode ? "none" : "xMidYMid meet"}
    >
      {values.map((h, i) => {
        const hPx = Math.min(1, h) * (height - 2);
        const x = fillMode ? i * step : i * 2.6;
        const w = fillMode ? barW : 1.6;
        return (
          <rect
            key={i}
            x={x}
            y={(height - hPx) / 2}
            width={w}
            height={hPx}
            rx={Math.min(w / 2, 0.9)}
            fill="var(--accent)"
            opacity={0.6}
          />
        );
      })}
    </svg>
  );
}

/** Deterministic seed from a transcript id — stable across renders. */
export function seedFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h) % 997;
}
