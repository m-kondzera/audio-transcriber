import Link from "next/link";
import { formatDuration, formatRelative } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import { MiniWaveform } from "./mini-waveform";

export type LibraryTranscript = {
  id: string;
  title: string;
  text: string | null;
  status: string;
  progress: number;
  language: string | null;
  durationSec: number | null;
  folderId: string | null;
  createdAt: Date | string;
};

function SelectCheckbox({
  checked,
  bulkMode,
  onChange,
  className,
}: {
  checked: boolean;
  bulkMode: boolean;
  onChange: () => void;
  className?: string;
}) {
  const visible = bulkMode || checked;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onChange();
      }}
      aria-label={checked ? "Deselect" : "Select"}
      className={
        "transition-opacity " +
        (visible ? "opacity-100" : "opacity-0 group-hover:opacity-100") +
        " " +
        (className ?? "")
      }
    >
      <span
        className={
          "flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border-[1.5px] transition-all " +
          (checked
            ? "border-accent bg-accent text-accent-foreground"
            : "border-[var(--overlay-2)] bg-[var(--overlay-1)]")
        }
      >
        {checked ? (
          <svg
            viewBox="0 0 20 20"
            className="h-3 w-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="4 10 8 14 16 6" />
          </svg>
        ) : null}
      </span>
    </button>
  );
}

export function TranscriptCard({
  t,
  bulkMode,
  isSel,
  onToggle,
  onEnterBulk,
  onExport,
}: {
  t: LibraryTranscript;
  bulkMode: boolean;
  isSel: boolean;
  onToggle: () => void;
  onEnterBulk: () => void;
  onExport?: (id: string) => void;
}) {
  const cardClass =
    "group relative rounded-2xl p-5 shadow-sm backdrop-blur-md transition-all duration-300 border " +
    (isSel
      ? "border-accent/45 bg-accent/5 shadow-accent/20"
      : "border-[var(--overlay-1)] bg-surface/40 hover:-translate-y-1 hover:border-accent/30 hover:bg-surface hover:shadow-xl hover:shadow-accent/10");

  const inner = (
    <>
      {/* Checkbox */}
      <SelectCheckbox
        checked={isSel}
        bulkMode={bulkMode}
        onChange={onToggle}
        className="absolute left-4 top-4 z-10"
      />

      {/* Quick actions (non-bulk only) */}
      {!bulkMode && (
        <div className="absolute right-3 top-3 z-10 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); e.preventDefault(); onExport?.(t.id); }}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--overlay-1)] text-muted/70 transition-colors hover:bg-[var(--overlay-2)] hover:text-foreground"
            aria-label="Export"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 2v8M5 7l3 3 3-3M2 12v1a1 1 0 001 1h10a1 1 0 001-1v-1" />
            </svg>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onEnterBulk();
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--overlay-1)] text-muted/70 transition-colors hover:bg-[var(--overlay-2)] hover:text-foreground"
            aria-label="More"
          >
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor">
              <circle cx="8" cy="3.5" r="1.25" />
              <circle cx="8" cy="8" r="1.25" />
              <circle cx="8" cy="12.5" r="1.25" />
            </svg>
          </button>
        </div>
      )}

      <div className="mt-4 flex items-start justify-between gap-3">
        <h3 className="line-clamp-2 pr-12 text-[15px] font-semibold leading-snug text-foreground/90 transition-colors group-hover:text-foreground">
          {t.title}
        </h3>
        <StatusBadge status={t.status} progress={t.progress} />
      </div>

      <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted transition-colors group-hover:text-muted/80">
        {t.text || (t.status === "processing" ? "Transcribing your audio…" : "—")}
      </p>

      {/* Waveform strip */}
      <div
        className="mt-4 -mx-1 px-1"
        style={{ opacity: t.status === "done" ? 0.9 : 0.4 }}
      >
        <MiniWaveform id={t.id} width="100%" height={26} />
      </div>

      {/* Chips row */}
      <div className="mt-4 flex items-center gap-2 text-[11px] text-muted/70">
        <span className="flex items-center gap-1 rounded-md bg-[var(--overlay-1)] px-2 py-1 font-medium">
          {t.language?.toUpperCase() ?? "—"}
        </span>
        <span className="flex items-center gap-1 rounded-md bg-[var(--overlay-1)] px-2 py-1 font-mono">
          {formatDuration(t.durationSec)}
        </span>
        <span className="ml-auto font-medium">{formatRelative(t.createdAt)}</span>
      </div>
    </>
  );

  if (bulkMode) {
    return (
      <li className={cardClass}>
        <button
          type="button"
          className="block w-full text-left"
          onClick={onToggle}
        >
          {inner}
        </button>
      </li>
    );
  }

  return (
    <li className={cardClass}>
      <Link href={`/t/${t.id}`} className="block">
        {inner}
      </Link>
    </li>
  );
}
