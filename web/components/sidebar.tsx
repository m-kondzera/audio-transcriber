import Link from "next/link";
import { Library, Plus, Settings, Mic } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { NewFolderButton } from "./new-folder-button";
import { UserMenu } from "./auth/user-menu";
import { ThemeToggle } from "./theme-toggle";

export async function Sidebar() {
  const user = await getCurrentUser();
  const folders = await prisma.folder.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { transcripts: true } } },
  });

  return (
    <aside className="hidden md:flex sticky top-0 h-screen w-60 shrink-0 flex-col overflow-y-auto border-r border-border bg-surface/50 backdrop-blur-xl">
      <div className="flex items-center gap-3 px-5 py-6">
        <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-zinc-800 to-black text-accent ring-1 ring-inset ring-white/10 shadow-[0_0_20px_-4px_rgba(0,226,142,0.35)]">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 rounded-t-xl bg-gradient-to-b from-white/5 to-transparent" />
          <Mic className="relative h-4 w-4" />
        </div>
        <span className="text-lg font-bold tracking-tight">Scribe</span>
      </div>

      <div className="px-4 pb-4">
        <Link
          href="/new"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-accent to-[#00c97e] px-3 py-2.5 text-sm font-semibold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_6px_16px_-6px_rgba(0,226,142,0.5)] transition-all hover:scale-[1.02] hover:shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_10px_24px_-8px_rgba(0,226,142,0.6)] active:scale-[0.98]"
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

      <div className="flex flex-col gap-2 border-t border-border/50 p-3">
        <NavItem href="/settings" icon={<Settings className="h-4 w-4" />}>
          Settings
        </NavItem>
        <ThemeToggle />
        <UserMenu name={user.name} email={user.email} image={user.image} />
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
      className="group flex items-center gap-3 rounded-lg px-3 py-2.5 text-foreground/70 transition-all hover:bg-[var(--overlay-1)] hover:text-foreground hover:shadow-sm"
    >
      <div className="transition-transform duration-200 group-hover:scale-110 group-hover:text-accent">
        {icon}
      </div>
      <span className="flex-1 truncate font-medium transition-transform duration-200 group-hover:translate-x-1">{children}</span>
    </Link>
  );
}

