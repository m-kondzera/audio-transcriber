"use client";

import type { ExportFormat, ExportOptions } from "@/lib/exporters";

type OptionKey = keyof ExportOptions;

type OptionMeta = {
  key: OptionKey;
  label: string;
};

const OPTIONS: OptionMeta[] = [
  { key: "timestamps",  label: "Timestamps" },
  { key: "speakers",    label: "Speakers" },
  { key: "chapters",    label: "Chapters" },
  { key: "summary",     label: "Summary" },
  { key: "highlights",  label: "Highlights" },
];

function forcedTooltip(key: OptionKey, format: ExportFormat): string | null {
  if (key === "timestamps" && format === "srt") return "Always included for SRT";
  if (key === "timestamps" && format === "vtt") return "Always included for VTT";
  if (key === "timestamps" && format === "json") return "Always included for JSON";
  return null;
}

function isForced(key: OptionKey, format: ExportFormat): boolean {
  return forcedTooltip(key, format) !== null;
}

function isApplicable(key: OptionKey, format: ExportFormat): boolean {
  // srt/vtt: only speakers applies freely; timestamps forced; chapters/summary/highlights not applicable
  if (format === "srt" || format === "vtt") {
    return key === "timestamps" || key === "speakers";
  }
  return true;
}

export function ExportOptionsComp({
  format,
  opts,
  onChange,
}: {
  format: ExportFormat;
  opts: ExportOptions;
  onChange: (o: ExportOptions) => void;
}) {
  return (
    <div>
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted/60">
        Options
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {OPTIONS.map(({ key, label }) => {
          const applicable = isApplicable(key, format);
          const forced = applicable && isForced(key, format);
          const tooltip = forcedTooltip(key, format);
          const checked = forced ? true : opts[key];
          const disabled = forced || !applicable;

          return (
            <label
              key={key}
              title={tooltip ?? (!applicable ? `Not applicable for ${format.toUpperCase()}` : undefined)}
              className={[
                "flex cursor-pointer items-center gap-1.5 text-[12.5px]",
                disabled ? "cursor-default opacity-40" : "",
              ].join(" ")}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={() => {
                  if (disabled) return;
                  onChange({ ...opts, [key]: !opts[key] });
                }}
                className="h-3.5 w-3.5 rounded accent-accent"
              />
              <span className={disabled ? "text-muted" : ""}>{label}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
