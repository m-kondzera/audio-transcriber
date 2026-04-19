"use client";

import type { ExportFormat } from "@/lib/exporters";

export const EXPORT_FORMATS = [
  { f: "txt",  label: "Plain text", desc: "Flowing prose, optional speakers", ext: "TXT" },
  { f: "srt",  label: "SubRip",     desc: "Subtitles for video editors",      ext: "SRT" },
  { f: "vtt",  label: "Web VTT",    desc: "HTML5 <track> captions",           ext: "VTT" },
  { f: "json", label: "JSON",       desc: "Full structured data",             ext: "JSON" },
  { f: "docx", label: "Word",       desc: "Transcript + summary",             ext: "DOCX" },
  { f: "pdf",  label: "PDF",        desc: "Print-ready report",               ext: "PDF" },
] as const;

export function ExportFormatSidebar({
  value,
  onChange,
}: {
  value: ExportFormat;
  onChange: (f: ExportFormat) => void;
}) {
  return (
    <nav className="flex flex-col gap-1">
      <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-widest text-muted/60">
        Format
      </p>
      {EXPORT_FORMATS.map(({ f, label, desc, ext }) => {
        const active = value === f;
        return (
          <button
            key={f}
            type="button"
            onClick={() => onChange(f as ExportFormat)}
            className={[
              "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
              active
                ? "bg-accent/15 text-foreground"
                : "text-muted hover:bg-[var(--overlay-1)] hover:text-foreground",
            ].join(" ")}
          >
            <span
              className={[
                "shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold",
                active
                  ? "bg-accent/20 text-accent"
                  : "bg-[var(--overlay-2)] text-muted",
              ].join(" ")}
            >
              {ext}
            </span>
            <span className="min-w-0">
              <span className="block text-[12.5px] font-semibold leading-tight">{label}</span>
              <span className="block truncate text-[10.5px] text-muted/70">{desc}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
