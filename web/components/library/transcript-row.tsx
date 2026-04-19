import React from "react";
import Link from "next/link";
import { formatDuration, formatRelative } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import type { LibraryTranscript } from "./transcript-card";

// Intentional duplication per "focused file" rule — see transcript-card.tsx for original.
function SelectCheckbox({
  checked,
  bulkMode,
  onChange,
}: {
  checked: boolean;
  bulkMode: boolean;
  onChange: () => void;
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
        (visible ? "opacity-100" : "opacity-0 group-hover:opacity-100")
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

const GRID = "28px 1fr 80px 80px 120px 120px 40px";

export function TranscriptRow({
  t,
  bulkMode,
  isSel,
  onToggle,
  onEnterBulk,
  folders,
  zebra,
}: {
  t: LibraryTranscript;
  bulkMode: boolean;
  isSel: boolean;
  onToggle: () => void;
  onEnterBulk: () => void;
  folders: Record<string, string>;
  zebra: boolean;
}): React.JSX.Element {
  const folderName = t.folderId ? (folders[t.folderId] ?? "—") : "—";

  const rowBg = isSel
    ? "rgba(0,226,142,0.06)"
    : zebra
    ? "rgba(255,255,255,0.015)"
    : "transparent";

  const baseRowStyle: React.CSSProperties = {
    gridTemplateColumns: GRID,
    background: rowBg,
  };

  const cells = (
    <>
      {/* Checkbox */}
      <div className="flex items-center">
        <SelectCheckbox checked={isSel} bulkMode={bulkMode} onChange={onToggle} />
      </div>

      {/* Title + status */}
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[13px] font-medium text-foreground/90">
          {t.title}
        </span>
        <StatusBadge status={t.status} progress={t.progress} compact />
      </div>

      {/* Language */}
      <div className="text-[11px] font-mono uppercase text-[var(--muted)]">
        {t.language ?? "—"}
      </div>

      {/* Duration */}
      <div className="text-[11px] font-mono tabular-nums text-[var(--muted)]">
        {formatDuration(t.durationSec)}
      </div>

      {/* Folder */}
      <div className="truncate text-[11px] text-[var(--muted-2)]">
        {folderName}
      </div>

      {/* Relative time */}
      <div className="text-[11px] text-[var(--muted-2)]">
        {formatRelative(t.createdAt)}
      </div>

      {/* Quick action — More */}
      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEnterBulk();
          }}
          aria-label="More"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-muted/60 transition-colors hover:bg-[var(--overlay-2)] hover:text-foreground"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor">
            <circle cx="8" cy="3.5" r="1.25" />
            <circle cx="8" cy="8" r="1.25" />
            <circle cx="8" cy="12.5" r="1.25" />
          </svg>
        </button>
      </div>
    </>
  );

  const sharedClass =
    "group grid items-center gap-4 px-4 py-3 transition-colors border-b border-[var(--overlay-1)] last:border-b-0";

  if (bulkMode) {
    return (
      <div
        className={sharedClass + " cursor-pointer"}
        style={baseRowStyle}
        onClick={onToggle}
      >
        {cells}
      </div>
    );
  }

  return (
    <div className={sharedClass} style={baseRowStyle}>
      <Link
        href={`/t/${t.id}`}
        className="contents"
        style={{ display: "contents" }}
      >
        {cells}
      </Link>
    </div>
  );
}
