// web/components/library/cards-view.tsx
"use client";

import { TranscriptCard, type LibraryTranscript } from "./transcript-card";

export function CardsView({
  items,
  has,
  bulkMode,
  onToggle,
}: {
  items: LibraryTranscript[];
  has: (id: string) => boolean;
  bulkMode: boolean;
  onToggle: (id: string) => void;
  /** @deprecated — forwarded by library-view; will be removed in Task 2.8 */
  onExport?: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
      {items.map((r) => (
        <TranscriptCard
          key={r.id}
          item={r}
          bulkMode={bulkMode}
          selected={has(r.id)}
          onToggle={onToggle}
        />
      ))}
    </div>
  );
}
