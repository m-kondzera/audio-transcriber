// Transcript tab — with translation panel + per-segment translate + export
function Transcript({ d }) {
  const [view, setView] = React.useState("original"); // original | translated | sidebyside
  const [query, setQuery] = React.useState("");

  const fmt = (s) => {
    const m = Math.floor(s / 60), ss = Math.floor(s % 60);
    return `${m}:${ss.toString().padStart(2, "0")}`;
  };

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div
          className="inline-flex p-0.5 rounded-lg"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          {[
            { id: "original", label: "Original", sub: "RU" },
            { id: "translated", label: "Translation", sub: "EN" },
            { id: "sidebyside", label: "Side-by-side", sub: "RU · EN" },
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setView(t.id)}
              className="h-8 px-3 rounded-md text-[12.5px] font-medium transition-all flex items-center gap-1.5"
              style={{
                background: view === t.id ? "var(--surface-2)" : "transparent",
                color: view === t.id ? "var(--fg)" : "var(--muted)",
              }}
            >
              {t.label}
              <span className="font-mono text-[9.5px] px-1 py-0.5 rounded"
                style={{ background: view === t.id ? "color-mix(in srgb, var(--accent) 15%, transparent)" : "transparent", color: view === t.id ? "var(--accent)" : "var(--muted)" }}>
                {t.sub}
              </span>
            </button>
          ))}
        </div>

        <div className="flex-1" />

        <div
          className="flex items-center gap-2 h-8 px-3 rounded-lg w-[220px]"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <Icon name="search" size={13} style={{ color: "var(--muted)" }} />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search transcript…"
            className="flex-1 min-w-0 bg-transparent outline-none text-[12.5px]"
            style={{ color: "var(--fg)" }}
          />
        </div>
      </div>

      {/* Translation banner if translated mode */}
      {(view === "translated" || view === "sidebyside") && (
        <div
          className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg text-[11.5px]"
          style={{
            background: "color-mix(in srgb, var(--lilac) 8%, var(--surface))",
            border: "1px solid color-mix(in srgb, var(--lilac) 25%, var(--border))",
            color: "var(--muted)",
          }}
        >
          <Icon name="languages" size={12} style={{ color: "var(--lilac)" }} />
          <span>
            Machine translated RU → EN · <span style={{ color: "var(--fg)" }}>DeepL</span>
          </span>
          <span className="flex-1" />
          <button className="font-semibold hover:underline" style={{ color: "var(--lilac)" }}>Retranslate</button>
        </div>
      )}

      {/* Segments */}
      <div className="space-y-1">
        {d.transcript
          .filter(seg => !query || seg.text.toLowerCase().includes(query.toLowerCase()))
          .map(seg => {
            const en = d.transcriptEn.find(e => e.id === seg.id);
            return (
              <Segment key={seg.id} seg={seg} en={en} view={view} fmt={fmt} />
            );
          })}
      </div>
    </div>
  );
}

function Segment({ seg, en, view, fmt }) {
  return (
    <div
      className="group flex gap-3 p-3 rounded-lg transition-colors hover:bg-[var(--surface)]"
    >
      <button
        className="shrink-0 font-mono text-[10.5px] tabular-nums h-6 px-2 flex items-center gap-1 rounded self-start transition-colors"
        style={{
          background: "var(--surface-2)",
          color: "var(--accent)",
        }}
      >
        <Icon name="play" size={9} />
        {fmt(seg.t)}
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-0.5">
          <span className="text-[10.5px] font-mono font-semibold" style={{ color: "var(--muted)" }}>{seg.speaker}</span>
        </div>
        {view === "original" && (
          <p className="text-[14px] leading-[1.65]" style={{ color: "var(--fg)" }}>{seg.text}</p>
        )}
        {view === "translated" && (
          <p className="text-[14px] leading-[1.65]" style={{ color: "var(--fg)" }}>{en?.text}</p>
        )}
        {view === "sidebyside" && (
          <div className="grid grid-cols-2 gap-4">
            <p className="text-[13px] leading-[1.6]" style={{ color: "var(--fg)" }}>{seg.text}</p>
            <p className="text-[13px] leading-[1.6] italic" style={{ color: "var(--muted)" }}>{en?.text}</p>
          </div>
        )}
      </div>
      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
        <button className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)]" style={{ color: "var(--muted)" }} title="Copy">
          <Icon name="copy" size={11} />
        </button>
        <button className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)]" style={{ color: "var(--muted)" }} title="Comment">
          <Icon name="message-square" size={11} />
        </button>
      </div>
    </div>
  );
}

Object.assign(window, { Transcript });
