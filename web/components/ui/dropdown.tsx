"use client";

import { Popover } from "./popover";

export type DropdownItem = {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
};

export function Dropdown({
  trigger,
  items,
  width = 200,
}: {
  trigger: (opts: { open: boolean; toggle: () => void }) => React.ReactNode;
  items: DropdownItem[];
  width?: number;
}) {
  return (
    <Popover
      trigger={trigger}
      content={({ close }) => (
        <div className="p-1" style={{ width }}>
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => { it.onClick(); close(); }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] transition-colors hover:bg-[var(--surface-2)]"
              style={{ color: it.danger ? "var(--danger)" : "var(--fg)" }}
            >
              {it.icon ? (
                <span style={{ color: it.danger ? "var(--danger)" : "var(--muted)" }}>
                  {it.icon}
                </span>
              ) : null}
              <span>{it.label}</span>
            </button>
          ))}
        </div>
      )}
    />
  );
}
