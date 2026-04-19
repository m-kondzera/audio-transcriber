"use client";
import { Download, X } from "lucide-react";

const FORMATS = [
  { f: "txt", label: "Plain text" },
  { f: "srt", label: "SubRip subtitles" },
  { f: "vtt", label: "Web VTT" },
  { f: "json", label: "Structured data" },
] as const;

export function ExportModal({
  open, onClose, transcript,
}: {
  open: boolean;
  onClose: () => void;
  transcript: { id: string; title: string };
}) {
  if (!open) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-start justify-center p-8 backdrop-blur-sm"
      style={{ background: "rgba(0,0,0,0.5)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-16 w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-10px_rgba(0,0,0,0.8)]"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-base font-bold">Export transcript</h2>
            <p className="mt-0.5 text-xs text-muted/70">{transcript.title}</p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-[var(--overlay-1)] hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4">
          <div className="grid gap-2">
            {FORMATS.map((o) => (
              <a
                key={o.f}
                href={`/api/transcriptions/${transcript.id}/export?format=${o.f}`}
                onClick={onClose}
                className="flex items-center gap-3 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-3 py-2 text-sm hover:border-accent/30 hover:bg-[var(--overlay-2)]"
              >
                <span className="rounded bg-accent/10 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-accent">
                  .{o.f}
                </span>
                <span className="font-medium">{o.label}</span>
                <Download className="ml-auto h-4 w-4 text-muted" />
              </a>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
