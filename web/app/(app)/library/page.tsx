import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LibraryView } from "@/components/library/library-view";

type SearchParams = Promise<{ q?: string; folderId?: string }>;

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { q, folderId } = await searchParams;
  const user = await getCurrentUser();

  const [transcripts, folder] = await Promise.all([
    prisma.transcript.findMany({
      where: {
        userId: user.id,
        ...(folderId ? { folderId } : {}),
        ...(q
          ? { OR: [{ title: { contains: q } }, { text: { contains: q } }] }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true, title: true, text: true, status: true, progress: true, stage: true,
        language: true, durationSec: true, folderId: true, createdAt: true,
      },
    }),
    folderId
      ? prisma.folder.findFirst({ where: { id: folderId, userId: user.id } })
      : Promise.resolve(null),
  ]);

  return (
    <LibraryView
      transcripts={transcripts}
      q={q}
      folderId={folderId}
      folderName={folder?.name ?? null}
    />
  );
}
