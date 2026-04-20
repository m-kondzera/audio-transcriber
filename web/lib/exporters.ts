import { formatTimestamp } from "./format";
import type { Segment } from "./segments";
import type { Chapter, Highlight } from "./insights";
import type { BigSummary } from "./big-summary";

export type ExportFormat = "txt" | "srt" | "vtt" | "md" | "json" | "docx" | "pdf";

export type ExportOptions = {
  timestamps: boolean;
  speakers: boolean;
  chapters: boolean;
  summary: boolean;
  highlights: boolean;
};

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  timestamps: true,
  speakers: true,
  chapters: true,
  summary: false,
  highlights: false,
};

export function parseExportOptions(opts: string | null): ExportOptions {
  if (!opts) return DEFAULT_EXPORT_OPTIONS;
  try {
    const decoded = JSON.parse(Buffer.from(opts, "base64").toString("utf-8"));
    return {
      timestamps: Boolean(decoded.timestamps ?? true),
      speakers:   Boolean(decoded.speakers   ?? true),
      chapters:   Boolean(decoded.chapters   ?? true),
      summary:    Boolean(decoded.summary    ?? false),
      highlights: Boolean(decoded.highlights ?? false),
    };
  } catch {
    return DEFAULT_EXPORT_OPTIONS;
  }
}

const CONTENT_TYPES: Record<ExportFormat, string> = {
  txt:  "text/plain; charset=utf-8",
  srt:  "application/x-subrip; charset=utf-8",
  vtt:  "text/vtt; charset=utf-8",
  md:   "text/markdown; charset=utf-8",
  json: "application/json; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf:  "application/pdf",
};

const FILE_EXTS: Record<ExportFormat, string> = {
  txt:  "txt",
  srt:  "srt",
  vtt:  "vtt",
  md:   "md",
  json: "json",
  docx: "docx",
  pdf:  "pdf",
};

export function contentTypeFor(fmt: ExportFormat): string {
  return CONTENT_TYPES[fmt];
}

export function fileExtFor(fmt: ExportFormat): string {
  return FILE_EXTS[fmt];
}

export type ExportSegmentsOpts = {
  title?: string;
  language?: string | null;
  opts?: ExportOptions;
  chapters?: Chapter[];
  highlights?: Highlight[];
  summary?: BigSummary | null;
};

export function exportSegments(
  segments: Segment[],
  fmt: ExportFormat,
  extra?: ExportSegmentsOpts,
): string {
  const o: ExportOptions = extra?.opts ?? DEFAULT_EXPORT_OPTIONS;
  const chapters = extra?.chapters ?? [];
  const highlights = extra?.highlights ?? [];
  const summary = extra?.summary ?? null;

  switch (fmt) {
    case "txt":
      return toTxt(segments, o, chapters, highlights, summary);
    case "srt":
      return toSrt(segments, o);
    case "vtt":
      return toVtt(segments, o);
    case "md":
      return toMd(segments, o, chapters, highlights, summary, extra?.title);
    case "json":
      return toJson(segments, extra?.title, extra?.language, o, chapters, highlights, summary);
    case "docx":
    case "pdf":
      // Binary formats handled by dedicated exporters; this branch is unreachable in the route.
      throw new Error(`exportSegments does not handle binary format: ${fmt}`);
  }
}

// ── MM:SS helper ─────────────────────────────────────────────────────────────
function mmss(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// ── TXT ──────────────────────────────────────────────────────────────────────
function toTxt(
  segments: Segment[],
  opts: ExportOptions,
  chapters: Chapter[],
  highlights: Highlight[],
  summary: BigSummary | null,
): string {
  const parts: string[] = [];

  // Prepend TL;DR
  if (opts.summary && summary) {
    parts.push(`TL;DR\n${summary.tldr}\n`);
  }

  // Build chapter start-time index (nearest segment index per chapter)
  const chapterAtSegment = buildChapterIndex(segments, chapters);

  const lines = segments.map((s, i) => {
    const prefix: string[] = [];
    if (opts.chapters && chapterAtSegment[i]) {
      parts.push(`\n== CHAPTER: ${chapterAtSegment[i]} ==\n`);
    }
    if (opts.timestamps) prefix.push(`[${mmss(s.start)}]`);
    if (opts.speakers && s.speaker) prefix.push(`${s.speaker}:`);
    return prefix.length > 0 ? `${prefix.join(" ")} ${s.text}` : s.text;
  });

  parts.push(lines.join("\n\n"));

  // Append HIGHLIGHTS
  if (opts.highlights && highlights.length > 0) {
    const section = ["", "HIGHLIGHTS"];
    for (const h of highlights) {
      section.push(`- [${mmss(h.start)}] ${h.text}`);
    }
    parts.push(section.join("\n"));
  }

  return parts.join("\n");
}

// ── SRT ──────────────────────────────────────────────────────────────────────
function toSrt(segments: Segment[], opts: ExportOptions): string {
  return segments
    .map((s, i) => {
      const start = formatTimestamp(s.start).replace(".", ",");
      const end = formatTimestamp(s.end).replace(".", ",");
      const body = opts.speakers && s.speaker ? `${s.speaker}: ${s.text}` : s.text;
      return `${i + 1}\n${start} --> ${end}\n${body}\n`;
    })
    .join("\n");
}

// ── VTT ──────────────────────────────────────────────────────────────────────
function toVtt(segments: Segment[], opts: ExportOptions): string {
  const body = segments
    .map((s) => {
      const start = formatTimestamp(s.start);
      const end = formatTimestamp(s.end);
      const text =
        opts.speakers && s.speaker ? `<v ${s.speaker}>${s.text}` : s.text;
      return `${start} --> ${end}\n${text}\n`;
    })
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

// ── JSON ─────────────────────────────────────────────────────────────────────
function toJson(
  segments: Segment[],
  title: string | undefined,
  language: string | null | undefined,
  opts: ExportOptions,
  chapters: Chapter[],
  highlights: Highlight[],
  summary: BigSummary | null,
): string {
  const mappedSegments = segments.map((s) => {
    const seg: Record<string, unknown> = {
      start: s.start,
      end: s.end,
      text: s.text,
    };
    if (opts.speakers) seg.speaker = s.speaker ?? null;
    return seg;
  });

  const out: Record<string, unknown> = {
    title,
    language,
    segments: mappedSegments,
  };

  if (opts.chapters) out.chapters = chapters;
  if (opts.summary && summary) out.summary = summary;
  if (opts.highlights) out.highlights = highlights;

  return JSON.stringify(out, null, 2);
}

// ── Markdown ──────────────────────────────────────────────────────────────────
function toMd(
  segments: Segment[],
  opts: ExportOptions,
  chapters: Chapter[],
  highlights: Highlight[],
  summary: BigSummary | null,
  title?: string,
): string {
  const parts: string[] = [];

  if (title) parts.push(`# ${title}\n`);

  if (opts.summary && summary) {
    parts.push(`## Summary\n\n${summary.tldr}\n`);
  }

  const chapterAtSegment = buildChapterIndex(segments, chapters);

  const lines: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (opts.chapters && chapterAtSegment[i]) {
      lines.push(`\n## ${chapterAtSegment[i]}\n`);
    }
    const prefix: string[] = [];
    if (opts.timestamps) prefix.push(`\`${mmss(s.start)}\``);
    if (opts.speakers && s.speaker) prefix.push(`**${s.speaker}:**`);
    lines.push(prefix.length > 0 ? `${prefix.join(" ")} ${s.text}` : s.text);
  }
  parts.push(lines.join("\n\n"));

  if (opts.highlights && highlights.length > 0) {
    const section = ["\n## Highlights\n"];
    for (const h of highlights) {
      section.push(`- \`${mmss(h.start)}\` ${h.text}`);
    }
    parts.push(section.join("\n"));
  }

  return parts.join("\n");
}

// ── Helpers ───────────────────────────────────────────────────────────────────
/**
 * Returns a map of segment index → chapter title for the first segment at or
 * after each chapter's start time.
 */
function buildChapterIndex(
  segments: Segment[],
  chapters: Chapter[],
): Record<number, string> {
  const index: Record<number, string> = {};
  for (const ch of chapters) {
    let best = -1;
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].start >= ch.start) {
        best = i;
        break;
      }
    }
    if (best >= 0 && !index[best]) index[best] = ch.title;
  }
  return index;
}
