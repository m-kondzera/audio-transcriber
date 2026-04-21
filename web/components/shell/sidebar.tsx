// web/components/shell/sidebar.tsx
"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Folder, Library, LogOut, Plus, Settings } from "lucide-react";
import { signOut } from "next-auth/react";
import { ScribeMark } from "./scribe-mark";
import { ThemeTabs } from "./theme-tabs";

type FolderLite = { id: string; name: string; count: number };
type UserLite = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
};

export function Sidebar({
  folders,
  user,
  transcriptCount,
}: {
  folders: FolderLite[];
  user: UserLite;
  transcriptCount: number;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeFolderId = searchParams.get("folderId");
  const isLibrary = pathname === "/library";
  const isSettings = pathname === "/settings";

  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();

  return (
    <aside
      style={{
        width: 232,
        background: "var(--surface)",
        borderRight: "1px solid var(--border)",
      }}
      className="flex h-full flex-col shrink-0"
    >
      {/* Brand */}
      <Link
        href="/library"
        className="flex items-center gap-2.5 px-5 py-5 transition-opacity hover:opacity-80"
      >
        <ScribeMark size={26} />
        <span className="font-serif text-[22px] tracking-tight" style={{ color: "var(--fg)" }}>
          Scribe
        </span>
      </Link>

      {/* Library nav */}
      <nav className="px-3 mt-1">
        <Link
          href="/library"
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors hover:bg-[var(--surface-2)]"
          style={{
            color: isLibrary && !activeFolderId ? "var(--fg)" : "var(--muted)",
            background: isLibrary && !activeFolderId ? "var(--surface-2)" : undefined,
          }}
        >
          <Library size={15} />
          Library
          <span
            className="ml-auto font-mono text-[10px] px-1.5 py-0.5 rounded"
            style={{
              background: "var(--surface-2)",
              color: "var(--muted)",
              border: "1px solid var(--border)",
            }}
          >
            {transcriptCount}
          </span>
        </Link>
      </nav>

      {/* Folders */}
      <div className="mt-5 px-5 flex items-center justify-between">
        <span
          className="text-[10px] font-semibold uppercase tracking-[0.14em]"
          style={{ color: "var(--muted)" }}
        >
          Folders
        </span>
        <Link
          href="/library?newFolder=1"
          className="h-5 w-5 flex items-center justify-center rounded hover:bg-[var(--surface-2)] transition-colors"
          style={{ color: "var(--muted)" }}
          title="New folder"
        >
          <Plus size={13} />
        </Link>
      </div>
      <div className="px-3 mt-1.5 space-y-0.5 max-h-[40vh] overflow-y-auto">
        {folders.map((f) => (
          <Link
            key={f.id}
            href={`/library?folderId=${f.id}`}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] transition-colors hover:bg-[var(--surface-2)]"
            style={{
              color: activeFolderId === f.id ? "var(--fg)" : "var(--muted)",
              background: activeFolderId === f.id ? "var(--surface-2)" : "transparent",
            }}
          >
            <Folder size={14} />
            <span className="truncate">{f.name}</span>
            <span
              className="ml-auto text-[11px] font-mono"
              style={{ color: "var(--muted)", opacity: 0.7 }}
            >
              {f.count || ""}
            </span>
          </Link>
        ))}
      </div>

      <div className="flex-1" />

      {/* Settings + theme */}
      <div className="px-3 pb-3">
        <Link
          href="/settings"
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors hover:bg-[var(--surface-2)]"
          style={{
            color: isSettings ? "var(--fg)" : "var(--muted)",
            background: isSettings ? "var(--surface-2)" : "transparent",
          }}
        >
          <Settings size={14} />
          Settings
        </Link>
        <div className="mt-2">
          <ThemeTabs />
        </div>
      </div>

      {/* User card */}
      <div
        className="px-4 py-3 flex items-center gap-2.5"
        style={{ borderTop: "1px solid var(--border)" }}
      >
        <div
          className="h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 overflow-hidden"
          style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
        >
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.image} alt="" className="h-full w-full object-cover" />
          ) : (
            initial
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div
            className="text-[12px] font-semibold truncate"
            style={{ color: "var(--fg)" }}
          >
            {user.name || user.email || "—"}
          </div>
          <div
            className="text-[10px] truncate font-mono"
            style={{ color: "var(--muted)" }}
          >
            {user.email ? truncateEmail(user.email) : ""}
          </div>
        </div>
        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          title="Sign out"
        >
          <LogOut size={13} />
        </button>
      </div>
    </aside>
  );
}

function truncateEmail(e: string): string {
  if (e.length <= 20) return e;
  const at = e.indexOf("@");
  if (at < 0) return e.slice(0, 17) + "…";
  const user = e.slice(0, at);
  return `${user.slice(0, 14)}…`;
}
