/**
 * One-shot migration: re-detokenize stored Transcript segments and top-level text.
 *
 * Fixes the NIM/Parakeet " word , word " spacing bug on rows that were already
 * in the DB before api/asr/base.py::detokenize was introduced.
 *
 * Usage (from repo root):
 *   cd web && npx tsx scripts/migrate-detokenize.ts --dry-run
 *   cd web && npx tsx scripts/migrate-detokenize.ts --only <transcriptId> --dry-run
 *   cd web && npx tsx scripts/migrate-detokenize.ts --yes
 *
 * Idempotent: rows whose regenerated text matches the stored text are skipped.
 * Transaction-per-row: a crash mid-run leaves every row either fully old or
 * fully new, never partial.
 *
 * Mirrors api/asr/base.py::detokenize — keep in sync if the Python regex changes.
 */
import { PrismaClient } from "@prisma/client";
import * as readline from "node:readline/promises";

const TRAILING_PUNCT_RE = /\s+([,.!?;:\)\]\}»”’])/g;
const LEADING_PUNCT_RE = /([\(\[\{«“‘])\s+/g;

function detokenize(words: Array<{ word: string }>): string {
  if (!words || words.length === 0) return "";
  let text = words.map((w) => w.word).join(" ");
  text = text.replace(TRAILING_PUNCT_RE, "$1");
  text = text.replace(LEADING_PUNCT_RE, "$1");
  return text.trim();
}

function cleanText(text: string): string {
  return text.replace(TRAILING_PUNCT_RE, "$1").replace(LEADING_PUNCT_RE, "$1").trim();
}

type SegmentJson = {
  start: number;
  end: number;
  text: string;
  speaker?: string | null;
  words?: Array<{ start: number; end: number; word: string; confidence?: number; speaker?: string | null }>;
};

type RowChange = {
  id: string;
  title: string;
  beforeText: string;
  afterText: string;
  beforeSegSample: string;
  afterSegSample: string;
  newSegmentsJson: string;
  newTopText: string | null;
};

function rewriteRow(row: {
  id: string;
  title: string;
  segments: string | null;
  text: string | null;
}): RowChange | null {
  const rawSegments = row.segments;
  if (!rawSegments) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawSegments);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const segs = parsed as SegmentJson[];

  const newSegs: SegmentJson[] = segs.map((s) => {
    const words = s.words ?? [];
    if (words.length > 0) {
      return { ...s, text: detokenize(words), words };
    }
    return { ...s, text: cleanText(s.text ?? "") };
  });

  const newTop = row.text == null ? null : cleanText(row.text);

  const newSegJson = JSON.stringify(newSegs);
  const unchanged =
    newSegJson === rawSegments && newTop === row.text;
  if (unchanged) return null;

  return {
    id: row.id,
    title: row.title,
    beforeText: row.text ?? "",
    afterText: newTop ?? "",
    beforeSegSample: segs[0]?.text ?? "",
    afterSegSample: newSegs[0]?.text ?? "",
    newSegmentsJson: newSegJson,
    newTopText: newTop,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const autoYes = args.includes("--yes");
  const onlyIdx = args.indexOf("--only");
  const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;

  const prisma = new PrismaClient();
  try {
    const where = only ? { id: only } : {};
    const rows = await prisma.transcript.findMany({
      where,
      select: { id: true, title: true, segments: true, text: true },
    });

    console.log(`Scanning ${rows.length} transcripts…`);
    const changes: RowChange[] = [];
    for (const row of rows) {
      const change = rewriteRow(row);
      if (change) changes.push(change);
    }

    console.log(`Changes needed: ${changes.length} / ${rows.length}`);
    const sample = changes.slice(0, 5);
    for (const c of sample) {
      console.log("---");
      console.log(`id=${c.id} "${c.title}"`);
      console.log(`  segment[0] before: ${JSON.stringify(c.beforeSegSample.slice(0, 140))}`);
      console.log(`  segment[0] after : ${JSON.stringify(c.afterSegSample.slice(0, 140))}`);
    }

    if (dryRun) {
      console.log("\n[dry-run] No writes performed.");
      return;
    }
    if (changes.length === 0) {
      console.log("Nothing to do.");
      return;
    }

    if (!autoYes) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const ans = (await rl.question(`\nWrite ${changes.length} rows? [y/N] `)).trim().toLowerCase();
      rl.close();
      if (ans !== "y" && ans !== "yes") {
        console.log("Aborted.");
        return;
      }
    }

    let written = 0;
    for (const c of changes) {
      await prisma.$transaction(async (tx) => {
        await tx.transcript.update({
          where: { id: c.id },
          data: { segments: c.newSegmentsJson, text: c.newTopText },
        });
      });
      written += 1;
      if (written % 25 === 0) console.log(`  ${written}/${changes.length}…`);
    }
    console.log(`\nDone. Wrote ${written} rows.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
