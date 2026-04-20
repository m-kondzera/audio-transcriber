// TODO(Task 1.10): replace with full sidebar design

type SidebarProps = {
  user: { id: string; name: string | null; email: string | null; image: string | null };
  folders: Array<{ id: string; name: string; count: number }>;
  transcriptCount: number;
};

export function Sidebar({ user, folders, transcriptCount: _transcriptCount }: SidebarProps) {
  return (
    <aside className="w-[240px] border-r border-[var(--border)] bg-[var(--surface)] flex flex-col">
      <div className="h-14 flex items-center px-4 text-sm font-medium">Scribe</div>
      <ul className="flex-1 overflow-y-auto px-2 py-1">
        {folders.map((f) => (
          <li key={f.id} className="flex justify-between px-2 py-1 text-sm">
            <span>{f.name}</span>
            <span className="opacity-50">{f.count}</span>
          </li>
        ))}
      </ul>
      <div className="px-4 py-3 text-xs opacity-50 truncate">{user.email}</div>
    </aside>
  );
}
