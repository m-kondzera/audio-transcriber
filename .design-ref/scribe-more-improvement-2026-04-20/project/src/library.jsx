// Library view — table + header + toolbar
const { useState: useStateLib, useMemo: useMemoLib } = React;

function Library({ openDetail, openNew, folder, setView }) {
  const [mode, setMode] = useStateLib("table"); // table | cards
  const [sort, setSort] = useStateLib("recent");
  const [query, setQuery] = useStateLib("");

  const rows = useMemoLib(() => {
    let xs = [...TRANSCRIPTS];
    if (folder) xs = xs.filter(x => x.folder === folder);
    if (query) xs = xs.filter(x => x.title.toLowerCase().includes(query.toLowerCase()));
    if (sort === "longest") xs.sort((a, b) => b.durationSec - a.durationSec);
    return xs;
  }, [folder, query, sort]);

  return (
    <div className="flex h-full flex-col" style={{ background: "var(--bg)" }}>
      {/* Header */}
      <header className="flex items-baseline gap-3 px-8 pt-7 pb-5">
        <h1 className="font-serif text-[34px] leading-none tracking-tight" style={{ color: "var(--fg)" }}>
          {folder ? folder : "Library"}
        </h1>
        <span className="text-[13px]" style={{ color: "var(--muted)" }}>
          {rows.length} transcript{rows.length === 1 ? "" : "s"}
        </span>
        {folder && (
          <button
            onClick={() => setView({ kind: "library" })}
            className="ml-2 text-[12px] px-2 py-1 rounded-md hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >← All transcripts</button>
        )}
      </header>

      {/* Toolbar */}
      <div className="px-8 pb-4 flex items-center gap-2">
        <ToolButton icon="check-square" label="Select" />
        <div className="flex p-0.5 rounded-lg"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
          <Seg active={mode === "table"} onClick={() => setMode("table")} icon="table-2" label="Table" />
          <Seg active={mode === "cards"} onClick={() => setMode("cards")} icon="layout-grid" label="Cards" />
        </div>
        <ToolButton icon="arrow-up-down" label="Most recent" caret />

        <div className="ml-auto flex items-center gap-2">
          <div
            className="flex items-center gap-2 px-3 h-9 rounded-lg transition-all focus-within:ring-2"
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              width: 300,
              "--tw-ring-color": "color-mix(in srgb, var(--accent) 35%, transparent)",
            }}
          >
            <Icon name="search" size={13} style={{ color: "var(--muted)" }} />
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search transcripts…"
              className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px]"
              style={{ color: "var(--fg)" }}
            />
            <span className="kbd">⌘K</span>
          </div>

          <NewButton onClick={openNew} />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-8 pb-12">
        {mode === "table" ? (
          <Table rows={rows} openDetail={openDetail} />
        ) : (
          <Cards rows={rows} openDetail={openDetail} />
        )}
        {rows.length === 0 && (
          <div className="py-20 text-center text-[13px]" style={{ color: "var(--muted)" }}>
            No transcripts yet. Click <span style={{ color: "var(--accent)" }}>+ New</span> to create one.
          </div>
        )}
      </div>
    </div>
  );
}

function ToolButton({ icon, label, caret }) {
  return (
    <button
      className="flex items-center gap-1.5 h-9 px-3 rounded-lg text-[12.5px] font-medium transition-colors"
      style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--fg)" }}
    >
      <Icon name={icon} size={13} style={{ color: "var(--muted)" }} />
      {label}
      {caret && <Icon name="chevron-down" size={13} style={{ color: "var(--muted)" }} />}
    </button>
  );
}

function Seg({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[12.5px] font-medium transition-all"
      style={{
        background: active ? "var(--surface-2)" : "transparent",
        color: active ? "var(--fg)" : "var(--muted)",
      }}
    >
      <Icon name={icon} size={13} />
      {label}
    </button>
  );
}

function NewButton({ onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-semibold transition-all hover:-translate-y-[1px]"
      style={{
        background: "var(--accent)",
        color: "var(--accent-fg)",
        boxShadow: "0 1px 0 color-mix(in srgb, white 30%, transparent) inset, 0 6px 16px -6px color-mix(in srgb, var(--accent) 50%, transparent)",
      }}
    >
      <Icon name="plus" size={14} strokeWidth={2.4} />
      New
      <span className="kbd" style={{ background: "color-mix(in srgb, black 25%, transparent)", color: "var(--accent-fg)", borderColor: "color-mix(in srgb, black 15%, transparent)" }}>N</span>
    </button>
  );
}

function StatusBadge({ status }) {
  const map = {
    done: { bg: "color-mix(in srgb, var(--accent) 16%, transparent)", color: "var(--accent)", label: "DONE" },
    processing: { bg: "color-mix(in srgb, var(--warm) 20%, transparent)", color: "var(--warm)", label: "PROCESSING" },
    error: { bg: "color-mix(in srgb, var(--danger) 18%, transparent)", color: "var(--danger)", label: "ERROR" },
  };
  const s = map[status] || map.done;
  return (
    <span
      className="font-mono text-[9.5px] font-semibold tracking-[0.08em] px-1.5 py-0.5 rounded"
      style={{ background: s.bg, color: s.color }}
    >{s.label}</span>
  );
}

function MiniWave({ seed = 0, width = 48, height = 16, bars: barCount = 18, fillMode }) {
  const bars = Array.from({ length: barCount }, (_, i) => 0.25 + Math.abs(Math.sin((i + seed) * 1.3)) * 0.72 + Math.abs(Math.sin((i + seed) * 0.4)) * 0.15);
  const barW = fillMode ? 100 / barCount * 0.55 : 1.6;
  const gap = fillMode ? 100 / barCount * 0.45 : 1.0;
  const step = barW + gap;
  const vb = fillMode ? "0 0 100 " + height : `0 0 ${bars.length * 2.6} ${height}`;
  return (
    <svg width={fillMode ? "100%" : width} height={height} viewBox={vb} preserveAspectRatio={fillMode ? "none" : "xMidYMid meet"}>
      {bars.map((h, i) => {
        const hPx = Math.min(1, h) * (height - 2);
        const x = fillMode ? i * step : i * 2.6;
        const w = fillMode ? barW : 1.6;
        return (
          <rect
            key={i}
            x={x}
            y={(height - hPx) / 2}
            width={w}
            height={hPx}
            rx={Math.min(w / 2, 0.9)}
            fill="var(--accent)"
            opacity={0.6}
          />
        );
      })}
    </svg>
  );
}

function Table({ rows, openDetail }) {
  return (
    <div
      className="rounded-xl overflow-hidden"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <div
        className="grid items-center gap-4 px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em]"
        style={{
          gridTemplateColumns: "1fr 80px 80px 140px 100px 40px",
          color: "var(--muted)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div>Title</div>
        <div className="text-right">Lang</div>
        <div className="text-right">Dur</div>
        <div>Folder</div>
        <div className="text-right">Created</div>
        <div></div>
      </div>
      {rows.map((r, i) => (
        <button
          key={r.id}
          onClick={() => openDetail(r.id)}
          className="w-full grid items-center gap-4 px-5 py-3 text-left text-[13px] transition-colors hover:bg-[var(--surface-2)] group"
          style={{
            gridTemplateColumns: "1fr 80px 80px 140px 100px 40px",
            borderBottom: i === rows.length - 1 ? "none" : "1px solid var(--border)",
            color: "var(--fg)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <MiniWave seed={i * 3} />
            <span className="truncate font-medium">{r.title}</span>
            <StatusBadge status={r.status} />
          </div>
          <div className="text-right font-mono text-[11px]" style={{ color: "var(--muted)" }}>{r.lang}</div>
          <div className="text-right font-mono text-[11.5px] tabular-nums" style={{ color: "var(--muted)" }}>{r.duration}</div>
          <div className="truncate" style={{ color: r.folder ? "var(--fg)" : "var(--muted)" }}>
            {r.folder ? (
              <span className="inline-flex items-center gap-1.5">
                <Icon name="folder" size={12} style={{ color: "var(--muted)" }} />
                {r.folder}
              </span>
            ) : "—"}
          </div>
          <div className="text-right text-[12px]" style={{ color: "var(--muted)" }}>{r.created}</div>
          <div
            className="flex justify-end opacity-0 group-hover:opacity-100 transition-opacity"
            style={{ color: "var(--muted)" }}
          >
            <Icon name="chevron-right" size={14} />
          </div>
        </button>
      ))}
    </div>
  );
}

function Cards({ rows, openDetail }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
      {rows.map((r, i) => (
        <button
          key={r.id}
          onClick={() => openDetail(r.id)}
          className="group text-left rounded-xl transition-all hover:-translate-y-0.5 hover:shadow-lg overflow-hidden flex flex-col"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          {/* Waveform banner — full bleed, fixed ratio */}
          <div
            className="relative flex items-center justify-center"
            style={{
              height: 96,
              background: "color-mix(in srgb, var(--accent) 5%, var(--surface-2))",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <div className="absolute inset-0 flex items-center px-5">
              <MiniWave seed={i * 3} height={56} bars={64} fillMode />
            </div>
            <div
              className="absolute left-4 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full flex items-center justify-center transition-transform group-hover:scale-110"
              style={{
                background: "var(--accent)",
                color: "var(--accent-fg)",
                boxShadow: "0 4px 12px -2px color-mix(in srgb, var(--accent) 50%, transparent)",
              }}
            >
              <Icon name="play" size={12} strokeWidth={2.5} style={{ marginLeft: 1 }} />
            </div>
            <div className="absolute right-3 bottom-3 font-mono text-[10.5px] tabular-nums px-1.5 py-0.5 rounded"
              style={{ background: "color-mix(in srgb, var(--bg) 70%, transparent)", color: "var(--fg)", backdropFilter: "blur(4px)" }}>
              {r.duration}
            </div>
          </div>

          <div className="p-4 flex flex-col gap-2 flex-1">
            <div className="flex items-center gap-2">
              <StatusBadge status={r.status} />
              <span className="ml-auto text-[10.5px] font-mono" style={{ color: "var(--muted)" }}>{r.lang}</span>
            </div>
            <div className="font-medium text-[14px] truncate" style={{ color: "var(--fg)" }}>{r.title}</div>
            <div className="mt-auto flex items-center gap-2 text-[11px]" style={{ color: "var(--muted)" }}>
              <span>{r.words.toLocaleString()} words</span>
              {r.speakers > 0 && <><span>·</span><span>{r.speakers} speaker{r.speakers > 1 ? "s" : ""}</span></>}
              <span className="ml-auto">{r.created}</span>
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

Object.assign(window, { Library });
