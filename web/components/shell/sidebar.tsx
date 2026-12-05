// web/components/shell/sidebar.tsx
"use client";

import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Folder, FolderPlus, Library, LogOut, Plus, Settings } from "lucide-react";
import { signOut } from "next-auth/react";
import { ScribeMark } from "./scribe-mark";
import { ThemeTabs } from "./theme-tabs";
import {
  Modal,
  ModalBody,
  ModalButton,
  ModalFooter,
  ModalHeader,
} from "@/components/ui/modal";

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
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeFolderId = searchParams.get("folderId");
  const isLibrary = pathname === "/library";
  const isSettings = pathname === "/settings";

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [pending, start] = useTransition();

  const closeNewFolder = () => {
    if (pending) return;
    setNewFolderOpen(false);
    setNewFolderName("");
  };

  const submitNewFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    start(async () => {
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (res.ok) {
        setNewFolderOpen(false);
        setNewFolderName("");
        router.refresh();
      }
    });
  };

  const initial = (user.name || user.email || "?").trim().charAt(0).toUpperCase();

  return (
    <>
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
        <span className="text-[17px] font-semibold tracking-tight" style={{ color: "var(--fg)" }}>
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
            className="ml-auto font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded"
            style={{
              background: "color-mix(in srgb, var(--accent) 10%, transparent)",
              color: "var(--accent)",
              border: "1px solid color-mix(in srgb, var(--accent) 28%, transparent)",
            }}
          >
            {transcriptCount}
          </span>
        </Link>
      </nav>

      {/* Folders */}
      <div className="mt-5 px-6 flex items-center justify-between">
        <span
          className="text-[10px] font-semibold uppercase tracking-[0.14em]"
          style={{ color: "var(--muted)" }}
        >
          Folders
        </span>
        <button
          type="button"
          onClick={() => setNewFolderOpen(true)}
          disabled={pending}
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)] hover:text-[var(--fg)] transition-colors disabled:opacity-50"
          style={{ color: "var(--muted)" }}
          title="New folder"
          aria-label="New folder"
        >
          <Plus size={14} />
        </button>
      </div>
      <div className="px-3 mt-1.5 space-y-0.5 max-h-[40vh] overflow-y-auto">
        {folders.map((f) => (
          <Link
            key={f.id}
            href={`/library?folderId=${f.id}`}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] transition-colors hover:bg-[var(--surface-2)]"
            style={{
              color: activeFolderId === f.id ? "var(--fg)" : "var(--muted)",
              background: activeFolderId === f.id ? "var(--surface-2)" : undefined,
            }}
          >
            <Folder size={14} />
            <span className="truncate">{f.name}</span>
            {f.count > 0 && (
              <span
                className="ml-auto font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded"
                style={{
                  background: "color-mix(in srgb, var(--accent) 10%, transparent)",
                  color: "var(--accent)",
                  border: "1px solid color-mix(in srgb, var(--accent) 28%, transparent)",
                }}
              >
                {f.count}
              </span>
            )}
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
            background: isSettings ? "var(--surface-2)" : undefined,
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

    <Modal
      open={newFolderOpen}
      onClose={closeNewFolder}
      labelledBy="sidebar-new-folder-title"
    >
      <form onSubmit={submitNewFolder}>
        <ModalHeader
          id="sidebar-new-folder-title"
          icon={<FolderPlus className="h-5 w-5" />}
          title="New folder"
          description="Group related transcripts together."
          onClose={closeNewFolder}
        />
        <ModalBody>
          <label
            htmlFor="sidebar-new-folder-name"
            className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted"
          >
            Name
          </label>
          <input
            id="sidebar-new-folder-name"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            maxLength={60}
            placeholder="e.g. Client interviews"
            className="w-full rounded-lg border border-border bg-[var(--overlay-3)] px-3 py-2.5 text-sm text-foreground outline-none transition placeholder:text-muted/60 focus:border-indigo-400/50 focus:ring-2 focus:ring-indigo-400/20"
          />
          <div className="h-3" />
        </ModalBody>
        <ModalFooter>
          <ModalButton
            type="button"
            variant="ghost"
            onClick={closeNewFolder}
            disabled={pending}
          >
            Cancel
          </ModalButton>
          <ModalButton
            type="submit"
            variant="accent"
            disabled={pending || !newFolderName.trim()}
          >
            {pending ? "Creating..." : "Create folder"}
          </ModalButton>
        </ModalFooter>
      </form>
    </Modal>
    </>
  );
}

function truncateEmail(e: string): string {
  if (e.length <= 20) return e;
  const at = e.indexOf("@");
  if (at < 0) return e.slice(0, 17) + "…";
  const user = e.slice(0, at);
  return `${user.slice(0, 14)}…`;
}
