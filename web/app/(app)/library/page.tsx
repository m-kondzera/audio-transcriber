import Link from "next/link";
import { Plus, Search, Upload } from "lucide-react";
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
      <header className="sticky top-0 z-10 flex h-16 items-center gap-4 border-b border-border bg-background/80 px-6 backdrop-blur">
        <h1 className="text-lg font-semibold tracking-tight">Library</h1>
        <form action="/library" className="relative ml-2 hidden max-w-md flex-1 sm:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search transcripts..."
            className="w-full rounded-lg border border-border bg-surface py-2 pl-9 pr-3 text-sm outline-none transition focus:border-accent"
          />
          {folderId ? <input type="hidden" name="folderId" value={folderId} /> : null}
        </form>
        <div className="ml-auto">
          <Link
            href="/new"
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            New
          </Link>
        </div>
      </header>

      <section className="flex-1 p-6">
        {transcripts.length === 0 ? (
          <EmptyState />
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {transcripts.map((t) => (
              <li
                key={t.id}
                className="group relative rounded-xl border border-border bg-surface p-4 transition hover:border-foreground/20"
              >
                <Link href={`/t/${t.id}`} className="block">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="line-clamp-2 text-[15px] font-medium leading-snug">
                      {t.title}
                    </h3>
                    <StatusBadge status={t.status} progress={t.progress} />
                  </div>
                  <p className="mt-3 line-clamp-3 text-sm text-muted">
                    {t.text || (t.status === "processing" ? "Transcribing…" : "—")}
                  </p>
                  <div className="mt-4 flex items-center gap-3 text-xs text-muted">
                    <span>{t.language?.toUpperCase() ?? "…"}</span>
                    <span>·</span>
                    <span className="font-mono">{formatDuration(t.durationSec)}</span>
                    <span>·</span>
                    <span>{formatRelative(t.createdAt)}</span>
                  </div>
                </Link>
                <div className="absolute right-3 top-3 opacity-0 transition group-hover:opacity-100">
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
      <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
        done
      </span>
    );
  }
  if (status === "processing") {
    return (
      <span className="rounded-md bg-foreground/10 px-2 py-0.5 text-[11px] font-medium">
        {progress}%
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="rounded-md bg-danger/15 px-2 py-0.5 text-[11px] font-medium text-danger">
        failed
      </span>
    );
  }
  return (
    <span className="rounded-md bg-foreground/10 px-2 py-0.5 text-[11px] font-medium text-muted">
      pending
    </span>
  );
}

function EmptyState() {
  return (
    <div className="mx-auto mt-16 flex max-w-md flex-col items-center rounded-xl border border-dashed border-border p-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-surface">
        <Upload className="h-5 w-5 text-muted" />
      </div>
      <h2 className="mt-4 text-base font-semibold">No transcripts yet</h2>
      <p className="mt-1 text-sm text-muted">
        Upload your first audio file or paste a YouTube URL.
      </p>
      <Link
        href="/new"
        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition hover:opacity-90"
      >
        <Plus className="h-4 w-4" />
        New transcription
      </Link>
    </div>
  );
}
