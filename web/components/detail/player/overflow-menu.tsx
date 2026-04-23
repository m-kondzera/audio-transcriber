"use client";

import { Copy, FileArchive, MoreHorizontal, Pencil, RefreshCw, Share2, Trash2 } from "lucide-react";
import { Dropdown } from "@/components/ui/dropdown";

export function OverflowMenu({
  onRename,
  onDelete,
  onRegenerate,
  onOpenBundleExport,
}: {
  onRename: () => void;
  onDelete: () => void;
  onRegenerate: () => void;
  onOpenBundleExport: () => void;
}) {
  return (
    <Dropdown
      width={220}
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className="h-8 w-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer bg-[var(--surface-2)] text-[var(--muted)] hover:bg-[var(--border)] hover:text-[var(--fg)]"
          style={{ border: "1px solid var(--border)" }}
          aria-label="More actions"
          title="More actions"
        >
          <MoreHorizontal size={13} />
        </button>
      )}
      items={[
        { id: "rename",       label: "Rename",              icon: <Pencil size={13} />,       onClick: onRename },
        { id: "regen",        label: "Regenerate summary",  icon: <RefreshCw size={13} />,    onClick: onRegenerate },
        { id: "bundle",       label: "Export bundle…",      icon: <FileArchive size={13} />,  onClick: onOpenBundleExport },
        { id: "del",          label: "Delete",              icon: <Trash2 size={13} />,       onClick: onDelete, danger: true },
      ]}
    />
  );
}
