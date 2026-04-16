import Link from "next/link";
import { Library, Plus, Settings, Mic } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { NewFolderButton } from "./new-folder-button";

export async function Sidebar() {
  const user = await getCurrentUser();
  const folders = await prisma.folder.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { transcripts: true } } },
  });

  return (
    <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-border bg-surface">
      <div className="flex items-center gap-2 px-5 py-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <Mic className="h-4 w-4" />
        </div>
        <span className="text-base font-semibold tracking-tight">Scribe</span>
      </div>

      <div className="px-3 pb-2">
        <Link
          href="/new"
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-foreground transition hover:opacity-90"
        >
          <Plus className="h-4 w-4" />
          New transcription
        </Link>
      </div>

      <nav className="flex flex-1 flex-col gap-1 px-3 py-2 text-sm">
        <NavItem href="/library" icon={<Library className="h-4 w-4" />}>
          Library
        </NavItem>

        <div className="mt-4 flex items-center justify-between px-3">
          <span className="text-xs uppercase tracking-wide text-muted">Folders</span>
          <NewFolderButton />
        </div>
        {folders.length === 0 ? (
          <div className="px-3 py-2 text-xs text-muted">No folders yet</div>
        ) : (
          folders.map((f) => (
            <NavItem key={f.id} href={`/library?folderId=${f.id}`}>
              <span className="truncate">{f.name}</span>
              <span className="ml-auto text-xs text-muted">
                {f._count.transcripts}
              </span>
            </NavItem>
          ))
        )}
      </nav>

      <div className="border-t border-border p-3">
        <NavItem href="/settings" icon={<Settings className="h-4 w-4" />}>
          Settings
        </NavItem>
      </div>
    </aside>
  );
}

function NavItem({
  href,
  icon,
  children,
}: {
  href: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-foreground/80 transition hover:bg-background hover:text-foreground"
    >
      {icon}
      <span className="flex-1 truncate">{children}</span>
    </Link>
  );
}
