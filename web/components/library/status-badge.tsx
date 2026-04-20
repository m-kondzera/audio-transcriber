type Status = "done" | "processing" | "pending" | "failed";

const CONFIG: Record<
  Status,
  { bg: string; color: string; label: string }
> = {
  done:       { bg: "color-mix(in srgb, var(--accent) 16%, transparent)", color: "var(--accent)", label: "DONE" },
  processing: { bg: "color-mix(in srgb, var(--warm) 20%, transparent)",   color: "var(--warm)",   label: "PROCESSING" },
  pending:    { bg: "color-mix(in srgb, var(--warm) 20%, transparent)",   color: "var(--warm)",   label: "PENDING" },
  failed:     { bg: "color-mix(in srgb, var(--danger) 18%, transparent)", color: "var(--danger)", label: "ERROR" },
};

export function StatusBadge({ status }: { status: Status | string }) {
  const s = CONFIG[(status as Status)] ?? CONFIG.done;
  return (
    <span
      className="font-mono text-[9.5px] font-semibold tracking-[0.08em] px-1.5 py-0.5 rounded"
      style={{ background: s.bg, color: s.color }}
    >
      {s.label}
    </span>
  );
}
