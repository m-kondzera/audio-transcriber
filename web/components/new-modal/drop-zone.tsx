"use client";

import { UploadCloud } from "lucide-react";
import { useState } from "react";

export function DropZone({
  file,
  onFile,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      className="block rounded-xl cursor-pointer transition-all"
      style={{
        border: `1.5px dashed ${dragging ? "var(--accent)" : "var(--border)"}`,
        background: dragging
          ? "color-mix(in srgb, var(--accent) 7%, transparent)"
          : "color-mix(in srgb, var(--surface-2) 50%, transparent)",
        padding: "28px 20px",
      }}
    >
      <input
        type="file"
        className="hidden"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      <div className="flex flex-col items-center text-center">
        <div
          className="h-11 w-11 rounded-xl flex items-center justify-center mb-3"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            color: dragging ? "var(--accent)" : "var(--muted)",
          }}
        >
          <UploadCloud size={20} />
        </div>
        <div className="text-[14px] font-semibold" style={{ color: "var(--fg)" }}>
          {file ? (
            <span style={{ color: "var(--accent)" }}>{file.name}</span>
          ) : (
            "Drop an audio file or click to browse"
          )}
        </div>
        <div
          className="mt-1 font-mono text-[10.5px] tracking-wide"
          style={{ color: "var(--muted)" }}
        >
          WAV · MP3 · M4A · OGG · FLAC · OPUS · WEBM · MP4
        </div>
      </div>
    </label>
  );
}
