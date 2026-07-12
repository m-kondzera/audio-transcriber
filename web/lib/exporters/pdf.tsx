import React from "react";
import path from "node:path";
import {
  Document, Page, Text, View, StyleSheet, Font, renderToBuffer,
} from "@react-pdf/renderer";
import type { Transcript } from "@prisma/client";
import type { Segment } from "@/lib/segments";
import type { Chapter, Highlight } from "@/lib/insights";
import type { BigSummary } from "@/lib/big-summary";
import type { ExportOptions } from "@/lib/exporters";
import { formatDuration } from "@/lib/format";

// The built-in Helvetica is Latin-1 only, so Cyrillic/Greek transcripts
// render as tofu (C-10). Noto Sans (vendored, OFL) covers Latin + Cyrillic +
// Greek; react-pdf subsets it per document. CJK/Arabic would need additional
// Noto families and remain unsupported. The files live in public/ because
// every deploy target (dev, standalone Docker, Vercel) ships that directory
// verbatim, so the runtime fs read below always resolves.
const PDF_FONT_DIR = path.join(process.cwd(), "public", "pdf-fonts");
Font.register({
  family: "NotoSans",
  fonts: [
    { src: path.join(PDF_FONT_DIR, "NotoSans-Regular.ttf") },
    { src: path.join(PDF_FONT_DIR, "NotoSans-Bold.ttf"), fontWeight: 700 },
    { src: path.join(PDF_FONT_DIR, "NotoSans-Italic.ttf"), fontStyle: "italic" },
  ],
});

const styles = StyleSheet.create({
  page: { padding: 48, fontSize: 10.5, fontFamily: "NotoSans" },
  h1: { fontSize: 18, fontWeight: 700, marginBottom: 12 },
  h2: { fontSize: 13, fontWeight: 700, marginTop: 14, marginBottom: 6 },
  h3: { fontSize: 11, fontWeight: 700, marginTop: 10, marginBottom: 4 },
  body: { lineHeight: 1.5, marginBottom: 6 },
  speaker: { fontWeight: 700 },
  time: { fontFamily: "Courier", color: "#555" },
  quote: { fontStyle: "italic", marginBottom: 4 },
});

export async function exportToPdf(args: {
  transcript: Transcript;
  segments: Segment[];
  chapters: Chapter[];
  highlights: Highlight[];
  summary: BigSummary | null;
  opts: ExportOptions;
}): Promise<Buffer> {
  const { transcript, segments, chapters, summary, highlights, opts } = args;
  const chapterByIdx = mapChaptersToSegments(chapters, segments);

  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{transcript.title}</Text>
        {opts.summary && summary ? (
          <>
            <Text style={styles.h2}>TL;DR</Text>
            <Text style={styles.body}>{summary.tldr}</Text>
          </>
        ) : null}
        {opts.chapters && chapters.length > 0 ? (
          <Text style={styles.h2}>Transcript</Text>
        ) : null}
        {segments.map((seg, i) => (
          <View key={i} wrap>
            {opts.chapters && chapterByIdx.get(i) ? (
              <Text style={styles.h3}>{chapterByIdx.get(i)}</Text>
            ) : null}
            <Text style={styles.body}>
              {opts.timestamps ? (
                <Text style={styles.time}>[{formatDuration(seg.start)}] </Text>
              ) : null}
              {opts.speakers && seg.speaker ? (
                <Text style={styles.speaker}>{seg.speaker}: </Text>
              ) : null}
              {seg.text}
            </Text>
          </View>
        ))}
        {opts.highlights && highlights.length > 0 ? (
          <>
            <Text style={styles.h2}>Highlights</Text>
            {highlights.map((h, i) => (
              <Text key={i} style={styles.quote}>
                &quot;{h.text}&quot; ({formatDuration(h.start)})
              </Text>
            ))}
          </>
        ) : null}
      </Page>
    </Document>
  );
  return await renderToBuffer(doc);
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
