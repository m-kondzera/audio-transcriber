"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, X } from "lucide-react";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary } from "@/lib/big-summary";
import {
  DEFAULT_EXPORT_OPTIONS, fileExtFor,
  type ExportFormat, type ExportOptions,
} from "@/lib/exporters";
import { ExportFormatSidebar } from "./export-format-sidebar";
import { ExportOptionsComp } from "./export-options";
import { ExportPreview } from "./export-preview";

type Mode =
  | { kind: "single"; transcript: { id: string; title: string; segments: Segment[]; chapters: Chapter[]; highlights: Highlight[]; summary: BigSummary | null } }
  | { kind: "bundle"; ids: string[] };

export function ExportModal({
  open, onClose, mode,
}: {
  open: boolean;
  onClose: () => void;
  mode: Mode;
}) {
  const [format, setFormat] = useState<ExportFormat>("srt");
  const [opts, setOpts] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (!open) setError(null); }, [open]);

  const filename = useMemo(() => {
    if (mode.kind === "bundle") return "scribe-export.zip";
    const safe = mode.transcript.title.replace(/[^a-z0-9\-_.]+/gi, "_").slice(0, 80);
    return `${safe || "transcript"}.${fileExtFor(format)}`;
  }, [mode, format]);

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode.kind === "single") {
        const params = new URLSearchParams({
          format,
          opts: btoa(JSON.stringify(opts)),
        });
        window.location.href =
          `/api/transcriptions/${mode.transcript.id}/export?${params.toString()}`;
        // Download navigates via browser; close shortly.
        setTimeout(() => { setBusy(false); onClose(); }, 250);
      } else {
        const res = await fetch("/api/transcriptions/export-bundle", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: mode.ids, format, opts }),
        });
        if (!res.ok) throw new Error(await res.text());
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = filename; a.click();
        URL.revokeObjectURL(url);
        setBusy(false); onClose();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed");
      setBusy(false);
    }
  };

  if (!open) return null;
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-start justify-center p-8 backdrop-blur-sm"
      style={{ background: "rgba(0,0,0,0.5)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-16 w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-10px_rgba(0,0,0,0.8)]"
      >
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-base font-bold">Export transcript</h2>
            <p className="mt-0.5 text-xs text-muted/70">
              {mode.kind === "single" ? mode.transcript.title : `${mode.ids.length} transcripts`}
            </p>
          </div>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-[var(--overlay-1)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid" style={{ gridTemplateColumns: "220px 1fr" }}>
          <div className="border-r border-border bg-[var(--overlay-3)] p-3">
            <ExportFormatSidebar value={format} onChange={setFormat} />
          </div>
          <div className="p-5">
            <ExportOptionsComp format={format} opts={opts} onChange={setOpts} />
            <div className="mt-5">
              {mode.kind === "single" ? (
                <ExportPreview
                  format={format}
                  opts={opts}
                  segments={mode.transcript.segments}
                  chapters={mode.transcript.chapters}
                  highlights={mode.transcript.highlights}
                  summary={mode.transcript.summary}
                  title={mode.transcript.title}
                />
              ) : (
                <p className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] p-4 text-xs text-muted">
                  Bundle of {mode.ids.length} {format.toUpperCase()} files delivered as a single .zip.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-border px-6 py-4">
          {error ? (
            <span className="text-xs text-danger">{error}</span>
          ) : (
            <span className="font-mono text-[11px] text-muted/70">{filename}</span>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button onClick={onClose} className="rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-4 py-2 text-[12.5px] font-semibold">
              Cancel
            </button>
            <button
              onClick={download}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-b from-[#00c482] to-[#00a068] px-5 py-2 text-[13px] font-bold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.2)_inset,0_4px_14px_-8px_rgba(0,196,130,0.38)] transition-all hover:shadow-[0_1px_0_rgba(255,255,255,0.24)_inset,0_8px_20px_-10px_rgba(0,196,130,0.5)] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              {busy ? "Preparing…" : `Download .${format}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
