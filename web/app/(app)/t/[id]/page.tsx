import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseSegments } from "@/lib/segments";
import { parseChapters, parseHighlights } from "@/lib/insights";
import { parseBigSummary, parseActionsState } from "@/lib/big-summary";
import { DetailShell } from "@/components/detail/detail-shell";

type Params = { params: Promise<{ id: string }> };

export default async function TranscriptPage({ params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser();
  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
    include: {
      translations: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!t) notFound();

  const initial = {
    status: t.status,
    progress: t.progress,
    stage: t.stage,
    error: t.error,
    segments: parseSegments(t.segments),
    bigSummary: parseBigSummary(t.summaryJson),
    actionsState: parseActionsState(t.actionsState),
    chapters: parseChapters(t.chapters),
    highlights: parseHighlights(t.highlights),
    bigSummaryState: "idle" as const,
    chaptersState: "idle" as const,
    highlightsState: "idle" as const,
    asrModel: t.asrModel,
    asrFallback: t.asrFallback,
    fallbackReason: null,
  };

  return (
    <DetailShell
      transcript={{
        id: t.id,
        title: t.title,
        language: t.language,
        durationSec: t.durationSec,
        translate: t.translate,
        diarize: t.diarize,
        asrModel: t.asrModel,
        folderId: t.folderId,
        sourceType: t.sourceType,
        sourceUrl: t.sourceUrl,
        audioPath: t.audioPath,
      }}
      initial={initial}
      translations={t.translations}
      requestedAsrModel={t.requestedAsrModel}
    />
  );
}
