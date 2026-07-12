"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FolderInput } from "lucide-react";
import { Popover } from "@/components/ui/popover";

type Folder = { id: string; name: string };

export function MoveToFolder({
  id,
  currentFolderId,
}: {
  id: string;
  currentFolderId: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);

  useEffect(() => {
    if (!open) return;
    fetch("/api/folders")
      .then((r) => r.json())
      .then((d: { folders: Folder[] }) => setFolders(d.folders ?? []))
      .catch(() => setFolders([]));
  }, [open]);

  const move = async (folderId: string | null) => {
    await fetch(`/api/transcriptions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folderId }),
    });
    setOpen(false);
    router.refresh();
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium transition hover:border-foreground/20"
      >
        <FolderInput className="h-4 w-4" />
        Move
      </button>
      {open ? (
        <div
          onMouseLeave={() => setOpen(false)}
          className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-lg border border-border bg-surface shadow-lg"
        >
          <button
            onClick={() => move(null)}
            className={
              "flex w-full items-center justify-between px-3 py-2 text-left text-sm transition hover:bg-background " +
              (currentFolderId === null ? "text-accent" : "")
            }
          >
            <span>No folder</span>
            {currentFolderId === null ? <span className="text-xs">✓</span> : null}
          </button>
          {folders.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted">Create a folder first</div>
          ) : (
            folders.map((f) => (
              <button
                key={f.id}
                onClick={() => move(f.id)}
                className={
                  "flex w-full items-center justify-between px-3 py-2 text-left text-sm transition hover:bg-background " +
                  (currentFolderId === f.id ? "text-accent" : "")
                }
              >
                <span className="truncate">{f.name}</span>
                {currentFolderId === f.id ? <span className="text-xs">✓</span> : null}
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared folder-list menu used by MoveToFolderButton
// ---------------------------------------------------------------------------
function FolderListMenu({
  transcriptId,
  currentFolderId,
  close,
}: {
  transcriptId: string;
  currentFolderId: string | null;
  close: () => void;
}) {
  const router = useRouter();
  const [folders, setFolders] = useState<Folder[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/folders")
      .then((r) => r.json())
      .then((d: { folders: Folder[] }) => setFolders(d.folders ?? []))
      .catch(() => setFolders([]));
  }, []);

  const move = async (folderId: string | null) => {
    // A failed PATCH used to be swallowed — the menu closed, the page
    // refreshed, and the move silently reverted. Keep the menu open and say so.
    try {
      const res = await fetch(`/api/transcriptions/${transcriptId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderId }),
      });
      if (!res.ok) throw new Error(`move failed (${res.status})`);
    } catch {
      setFailed(true);
      return;
    }
    close();
    router.refresh();
  };

  return (
    <div className="w-56 overflow-hidden">
      {failed ? (
        <div className="px-3 py-2 text-xs" style={{ color: "var(--danger)" }}>
          Move failed — try again
        </div>
      ) : null}
      <button
        onClick={() => move(null)}
        className={
          "flex w-full items-center justify-between px-3 py-2 text-left text-sm transition hover:bg-background " +
          (currentFolderId === null ? "text-accent" : "")
        }
      >
        <span>No folder</span>
        {currentFolderId === null ? <span className="text-xs">✓</span> : null}
      </button>
      {folders.length === 0 ? (
        <div className="px-3 py-2 text-xs text-muted">Create a folder first</div>
      ) : (
        folders.map((f) => (
          <button
            key={f.id}
            onClick={() => move(f.id)}
            className={
              "flex w-full items-center justify-between px-3 py-2 text-left text-sm transition hover:bg-background " +
              (currentFolderId === f.id ? "text-accent" : "")
            }
          >
            <span className="truncate">{f.name}</span>
            {currentFolderId === f.id ? <span className="text-xs">✓</span> : null}
          </button>
        ))
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Render-prop variant — lets the caller supply a custom trigger button
// ---------------------------------------------------------------------------
export function MoveToFolderButton({
  transcriptId,
  currentFolderId,
  children,
}: {
  transcriptId: string;
  currentFolderId: string | null;
  children: (openMove: () => void) => React.ReactNode;
}): React.ReactElement {
  return (
    <Popover
      trigger={({ toggle }) => children(toggle)}
      content={({ close }) => (
        <FolderListMenu
          transcriptId={transcriptId}
          currentFolderId={currentFolderId}
          close={close}
        />
      )}
      placement="bottom-end"
    />
  );
}
