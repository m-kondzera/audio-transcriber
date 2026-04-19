// Sidebar — mirrors web/components/sidebar.tsx

function Sidebar({ currentFolder, onFolder, route, onRoute }) {
  return (
    <aside style={{ width: 240, borderRight: "1px solid var(--border)", background: "color-mix(in srgb, var(--surface) 50%, transparent)", backdropFilter: "blur(20px)" }}
      className="sticky top-0 h-screen shrink-0 flex flex-col overflow-y-auto">
      <div className="flex items-center gap-3 px-5 py-6">
        <div className="relative flex h-9 w-9 items-center justify-center rounded-xl text-[var(--accent)]"
          style={{ background: "linear-gradient(135deg, #27272a, #09090b)", boxShadow: "0 0 20px -4px rgba(0,226,142,0.35), inset 0 0 0 1px rgba(255,255,255,0.08)" }}>
          <Icon name="mic" size={16} />
        </div>
        <span className="text-lg font-bold tracking-tight">Scribe</span>
      </div>

      <div className="px-4 pb-4">
        <button className="btn-accent flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold">
          <Icon name="plus" size={16} /> New transcription
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 px-3 py-2 text-sm">
        <NavRow
          active={route === "library" && !currentFolder}
          icon="library"
          onClick={() => { onRoute("library"); onFolder(null); }}
        >Library</NavRow>

        <div className="mt-6 mb-2 flex items-center justify-between px-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "var(--muted-2)" }}>Folders</span>
          <button className="text-[var(--muted)] hover:text-[var(--foreground)]"><Icon name="plus" size={14} /></button>
        </div>
        {FOLDERS.map(f => (
          <NavRow key={f.id}
            active={currentFolder === f.name}
            icon="folder"
            right={<span className="text-[11px]" style={{ color: "var(--muted-2)" }}>{f.count}</span>}
            onClick={() => { onRoute("library"); onFolder(f.name); }}
          >
            <span className="truncate">{f.name}</span>
          </NavRow>
        ))}
      </nav>

      <div className="flex flex-col gap-1 border-t border-[var(--border)] p-3">
        <NavRow icon="settings">Settings</NavRow>
        <div className="mt-2 flex items-center gap-3 rounded-lg px-3 py-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-full" style={{ background: "linear-gradient(135deg, #60a5fa, #a78bfa)", color: "white", fontSize: 11, fontWeight: 700 }}>EK</div>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold truncate">Elena Koleva</span>
            <span className="text-[10px] truncate" style={{ color: "var(--muted-2)" }}>elena@hiveworks.io</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

function NavRow({ icon, children, right, active = false, onClick }) {
  return (
    <button onClick={onClick}
      className="group flex items-center gap-3 rounded-lg px-3 py-2 transition-all"
      style={{
        color: active ? "var(--foreground)" : "rgba(250,250,250,0.7)",
        background: active ? "var(--overlay-1)" : "transparent",
        boxShadow: active ? "inset 0 0 0 1px var(--overlay-2)" : "none",
      }}
      onMouseEnter={(e) => !active && (e.currentTarget.style.background = "var(--overlay-1)")}
      onMouseLeave={(e) => !active && (e.currentTarget.style.background = "transparent")}
    >
      {icon ? (
        <span style={{ color: active ? "var(--accent)" : "currentColor" }}>
          <Icon name={icon} size={16} />
        </span>
      ) : null}
      <span className="flex-1 truncate text-left font-medium text-[13px]">{children}</span>
      {right}
    </button>
  );
}

Object.assign(window, { Sidebar });
