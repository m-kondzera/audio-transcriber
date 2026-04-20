// App shell: sidebar + main area
const { useState: useStateShell } = React;

function Sidebar({ view, setView, openFolder, openNew, theme, setTheme }) {  return (
    <aside
      style={{
        width: 232,
        background: "var(--surface)",
        borderRight: "1px solid var(--border)",
      }}
      className="flex h-full flex-col shrink-0"
    >
      {/* Brand */}
      <div className="flex items-center gap-2.5 px-5 py-5">
        <ScribeMark size={26} />
        <span className="font-serif text-[22px] tracking-tight" style={{ color: "var(--fg)" }}>Scribe</span>
      </div>

      {/* Library nav */}
      <nav className="px-3 mt-1">
        <button
          onClick={() => setView({ kind: "library" })}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors"
          style={{
            color: view.kind === "library" ? "var(--fg)" : "var(--muted)",
            background: view.kind === "library" ? "var(--surface-2)" : "transparent",
          }}
        >
          <Icon name="library" size={15} />
          Library
          <span
            className="ml-auto font-mono text-[10px] px-1.5 py-0.5 rounded"
            style={{ background: "var(--surface-2)", color: "var(--muted)", border: "1px solid var(--border)" }}
          >{TRANSCRIPTS.length}</span>
        </button>
      </nav>

      {/* Folders */}
      <div className="mt-5 px-5 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
          Folders
        </span>
        <button
          className="h-5 w-5 flex items-center justify-center rounded hover:bg-[var(--surface-2)] transition-colors"
          style={{ color: "var(--muted)" }}
          title="New folder"
        >
          <Icon name="plus" size={13} />
        </button>
      </div>
      <div className="px-3 mt-1.5 space-y-0.5">
        {["youtube", "meetings", "research"].map((f) => (
          <button
            key={f}
            onClick={() => openFolder(f)}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] transition-colors hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <Icon name="folder" size={14} />
            <span>{f}</span>
            <span className="ml-auto text-[11px] font-mono" style={{ color: "var(--muted)", opacity: 0.7 }}>
              {TRANSCRIPTS.filter(t => t.folder === f).length || ""}
            </span>
          </button>
        ))}
      </div>

      {/* Spacer */}
      <div className="flex-1" />

      {/* Settings + theme toggle */}
      <div className="px-3 pb-3">
        <button
          onClick={() => setView({ kind: "settings" })}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors hover:bg-[var(--surface-2)]"
          style={{
            color: view.kind === "settings" ? "var(--fg)" : "var(--muted)",
            background: view.kind === "settings" ? "var(--surface-2)" : "transparent",
          }}
        >
          <Icon name="settings" size={14} />
          Settings
        </button>
        <div
          className="mt-2 p-1 flex rounded-xl"
          style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
        >
          <ThemeTab active={theme === "dark"} onClick={() => setTheme("dark")} icon="moon" />
          <ThemeTab active={theme === "light"} onClick={() => setTheme("light")} icon="sun" />
          <ThemeTab active={theme === "system"} onClick={() => setTheme("system")} icon="monitor" />
        </div>
      </div>

      {/* User */}
      <div
        className="px-4 py-3 flex items-center gap-2.5"
        style={{ borderTop: "1px solid var(--border)" }}
      >
        <div
          className="h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0"
          style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
        >MK</div>
        <div className="flex-1 min-w-0">
          <div className="text-[12px] font-semibold truncate" style={{ color: "var(--fg)" }}>Maxim Kondzera</div>
          <div className="text-[10px] truncate font-mono" style={{ color: "var(--muted)" }}>maxim.kondzera@g…</div>
        </div>
        <button
          className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          title="Sign out"
        >
          <Icon name="log-out" size={13} />
        </button>
      </div>
    </aside>
  );
}

function ThemeTab({ active, onClick, icon }) {
  return (
    <button
      onClick={onClick}
      className="flex-1 h-7 flex items-center justify-center rounded-lg transition-all"
      style={{
        background: active ? "var(--surface)" : "transparent",
        color: active ? "var(--accent)" : "var(--muted)",
        boxShadow: active ? "0 1px 3px rgba(0,0,0,0.15)" : "none",
      }}
    >
      <Icon name={icon} size={13} />
    </button>
  );
}

Object.assign(window, { Sidebar });
