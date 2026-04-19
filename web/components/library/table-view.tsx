"use client";
import { TranscriptRow } from "./transcript-row";
import type { LibraryTranscript } from "./transcript-card";

export function TableView({
  items, has, bulkMode, onToggle, onEnterBulk, folders,
}: {
  items: LibraryTranscript[];
  has: (id: string) => boolean;
  bulkMode: boolean;
  onToggle: (id: string) => void;
  onEnterBulk: (id: string) => void;
  folders: Record<string, string>;
}) {

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div
        className="grid items-center gap-4 border-b border-border bg-[var(--overlay-1)] px-4 py-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted/70"
        style={{ gridTemplateColumns: "28px 1fr 80px 80px 120px 120px 40px" }}
      >
        <span /><span>Title</span><span>Lang</span><span>Dur</span>
        <span>Folder</span><span>Created</span><span />
      </div>
      {items.map((t, i) => (
        <TranscriptRow
          key={t.id}
          t={t}
          bulkMode={bulkMode}
          isSel={has(t.id)}
          onToggle={() => onToggle(t.id)}
          onEnterBulk={() => onEnterBulk(t.id)}
          folders={folders}
          zebra={i % 2 === 1}
        />
      ))}
    </div>
  );
}
