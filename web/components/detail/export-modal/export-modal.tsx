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
import { Dialog } from "@/components/ui/dialog";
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

  return (
    <Dialog open={open} onClose={onClose} labelledBy="export-modal-title" maxWidth={720}>
      {/* Header */}
      <div
        className="flex items-center justify-between px-6 py-4"
        style={{ borderBottom: "1px solid var(--border)" }}
      >
        <div>
          <h2 id="export-modal-title" className="text-base font-bold" style={{ color: "var(--fg)" }}>
            Export transcript
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: "color-mix(in srgb, var(--muted) 70%, transparent)" }}>
            {mode.kind === "single" ? mode.transcript.title : `${mode.ids.length} transcripts`}
          </p>
        </div>
        <button
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
          style={{ color: "var(--muted)" }}
          onMouseEnter={(e) => (e.currentTarget.style.background = "var(--surface-2)")}
          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="grid" style={{ gridTemplateColumns: "220px 1fr" }}>
        <div className="p-3" style={{ borderRight: "1px solid var(--border)", background: "var(--surface-2)" }}>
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
              <p
                className="rounded-lg p-4 text-xs"
                style={{
                  border: "1px solid var(--border)",
                  background: "var(--surface-2)",
                  color: "var(--muted)",
                }}
              >
                Bundle of {mode.ids.length} {format.toUpperCase()} files delivered as a single .zip.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Footer */}
      <div
        className="flex items-center gap-3 px-6 py-4"
        style={{ borderTop: "1px solid var(--border)" }}
      >
        {error ? (
          <span className="text-xs" style={{ color: "var(--danger)" }}>{error}</span>
        ) : (
          <span className="font-mono text-[11px]" style={{ color: "color-mix(in srgb, var(--muted) 70%, transparent)" }}>
            {filename}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-[12.5px] font-semibold transition-colors"
            style={{
              border: "1px solid var(--border)",
              background: "var(--surface-2)",
              color: "var(--fg)",
            }}
          >
            Cancel
          </button>
          <button
            onClick={download}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg px-5 py-2 text-[13px] font-bold transition-all disabled:opacity-60"
            style={{
              background: "var(--accent)",
              color: "var(--accent-fg)",
              boxShadow: "0 1px 0 rgba(255,255,255,0.15) inset, 0 4px 14px -8px color-mix(in srgb, var(--accent) 60%, transparent)",
            }}
          >
            <Download className="h-3.5 w-3.5" />
            {busy ? "Preparing…" : `Download .${format}`}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
