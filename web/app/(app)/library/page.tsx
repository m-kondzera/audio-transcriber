import Link from "next/link";
import { Plus, Search, Sparkles, AudioLines } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDuration, formatRelative } from "@/lib/format";
import { DeleteTranscriptButton } from "@/components/delete-transcript";

type SearchParams = Promise<{ q?: string; folderId?: string }>;

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { q, folderId } = await searchParams;
  const user = await getCurrentUser();

  const transcripts = await prisma.transcript.findMany({
    where: {
      userId: user.id,
      ...(folderId ? { folderId } : {}),
      ...(q
        ? {
          OR: [
            { title: { contains: q } },
            { text: { contains: q } },
          ],
        }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b border-[var(--overlay-1)] bg-background/60 px-6 backdrop-blur-xl shadow-sm">
        <h1 className="text-xl font-bold tracking-tight text-foreground">Library</h1>
        <form action="/library" className="relative ml-4 hidden max-w-md flex-1 sm:block group">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted transition-colors group-focus-within:text-accent" />
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search transcripts..."
            className="w-full rounded-full border border-[var(--overlay-2)] bg-[var(--overlay-3)] py-2 pl-10 pr-4 text-sm shadow-inner outline-none transition-all placeholder:text-muted focus:border-accent/50 focus:bg-surface focus:ring-2 focus:ring-accent/20"
          />
          {folderId ? <input type="hidden" name="folderId" value={folderId} /> : null}
        </form>
        <div className="ml-auto">
          <Link
            href="/new"
            className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full bg-gradient-to-b from-accent to-[#00c97e] px-5 py-2.5 text-sm font-bold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_8px_20px_-6px_rgba(0,226,142,0.5)] transition-all duration-300 hover:scale-[1.03] hover:shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_12px_28px_-8px_rgba(0,226,142,0.65)] active:scale-[0.97]"
          >
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
            <Plus className="relative z-10 h-4 w-4 transition-transform duration-300 group-hover:rotate-90" />
            <span className="relative z-10">New</span>
          </Link>
        </div>
      </header>

      <section className="flex-1 p-6 lg:p-8">
        {transcripts.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {transcripts.map((t) => (
              <li
                key={t.id}
                className="group relative rounded-2xl border border-[var(--overlay-1)] bg-surface/40 p-5 shadow-sm backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:border-accent/30 hover:bg-surface hover:shadow-xl hover:shadow-accent/10"
              >
                <Link href={`/t/${t.id}`} className="block">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="line-clamp-2 text-base font-semibold leading-tight text-foreground/90 transition-colors group-hover:text-foreground">
                      {t.title}
                    </h3>
                    <StatusBadge status={t.status} progress={t.progress} />
                  </div>
                  <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted transition-colors group-hover:text-muted/80">
                    {t.text || (t.status === "processing" ? "Transcribing your audio..." : "—")}
                  </p>
                  <div className="mt-5 flex items-center gap-3 text-xs font-medium text-muted/70">
                    <span className="flex items-center gap-1 rounded-md bg-[var(--overlay-1)] px-2 py-1">
                      {t.language?.toUpperCase() ?? "—"}
                    </span>
                    <span className="flex items-center gap-1 rounded-md bg-[var(--overlay-1)] px-2 py-1 font-mono">
                      {formatDuration(t.durationSec)}
                    </span>
                    <span className="ml-auto transition-all duration-300 group-hover:opacity-0 group-hover:translate-x-2">
                      {formatRelative(t.createdAt)}
                    </span>
                  </div>
                </Link>
                <div className="absolute right-4 bottom-4 opacity-0 transition-all duration-300 group-hover:opacity-100 translate-x-2 group-hover:translate-x-0 z-20">
                  <DeleteTranscriptButton id={t.id} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StatusBadge({ status, progress }: { status: string; progress: number }) {
  if (status === "done") {
    return (
      <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-400 border border-emerald-500/20">
        <Sparkles className="h-3 w-3" />
        Done
      </span>
    );
  }
  if (status === "processing") {
    return (
      <span className="relative flex overflow-hidden items-center gap-1.5 rounded-full bg-accent/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-accent border border-accent/20">
        <div className="absolute inset-0 bg-accent/10 w-full animate-pulse" />
        <span className="relative z-10 flex items-center gap-1">
          <div className="h-1.5 w-1.5 rounded-full bg-accent animate-ping" />
          {progress}%
        </span>
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="flex items-center gap-1.5 rounded-full bg-danger/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-danger border border-danger/20">
        Failed
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-[var(--overlay-1)] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-muted border border-[var(--overlay-2)]">
      Pending
    </span>
  );
}

function EmptyState() {
  return (
    <div className="glass-panel mx-auto mt-20 flex max-w-lg flex-col items-center rounded-3xl p-12 text-center shadow-2xl relative overflow-hidden">
      <div className="absolute -top-24 -right-24 w-48 h-48 bg-accent/20 rounded-full blur-3xl"></div>
      <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-emerald-500/20 rounded-full blur-3xl"></div>

      <div className="relative flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-surface to-white/5 shadow-xl border border-[var(--overlay-2)] mb-6">
        <AudioLines className="h-10 w-10 text-accent animate-pulse" />
      </div>

      <h2 className="relative text-2xl font-bold tracking-tight text-foreground">No transcripts yet</h2>
      <p className="relative mt-3 text-base text-muted/80 max-w-[280px]">
        Upload your first audio file or paste a YouTube URL to get started.
      </p>

      <Link
        href="/new"
        className="relative mt-8 inline-flex items-center gap-2 rounded-full bg-gradient-to-b from-accent to-[#00c97e] px-6 py-3 text-sm font-bold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_10px_24px_-6px_rgba(0,226,142,0.5)] transition-all hover:scale-105 hover:shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_14px_32px_-8px_rgba(0,226,142,0.65)] active:scale-95"
      >
        <Plus className="h-5 w-5" />
        New transcription
      </Link>
    </div>
  );
}

