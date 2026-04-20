export function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center gap-0.5">
      <span className="text-[8.5px] mr-0.5" style={{ color: "var(--muted)" }}>{label}</span>
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          className="h-1 w-1 rounded-full"
          style={{
            background:
              i <= value
                ? "var(--accent)"
                : "color-mix(in srgb, var(--fg) 12%, transparent)",
          }}
        />
      ))}
    </div>
  );
}
