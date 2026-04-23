"use client";

import { Braces, Captions, ChevronDown, Download, FileCode2, FileText, File as FileIcon } from "lucide-react";
import { useState } from "react";
import { Popover } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";

type ContentMode = "original" | "translation" | "both";
type ExportFormat = "txt" | "srt" | "vtt" | "md" | "pdf" | "docx" | "json";

export function ExportQuickPopover({ transcriptId }: { transcriptId: string }) {
  const [content, setContent] = useState<ContentMode>("original");
  const [includeTimestamps, setIncludeTimestamps] = useState(true);
  const [includeSpeakers, setIncludeSpeakers] = useState(false);

  const items: { id: ExportFormat; label: string; ext: string; Icon: React.ComponentType<{ size?: number; style?: React.CSSProperties }> }[] = [
    { id: "txt",  label: "Plain text",    ext: ".txt",  Icon: FileText },
    { id: "srt",  label: "Subtitles",     ext: ".srt",  Icon: Captions },
    { id: "vtt",  label: "WebVTT",        ext: ".vtt",  Icon: Captions },
    { id: "md",   label: "Markdown",      ext: ".md",   Icon: FileCode2 },
    { id: "pdf",  label: "PDF",           ext: ".pdf",  Icon: FileIcon },
    { id: "docx", label: "Word document", ext: ".docx", Icon: FileText },
    { id: "json", label: "JSON (raw)",    ext: ".json", Icon: Braces },
  ];

  async function download(fmt: ExportFormat) {
    const optsB64 = btoa(JSON.stringify({
      timestamps: includeTimestamps,
      speakers: includeSpeakers,
      chapters: true,
      summary: false,
      highlights: false,
    }));
    const res = await fetch(
      `/api/transcriptions/${transcriptId}/export?format=${fmt}&content=${content}&opts=${optsB64}`,
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    const cd = res.headers.get("content-disposition") ?? "";
    const match = /filename="?([^"]+)"?/.exec(cd);
    a.download = match?.[1] ?? `transcript.${fmt}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Popover
      trigger={({ open, toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className={
            "h-8 flex items-center gap-1.5 rounded-lg text-[12px] font-semibold px-2.5 transition-all cursor-pointer " +
            (open
              ? ""
              : "bg-[color-mix(in_srgb,var(--accent)_12%,var(--surface-2))] hover:bg-[color-mix(in_srgb,var(--accent)_22%,var(--surface-2))]")
          }
          style={{
            background: open ? "var(--accent)" : undefined,
            border: open
              ? "1px solid var(--accent)"
              : "1px solid color-mix(in srgb, var(--accent) 35%, var(--border))",
            color: open ? "var(--accent-fg)" : "var(--accent)",
            boxShadow: open
              ? "0 1px 0 color-mix(in srgb, white 25%, transparent) inset, 0 4px 12px -4px color-mix(in srgb, var(--accent) 55%, transparent)"
              : "none",
          }}
        >
          <Download size={12} strokeWidth={2.5} />
          Export
          <ChevronDown
            size={11}
            style={{
              transform: open ? "rotate(180deg)" : "none",
              transition: "transform .15s",
            }}
          />
        </button>
      )}
      content={() => (
        <div className="w-[300px] p-1.5">
          <div
            className="px-2.5 pt-1.5 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em]"
            style={{ color: "var(--muted)" }}
          >
            Content
          </div>
          <div
            className="flex p-0.5 mx-1 mb-1 rounded-md"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
          >
            {[
              { id: "original",    label: "Original",    sub: "" },
              { id: "translation", label: "Translation", sub: "EN" },
              { id: "both",        label: "Both",        sub: "" },
            ].map((t) => {
              const active = content === (t.id as ContentMode);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setContent(t.id as ContentMode)}
                  className="flex-1 h-7 rounded text-[11px] font-semibold transition-all cursor-pointer flex items-center justify-center gap-1"
                  style={{
                    background: active ? "var(--surface)" : "transparent",
                    color: active ? "var(--fg)" : "var(--muted)",
                  }}
                >
                  {t.label}
                  {t.sub ? (
                    <span
                      className="font-mono text-[9px] px-1 py-px rounded"
                      style={{
                        background: active
                          ? "color-mix(in srgb, var(--accent) 15%, transparent)"
                          : "transparent",
                        color: active ? "var(--accent)" : "var(--muted)",
                      }}
                    >
                      {t.sub}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div
            className="px-2.5 pt-2 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em]"
            style={{ color: "var(--muted)" }}
          >
            Format
          </div>
          {items.map(({ id, label, ext, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => download(id)}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] hover:bg-[var(--surface-2)] transition-colors cursor-pointer"
              style={{ color: "var(--fg)" }}
            >
              <Icon size={13} style={{ color: "var(--muted)" }} />
              <span>{label}</span>
              <span className="ml-auto font-mono text-[10.5px]" style={{ color: "var(--muted)" }}>
                {ext}
              </span>
            </button>
          ))}

          <div className="h-px my-1.5 mx-2" style={{ background: "var(--border)" }} />

          <div
            className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px] rounded hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <Checkbox
              checked={includeTimestamps}
              onChange={setIncludeTimestamps}
              ariaLabel="Include timestamps"
            />
            Include timestamps
          </div>
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px] rounded hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <Checkbox
              checked={includeSpeakers}
              onChange={setIncludeSpeakers}
              ariaLabel="Include speaker labels"
            />
            Include speaker labels
          </div>
        </div>
      )}
      placement="bottom-end"
    />
  );
}
