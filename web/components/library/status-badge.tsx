import { Sparkles } from "lucide-react";

export function StatusBadge({
  status,
  progress,
  compact,
}: {
  status: string;
  progress: number;
  compact?: boolean;
}) {
  const base =
    "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider";

  if (compact) {
    if (status === "done") {
      return (
        <span className="rounded border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
          Done
        </span>
      );
    }
    if (status === "processing") {
      return (
        <span className="text-[10px] rounded px-1 py-0.5 font-mono bg-accent/10 text-accent border border-accent/20">
          {progress}%
        </span>
      );
    }
    if (status === "failed") {
      return (
        <span className="text-[10px] rounded px-1 py-0.5 font-mono bg-danger/10 text-danger border border-danger/20">
          ERR
        </span>
      );
    }
    return null;
  }

  if (status === "done") {
    return (
      <span className={base + " bg-emerald-500/10 text-emerald-400 border-emerald-500/20"}>
        <Sparkles className="h-3 w-3" />
        Done
      </span>
    );
  }
  if (status === "processing") {
    return (
      <span className={base + " bg-accent/10 text-accent border-accent/20 relative overflow-hidden"}>
        <span className="h-1.5 w-1.5 rounded-full bg-accent animate-ping" />
        {progress}%
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className={base + " bg-danger/10 text-danger border-danger/20"}>Failed</span>
    );
  }
  return (
    <span className={base + " bg-[var(--overlay-1)] text-muted border-[var(--overlay-2)]"}>
      Pending
    </span>
  );
}
