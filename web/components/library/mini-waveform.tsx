import { waveSeed } from "@/lib/waveform";

export function MiniWaveform({
  id,
  width = 80,
  height = 22,
  played = 0,
  bars = 28,
}: {
  id: string;
  width?: number | string;
  height?: number;
  played?: number;
  bars?: number;
}) {
  const values = waveSeed(id, bars);
  return (
    <span
      className="wave-bars inline-flex items-center gap-[2px]"
      style={{ width, height }}
      aria-hidden
    >
      {values.map((v, i) => (
        <span
          key={i}
          className={
            "min-w-[2px] flex-1 rounded-[2px] " +
            (i / values.length <= played
              ? "bg-accent"
              : "bg-accent/25")
          }
          style={{ height: `${Math.max(12, v * 100)}%` }}
        />
      ))}
    </span>
  );
}
