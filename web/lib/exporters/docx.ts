import {
  Document, Paragraph, TextRun, HeadingLevel, Packer,
} from "docx";
import type { Transcript } from "@prisma/client";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary } from "@/lib/big-summary";
import type { ExportOptions } from "@/lib/exporters";
import { formatDuration } from "@/lib/format";

export async function exportToDocx(args: {
  transcript: Transcript;
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  summary: BigSummary | null;
  opts: ExportOptions;
}): Promise<Buffer> {
  const { transcript, segments, chapters, summary, opts, highlights } = args;
  const children: Paragraph[] = [];

  children.push(new Paragraph({
    text: transcript.title,
    heading: HeadingLevel.HEADING_1,
  }));

  if (opts.summary && summary) {
    children.push(new Paragraph({ text: "TL;DR", heading: HeadingLevel.HEADING_2 }));
    children.push(new Paragraph({ text: summary.tldr }));
  }

  if (opts.chapters && chapters.length > 0) {
    children.push(new Paragraph({ text: "Transcript", heading: HeadingLevel.HEADING_2 }));
  }

  const chapterBySegment = mapChaptersToSegments(chapters, segments);

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const chTitle = chapterBySegment.get(i);
    if (opts.chapters && chTitle) {
      children.push(new Paragraph({
        text: chTitle, heading: HeadingLevel.HEADING_3,
      }));
    }
    const runs: TextRun[] = [];
    if (opts.timestamps) {
      runs.push(new TextRun({
        text: `[${formatDuration(seg.start)}] `, bold: true,
      }));
    }
    if (opts.speakers && seg.speaker) {
      runs.push(new TextRun({ text: `${seg.speaker}: `, bold: true }));
    }
    runs.push(new TextRun({ text: seg.text }));
    children.push(new Paragraph({ children: runs }));
  }

  if (opts.highlights && highlights.length > 0) {
    children.push(new Paragraph({ text: "Highlights", heading: HeadingLevel.HEADING_2 }));
    for (const h of highlights) {
      children.push(new Paragraph({
        children: [
          new TextRun({ text: `"${h.text}" `, italics: true }),
          new TextRun({ text: `(${formatDuration(h.start)})` }),
        ],
      }));
    }
  }

  const doc = new Document({ sections: [{ properties: {}, children }] });
  return await Packer.toBuffer(doc);
}

function mapChaptersToSegments(chapters: Chapter[], segments: Segment[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const ch of chapters) {
    let best = -1;
    let delta = Infinity;
    for (let i = 0; i < segments.length; i++) {
      const d = Math.abs(segments[i].start - ch.start);
      if (d < delta) { delta = d; best = i; }
    }
    if (best >= 0 && delta <= 0.5) out.set(best, ch.title);
  }
  return out;
}
