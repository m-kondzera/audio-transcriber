import { formatTimestamp } from "./format";
import type { Segment } from "./segments";

export type ExportFormat = "txt" | "srt" | "vtt" | "json";

const CONTENT_TYPES: Record<ExportFormat, string> = {
  txt: "text/plain; charset=utf-8",
  srt: "application/x-subrip; charset=utf-8",
  vtt: "text/vtt; charset=utf-8",
  json: "application/json; charset=utf-8",
};

export function contentTypeFor(fmt: ExportFormat): string {
  return CONTENT_TYPES[fmt];
}

export function fileExtFor(fmt: ExportFormat): string {
  return fmt;
}

export function exportSegments(
  segments: Segment[],
  fmt: ExportFormat,
  opts?: { title?: string; language?: string | null },
): string {
  switch (fmt) {
    case "txt":
      return toTxt(segments);
    case "srt":
      return toSrt(segments);
    case "vtt":
      return toVtt(segments);
    case "json":
      return JSON.stringify(
        { title: opts?.title, language: opts?.language, segments },
        null,
        2,
      );
  }
}

function toTxt(segments: Segment[]): string {
  return segments
    .map((s) => (s.speaker ? `${s.speaker}: ${s.text}` : s.text))
    .join("\n\n");
}

function toSrt(segments: Segment[]): string {
  return segments
    .map((s, i) => {
      const start = formatTimestamp(s.start).replace(".", ",");
      const end = formatTimestamp(s.end).replace(".", ",");
      const body = s.speaker ? `${s.speaker}: ${s.text}` : s.text;
      return `${i + 1}\n${start} --> ${end}\n${body}\n`;
    })
    .join("\n");
}

function toVtt(segments: Segment[]): string {
  const body = segments
    .map((s) => {
      const start = formatTimestamp(s.start);
      const end = formatTimestamp(s.end);
      const text = s.speaker ? `<v ${s.speaker}>${s.text}` : s.text;
      return `${start} --> ${end}\n${text}\n`;
    })
    .join("\n");
  return `WEBVTT\n\n${body}`;
}
