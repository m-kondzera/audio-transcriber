"use client";
import { TranscriptCard, type LibraryTranscript } from "./transcript-card";

export function CardsView({
  items, has, bulkMode, onToggle, onExport,
}: {
  items: LibraryTranscript[];
  has: (id: string) => boolean;
  bulkMode: boolean;
  onToggle: (id: string) => void;
  onExport?: (id: string) => void;
}) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((t) => (
        <TranscriptCard
          key={t.id}
          t={t}
          bulkMode={bulkMode}
          isSel={has(t.id)}
          onToggle={() => onToggle(t.id)}
          onExport={onExport}
        />
      ))}
    </ul>
  );
}
