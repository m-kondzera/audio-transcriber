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
    <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-border bg-surface/50 backdrop-blur-xl">
      <div className="flex items-center gap-3 px-5 py-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-purple-600 text-white shadow-lg shadow-accent/20">
          <Mic className="h-4 w-4" />
        </div>
        <span className="text-lg font-bold tracking-tight">Scribe</span>
      </div>

      <div className="px-4 pb-4">
        <Link
          href="/new"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent to-indigo-500 px-3 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:scale-[1.02] hover:shadow-lg hover:shadow-accent/25 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" />
          New transcription
        </Link>
      </div>

      <nav className="flex flex-1 flex-col gap-1 px-3 py-2 text-sm">
        <NavItem href="/library" icon={<Library className="h-4 w-4" />}>
          Library
        </NavItem>

        <div className="mt-6 mb-2 flex items-center justify-between px-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Folders</span>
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

      <div className="border-t border-border/50 p-3">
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
      className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-foreground/70 transition-all hover:bg-white/5 hover:text-foreground hover:shadow-sm"
    >
      <div className="transition-transform duration-200 group-hover:scale-110 group-hover:text-accent">
        {icon}
      </div>
      <span className="flex-1 truncate font-medium transition-transform duration-200 group-hover:translate-x-1">{children}</span>
    </Link>
  );
}
