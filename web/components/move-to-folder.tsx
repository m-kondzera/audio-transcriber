"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Popover } from "@/components/ui/popover";

type Folder = { id: string; name: string };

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
