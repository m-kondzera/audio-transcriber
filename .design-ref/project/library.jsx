// Library — list & cards views, selection, action bar

const ACTIONS_MENU = [
  { id: "export", label: "Export…", icon: "download", submenu: ["txt", "srt", "vtt", "json"] },
  { id: "move", label: "Move to folder…", icon: "folder" },
  { id: "rename", label: "Rename", icon: "pencil" },
  { id: "copy", label: "Copy transcript text", icon: "copy" },
  { id: "share", label: "Copy share link", icon: "share" },
  { id: "divider" },
  { id: "delete", label: "Delete", icon: "trash", danger: true },
];

function Library({ onOpen, view, setView, currentFolder, setCurrentFolder }) {
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState(() => new Set());
  const [bulkMode, setBulkMode] = React.useState(false);
  const [sort, setSort] = React.useState("recent");
  const [exportOpen, setExportOpen] = React.useState(false);

  const filtered = TRANSCRIPTS
    .filter(t => !currentFolder || t.folder === currentFolder)
    .filter(t => !query || t.title.toLowerCase().includes(query.toLowerCase()) || t.text.toLowerCase().includes(query.toLowerCase()))
    .sort((a,b) => sort === "recent" ? new Date(b.createdAt) - new Date(a.createdAt) : (b.durationSec - a.durationSec));

  const toggleSelect = (id, e) => {
    if (e) { e.stopPropagation(); e.preventDefault(); }
    setSelected(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  const selectOnly = (id) => {
    setSelected(new Set([id]));
  };

  const clearSelection = () => setSelected(new Set());

  const selectAll = () => setSelected(new Set(filtered.map(t => t.id)));

  const selectedList = filtered.filter(t => selected.has(t.id));
  const anySelected = selected.size > 0;

  return (
    <div className="flex flex-1 flex-col relative">
      {/* Header */}
      <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b px-6"
        style={{ borderColor: "var(--overlay-1)", background: "color-mix(in srgb, var(--background) 70%, transparent)", backdropFilter: "blur(16px)" }}>
        <h1 className="text-xl font-bold tracking-tight">
          {currentFolder ?? "Library"}
          <span className="ml-3 text-xs font-medium" style={{ color: "var(--muted-2)" }}>{filtered.length} transcripts</span>
        </h1>

        <div className="relative ml-4 max-w-md flex-1 group hidden md:block">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--muted)" }}><Icon name="search" size={16} /></span>
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Search transcripts, text, speakers…"
            className="w-full rounded-full py-2 pl-10 pr-4 text-sm outline-none transition-all"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--foreground)" }}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 kbd">⌘ K</span>
        </div>

        <div className="ml-auto flex items-center gap-2">
          {/* View switcher */}
          <div className="flex items-center gap-0.5 rounded-lg p-0.5" style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
            {[
              { v: "cards", icon: "grid", label: "Cards" },
              { v: "list",  icon: "list", label: "List" },
              { v: "table", icon: "table", label: "Table" },
            ].map(o => (
              <button key={o.v} onClick={() => setView(o.v)}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium transition"
                style={{
                  background: view === o.v ? "var(--surface)" : "transparent",
                  color: view === o.v ? "var(--foreground)" : "var(--muted)",
                  boxShadow: view === o.v ? "0 1px 0 rgba(255,255,255,0.05) inset, 0 2px 8px rgba(0,0,0,0.3)" : "none",
                }}>
                <Icon name={o.icon} size={13} />
                <span className="hidden lg:inline">{o.label}</span>
              </button>
            ))}
          </div>

          {/* Sort */}
          <select value={sort} onChange={(e) => setSort(e.target.value)}
            className="rounded-lg px-3 py-1.5 text-[12px] font-medium"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--foreground)" }}>
            <option value="recent">Most recent</option>
            <option value="duration">Longest first</option>
          </select>

          {/* Bulk mode */}
          <button onClick={() => { setBulkMode(!bulkMode); clearSelection(); }}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition"
            style={{
              background: bulkMode ? "rgba(0,226,142,0.1)" : "var(--overlay-1)",
              border: `1px solid ${bulkMode ? "rgba(0,226,142,0.35)" : "var(--overlay-2)"}`,
              color: bulkMode ? "var(--accent)" : "var(--foreground)",
            }}>
            <Icon name={bulkMode ? "squareCheck" : "square"} size={13} />
            Select
          </button>

          <button className="btn-accent inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold">
            <Icon name="plus" size={15} /> New
          </button>
        </div>
      </header>

      {/* Content */}
      <section className="flex-1 p-6 lg:p-8 pb-32">
        {view === "cards" ? (
          <CardsView items={filtered} selected={selected} bulkMode={bulkMode} onSelect={toggleSelect} onSelectOnly={selectOnly} onOpen={onOpen} />
        ) : view === "list" ? (
          <ListView items={filtered} selected={selected} bulkMode={bulkMode} onSelect={toggleSelect} onSelectOnly={selectOnly} onOpen={onOpen} />
        ) : (
          <TableView items={filtered} selected={selected} bulkMode={bulkMode} onSelect={toggleSelect} onSelectOnly={selectOnly} onOpen={onOpen} />
        )}
      </section>

      {/* Floating action bar */}
      <ActionBar
        count={selected.size}
        items={selectedList}
        visible={anySelected}
        onClear={clearSelection}
        onSelectAll={selectAll}
        allSelected={selected.size === filtered.length && filtered.length > 0}
        exportOpen={exportOpen}
        setExportOpen={setExportOpen}
      />
    </div>
  );
}

// --- CARDS VIEW ---
function CardsView({ items, selected, bulkMode, onSelect, onSelectOnly, onOpen }) {
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map(t => {
        const isSel = selected.has(t.id);
        return (
          <li key={t.id}
            onClick={(e) => {
              if (bulkMode) { onSelect(t.id, e); }
              else onOpen(t.id);
            }}
            className="group relative rounded-2xl p-5 cursor-pointer transition-all duration-300"
            style={{
              background: isSel ? "rgba(0,226,142,0.06)" : "color-mix(in srgb, var(--surface) 50%, transparent)",
              border: `1px solid ${isSel ? "rgba(0,226,142,0.45)" : "var(--overlay-1)"}`,
              boxShadow: isSel ? "0 0 0 1px rgba(0,226,142,0.25), 0 10px 40px -20px rgba(0,226,142,0.3)" : "0 1px 0 rgba(255,255,255,0.02) inset",
            }}
            onMouseEnter={(e) => !isSel && (e.currentTarget.style.borderColor = "var(--border-strong)")}
            onMouseLeave={(e) => !isSel && (e.currentTarget.style.borderColor = "var(--overlay-1)")}
          >
            {/* Checkbox (always visible in bulk mode) */}
            <div className={`absolute left-4 top-4 z-10 transition-opacity ${bulkMode || isSel ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
              onClick={(e) => onSelect(t.id, e)}>
              <Checkbox checked={isSel} />
            </div>

            {/* Quick actions on hover (non-bulk) */}
            {!bulkMode && (
              <div className="absolute right-3 top-3 z-10 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={(e) => e.stopPropagation()}>
                <QuickAction icon="download" label="Export" />
                <QuickAction icon="more" label="More" onClick={(e) => { e.stopPropagation(); onSelect(t.id); }} />
              </div>
            )}

            <div className="flex items-start justify-between gap-3 mt-4">
              <h3 className="line-clamp-2 pr-12 text-[15px] font-semibold leading-snug">
                {t.title}
              </h3>
              <StatusBadge status={t.status} progress={t.progress} />
            </div>

            <p className="mt-3 line-clamp-3 text-[13px] leading-relaxed" style={{ color: "var(--muted)" }}>
              {t.text || (t.status === "processing" ? "Transcribing your audio…" : "—")}
            </p>

            {/* Waveform strip */}
            <div className="mt-4 -mx-1 px-1">
              <div style={{ opacity: t.status === "done" ? 0.9 : 0.4 }}>
                <MiniWave id={t.id} played={0} width="100%" height={26} />
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2 text-[11px]" style={{ color: "var(--muted-2)" }}>
              <Chip>{t.language.toUpperCase()}</Chip>
              <Chip mono>{formatDuration(t.durationSec)}</Chip>
              {t.diarize && <Chip><Icon name="users" size={10} /> {t.speakers}</Chip>}
              <span className="ml-auto font-medium">{formatRelative(t.createdAt)}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// --- LIST VIEW ---
function ListView({ items, selected, bulkMode, onSelect, onSelectOnly, onOpen }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map(t => {
        const isSel = selected.has(t.id);
        return (
          <li key={t.id}
            onClick={(e) => { if (bulkMode) onSelect(t.id, e); else onOpen(t.id); }}
            className="group grid items-center gap-4 rounded-xl px-4 py-3 cursor-pointer transition-colors"
            style={{
              gridTemplateColumns: "auto auto 1fr auto auto auto auto auto",
              background: isSel ? "rgba(0,226,142,0.06)" : "transparent",
              border: `1px solid ${isSel ? "rgba(0,226,142,0.4)" : "transparent"}`,
            }}
            onMouseEnter={(e) => !isSel && (e.currentTarget.style.background = "var(--overlay-1)")}
            onMouseLeave={(e) => !isSel && (e.currentTarget.style.background = "transparent")}
          >
            <div onClick={(e) => onSelect(t.id, e)} className={`transition-opacity ${bulkMode || isSel ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}>
              <Checkbox checked={isSel} />
            </div>

            {/* Tiny status dot / avatar */}
            <div className="flex h-9 w-9 items-center justify-center rounded-lg shrink-0"
              style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
              <Icon name="audioLines" size={15} className="text-[var(--muted)]" />
            </div>

            {/* Title + snippet */}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <div className="text-[14px] font-semibold truncate">{t.title}</div>
                {t.diarize && <span className="text-[10px] rounded px-1 py-0.5 mono" style={{ background: "var(--overlay-1)", color: "var(--muted)" }}>DIAR</span>}
                {t.translate && <span className="text-[10px] rounded px-1 py-0.5 mono" style={{ background: "rgba(96,165,250,0.1)", color: "var(--info)" }}>TR</span>}
              </div>
              <div className="mt-0.5 text-[12px] truncate" style={{ color: "var(--muted)" }}>
                {t.text || (t.status === "processing" ? "Transcribing…" : "—")}
              </div>
            </div>

            {/* Mini waveform */}
            <div className="hidden lg:block" style={{ opacity: t.status === "done" ? 0.85 : 0.3 }}>
              <MiniWave id={t.id} width={100} height={28} />
            </div>

            <div className="text-[11px] font-medium uppercase mono hidden md:block" style={{ color: "var(--muted-2)" }}>
              {t.language}
            </div>

            <div className="text-[12px] mono tabular-nums" style={{ color: "var(--muted)" }}>
              {formatDuration(t.durationSec)}
            </div>

            <div className="hidden xl:block text-[11px]" style={{ color: "var(--muted-2)" }}>
              {t.folder}
            </div>

            <div className="text-[11px] font-medium hidden sm:block" style={{ color: "var(--muted-2)" }}>
              {formatRelative(t.createdAt)}
            </div>

            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
              <QuickAction icon="download" label="Export" compact />
              <QuickAction icon="more" label="More" compact onClick={() => onSelect(t.id)} />
            </div>

            {t.status !== "done" && (
              <div style={{ gridColumn: "1 / -1" }} className="mt-1">
                <div className="h-0.5 rounded-full overflow-hidden" style={{ background: "var(--overlay-1)" }}>
                  <div className="progress-bar h-full" style={{ width: `${t.progress || 5}%` }} />
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// --- TABLE (denser list, for completeness — bonus third view) ---
function TableView({ items, selected, bulkMode, onSelect, onSelectOnly, onOpen }) {
  return (
    <div className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
      <div className="grid items-center gap-4 px-4 py-2.5 text-[10px] uppercase tracking-wider font-semibold"
        style={{ gridTemplateColumns: "28px 1fr 80px 80px 120px 120px 40px", background: "var(--overlay-1)", color: "var(--muted-2)", borderBottom: "1px solid var(--border)" }}>
        <span></span>
        <span>Title</span>
        <span>Lang</span>
        <span>Dur</span>
        <span>Folder</span>
        <span>Created</span>
        <span></span>
      </div>
      {items.map((t, i) => {
        const isSel = selected.has(t.id);
        return (
          <div key={t.id}
            onClick={(e) => { if (bulkMode) onSelect(t.id, e); else onOpen(t.id); }}
            className="grid items-center gap-4 px-4 py-3 cursor-pointer transition-colors"
            style={{
              gridTemplateColumns: "28px 1fr 80px 80px 120px 120px 40px",
              background: isSel ? "rgba(0,226,142,0.06)" : (i % 2 ? "rgba(255,255,255,0.015)" : "transparent"),
              borderBottom: i < items.length - 1 ? "1px solid var(--overlay-1)" : "none",
            }}
            onMouseEnter={(e) => !isSel && (e.currentTarget.style.background = "var(--overlay-1)")}
            onMouseLeave={(e) => !isSel && (e.currentTarget.style.background = isSel ? "rgba(0,226,142,0.06)" : (i % 2 ? "rgba(255,255,255,0.015)" : "transparent"))}
          >
            <div onClick={(e) => onSelect(t.id, e)}><Checkbox checked={isSel} /></div>
            <div className="min-w-0 flex items-center gap-2">
              <span className="text-[13px] font-medium truncate">{t.title}</span>
              <StatusBadge status={t.status} progress={t.progress} />
            </div>
            <div className="text-[11px] mono uppercase" style={{ color: "var(--muted)" }}>{t.language}</div>
            <div className="text-[11px] mono tabular-nums" style={{ color: "var(--muted)" }}>{formatDuration(t.durationSec)}</div>
            <div className="text-[11px] truncate" style={{ color: "var(--muted-2)" }}>{t.folder}</div>
            <div className="text-[11px]" style={{ color: "var(--muted-2)" }}>{formatRelative(t.createdAt)}</div>
            <div onClick={(e) => e.stopPropagation()}><QuickAction icon="more" label="More" compact onClick={() => onSelect(t.id)} /></div>
          </div>
        );
      })}
    </div>
  );
}

// --- Action bar ---
function ActionBar({ count, items, visible, onClear, onSelectAll, allSelected, exportOpen, setExportOpen }) {
  const [menu, setMenu] = React.useState(null); // null | "export" | "move"
  const totalDur = items.reduce((sum, t) => sum + (t.durationSec || 0), 0);
  const folder = items.length > 0 ? items[0].folder : null;
  const allSameFolder = items.every(t => t.folder === folder);

  return (
    <div className="fixed left-1/2 -translate-x-1/2 z-40 transition-all"
      style={{
        bottom: visible ? 24 : -200,
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? "auto" : "none",
      }}>
      {menu && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2"
          style={{ minWidth: 280, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 20px 50px -10px rgba(0,0,0,0.7)", overflow: "hidden" }}>
          {menu === "export" && (
            <div className="p-2">
              <div className="px-3 py-2 text-[10px] uppercase tracking-wider font-semibold" style={{ color: "var(--muted-2)" }}>
                Export {count} {count === 1 ? "transcript" : "transcripts"}
              </div>
              {[
                { f: "txt", desc: "Plain text" },
                { f: "srt", desc: "SubRip subtitles" },
                { f: "vtt", desc: "Web VTT (browsers)" },
                { f: "json", desc: "Full structured data" },
                { f: "docx", desc: "Word — with speakers" },
                { f: "pdf", desc: "Formatted transcript" },
              ].map(o => (
                <button key={o.f} className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left text-sm transition"
                  onMouseEnter={(e) => e.currentTarget.style.background = "var(--overlay-1)"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                  onClick={() => setMenu(null)}>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg mono text-[10px] font-bold uppercase"
                    style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--accent)" }}>
                    .{o.f}
                  </div>
                  <div>
                    <div className="font-medium">{o.f.toUpperCase()}</div>
                    <div className="text-[11px]" style={{ color: "var(--muted-2)" }}>{o.desc}</div>
                  </div>
                </button>
              ))}
              {count > 1 && (
                <>
                  <div className="hr-dim my-1" />
                  <label className="flex items-center gap-2 px-3 py-2 text-[12px]" style={{ color: "var(--muted)" }}>
                    <input type="checkbox" defaultChecked /> Bundle as .zip
                  </label>
                </>
              )}
            </div>
          )}
          {menu === "move" && (
            <div className="p-2">
              <div className="px-3 py-2 text-[10px] uppercase tracking-wider font-semibold" style={{ color: "var(--muted-2)" }}>
                Move {count} to…
              </div>
              {FOLDERS.map(f => (
                <button key={f.id} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-sm transition"
                  onMouseEnter={(e) => e.currentTarget.style.background = "var(--overlay-1)"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                  onClick={() => setMenu(null)}>
                  <Icon name="folder" size={14} className="text-[var(--muted)]" />
                  <span className="flex-1">{f.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-1 rounded-2xl p-2 shadow-soft"
        style={{ background: "var(--surface)", border: "1px solid var(--border-strong)", boxShadow: "0 30px 60px -20px rgba(0,0,0,0.8), 0 0 0 1px var(--overlay-2)" }}>
        {/* Count + meta */}
        <div className="flex items-center gap-3 pl-3 pr-4 py-1">
          <div className="flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-[13px] font-bold"
            style={{ background: "var(--accent)", color: "var(--accent-foreground)" }}>{count}</div>
          <div className="flex flex-col">
            <span className="text-[12px] font-semibold">{count === 1 ? "1 transcript" : `${count} transcripts`}</span>
            <span className="text-[10px] mono" style={{ color: "var(--muted-2)" }}>
              {formatDuration(totalDur)} total · {allSameFolder && folder ? folder : "mixed folders"}
            </span>
          </div>
        </div>

        <div className="h-8 w-px" style={{ background: "var(--border)" }} />

        {/* Primary actions */}
        <ActionBarBtn icon="download" label="Export" active={menu === "export"} onClick={() => setMenu(menu === "export" ? null : "export")} />
        <ActionBarBtn icon="folder" label="Move" active={menu === "move"} onClick={() => setMenu(menu === "move" ? null : "move")} />
        {count === 1 && <ActionBarBtn icon="pencil" label="Rename" />}
        {count === 1 && <ActionBarBtn icon="copy" label="Copy text" />}
        {count === 1 && <ActionBarBtn icon="share" label="Share" />}

        <div className="h-8 w-px" style={{ background: "var(--border)" }} />

        <ActionBarBtn icon="trash" label="Delete" danger />

        <div className="h-8 w-px" style={{ background: "var(--border)" }} />

        <button onClick={onSelectAll}
          className="text-[11px] font-medium px-2.5 py-1.5 rounded-lg transition"
          style={{ color: "var(--muted)" }}
          onMouseEnter={(e) => e.currentTarget.style.color = "var(--foreground)"}
          onMouseLeave={(e) => e.currentTarget.style.color = "var(--muted)"}>
          {allSelected ? "Deselect all" : "Select all"}
        </button>

        <button onClick={onClear}
          className="flex h-8 w-8 items-center justify-center rounded-lg transition"
          onMouseEnter={(e) => e.currentTarget.style.background = "var(--overlay-1)"}
          onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
          style={{ color: "var(--muted)" }}>
          <Icon name="x" size={14} />
        </button>
      </div>
    </div>
  );
}

function ActionBarBtn({ icon, label, danger, active, onClick }) {
  return (
    <button onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium transition"
      style={{
        color: danger ? "var(--danger)" : active ? "var(--accent)" : "var(--foreground)",
        background: active ? "rgba(0,226,142,0.1)" : "transparent",
      }}
      onMouseEnter={(e) => !active && (e.currentTarget.style.background = danger ? "rgba(239,68,68,0.08)" : "var(--overlay-1)")}
      onMouseLeave={(e) => !active && (e.currentTarget.style.background = "transparent")}>
      <Icon name={icon} size={13} />
      <span className="hidden md:inline">{label}</span>
    </button>
  );
}

// Shared small components
function Checkbox({ checked }) {
  return (
    <div className="flex h-[18px] w-[18px] items-center justify-center rounded-[5px] transition-all"
      style={{
        background: checked ? "var(--accent)" : "var(--overlay-1)",
        border: `1.5px solid ${checked ? "var(--accent)" : "var(--border-strong)"}`,
      }}>
      {checked && <Icon name="check" size={11} stroke={3} className="text-[var(--accent-foreground)]" />}
    </div>
  );
}

function Chip({ children, mono }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${mono ? "mono" : ""}`}
      style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
      {children}
    </span>
  );
}

function QuickAction({ icon, label, compact, onClick }) {
  return (
    <button onClick={(e) => { e.stopPropagation(); onClick?.(e); }}
      aria-label={label}
      className={`inline-flex items-center justify-center rounded-lg transition ${compact ? "h-7 w-7" : "h-8 w-8"}`}
      style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--muted)" }}
      onMouseEnter={(e) => { e.currentTarget.style.background = "var(--overlay-2)"; e.currentTarget.style.color = "var(--foreground)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = "var(--overlay-1)"; e.currentTarget.style.color = "var(--muted)"; }}>
      <Icon name={icon} size={compact ? 12 : 13} />
    </button>
  );
}

Object.assign(window, { Library });
