import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseSegments } from "@/lib/segments";
import { parseChapters, parseHighlights } from "@/lib/insights";
import { TranscriptRunner } from "@/components/transcript-runner";
import { MoveToFolder } from "@/components/move-to-folder";
import { RenameTitle } from "@/components/rename-title";
import { formatDuration } from "@/lib/format";

type Params = { params: Promise<{ id: string }> };

export default async function TranscriptPage({ params }: Params) {
  const { id } = await params;
  const user = await getCurrentUser();
  const t = await prisma.transcript.findFirst({
    where: { id, userId: user.id },
  });
  if (!t) notFound();

  const initialSegments = parseSegments(t.segments);
  const initialChapters = parseChapters(t.chapters);
  const initialHighlights = parseHighlights(t.highlights);

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b border-[var(--overlay-1)] bg-background/60 px-6 backdrop-blur-xl shadow-sm">
        <Link
          href="/library"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] text-muted transition-all hover:bg-[var(--overlay-2)] hover:text-foreground hover:shadow-sm"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="font-semibold tracking-tight text-foreground/90">
            <RenameTitle id={t.id} initialTitle={t.title} />
          </div>
          <div className="flex items-center gap-2 text-[11px] font-medium tracking-wide text-muted/80 uppercase mt-0.5">
            <span>{t.language ?? "…"}</span>
            <span>·</span>
            <span className="font-mono bg-[var(--overlay-1)] px-1.5 py-0.5 rounded-md">{formatDuration(t.durationSec)}</span>
            {t.translate ? (
              <>
                <span>·</span>
                <span className="bg-[var(--overlay-1)] px-1.5 py-0.5 rounded-md text-accent">Translated</span>
              </>
            ) : null}
            {t.diarize ? (
              <>
                <span>·</span>
                <span className="bg-[var(--overlay-1)] px-1.5 py-0.5 rounded-md text-teal-400">Diarized</span>
              </>
            ) : null}
          </div>
        </div>
        <MoveToFolder id={t.id} currentFolderId={t.folderId} />
      </header>

      <TranscriptRunner
        id={t.id}
        initialStatus={t.status}
        initialProgress={t.progress}
        initialStage={t.stage}
        initialSegments={initialSegments}
        initialError={t.error}
        initialSummary={t.summary}
        initialChapters={initialChapters}
        initialHighlights={initialHighlights}
        initialAsrModel={t.asrModel}
        initialRequestedAsrModel={t.requestedAsrModel}
        initialAsrFallback={t.asrFallback}
      />
    </div>
  );
}
