// Player bar with waveform + corrected label positions
const { useState: useStatePlayer, useEffect: useEffectPlayer, useRef: useRefPlayer } = React;

function Player({ title, lang, model, duration, durationSec }) {
  const [playing, setPlaying] = useStatePlayer(false);
  const [cur, setCur] = useStatePlayer(0);
  const [speed, setSpeed] = useStatePlayer(1);
  const timerRef = useRefPlayer(null);

  useEffectPlayer(() => {
    if (!playing) return;
    timerRef.current = setInterval(() => {
      setCur(c => {
        const n = c + 0.25 * speed;
        if (n >= durationSec) { setPlaying(false); return durationSec; }
        return n;
      });
    }, 250);
    return () => clearInterval(timerRef.current);
  }, [playing, speed, durationSec]);

  const pct = cur / durationSec;
  const fmt = (s) => {
    const m = Math.floor(s / 60), ss = Math.floor(s % 60);
    return `${m}:${ss.toString().padStart(2, "0")}`;
  };

  return (
    <div
      className="px-6 pt-4 pb-3"
      style={{
        background: "var(--surface)",
        borderBottom: "1px solid var(--border)",
      }}
    >
      {/* Row 1: title + meta + actions */}
      <div className="flex items-center gap-3 mb-3">
        <button
          className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
        ><Icon name="arrow-left" size={15} /></button>
        <div className="min-w-0">
          <div className="font-serif text-[19px] leading-tight truncate" style={{ color: "var(--fg)" }}>{title}</div>
          <div className="flex items-center gap-2.5 mt-0.5 text-[11px]" style={{ color: "var(--muted)" }}>
            <span className="font-mono">{lang}</span>
            <Dot />
            <span className="font-mono tabular-nums">{duration}</span>
            <Dot />
            <span className="font-mono truncate max-w-[260px]" title={model}>
              <Icon name="cpu" size={10} style={{ marginRight: 4, marginBottom: -1 }} />
              {model}
            </span>
          </div>
        </div>
        <div className="flex-1" />
        <ExportMenu />
        <ActionBtn icon="folder-input" label="Move" />
        <OverflowMenu />
      </div>

      {/* Row 2: player controls + waveform */}
      <div className="flex items-center gap-3">
        {/* Transport cluster */}
        <div className="flex items-center gap-1 shrink-0">
          <TransportBtn icon="rotate-ccw" onClick={() => setCur(c => Math.max(0, c - 10))} title="Back 10s" />
          <button
            onClick={() => setPlaying(p => !p)}
            className="h-11 w-11 flex items-center justify-center rounded-full transition-all hover:scale-105 active:scale-95"
            style={{
              background: "var(--accent)",
              color: "var(--accent-fg)",
              boxShadow: "0 1px 0 rgba(255,255,255,0.2) inset, 0 6px 16px -6px color-mix(in srgb, var(--accent) 60%, transparent)",
            }}
            aria-label={playing ? "Pause" : "Play"}
          >
            <Icon name={playing ? "pause" : "play"} size={16} strokeWidth={2.5} style={{ marginLeft: playing ? 0 : 2 }} />
          </button>
          <TransportBtn icon="rotate-cw" onClick={() => setCur(c => Math.min(durationSec, c + 10))} title="Forward 10s" />
        </div>

        {/* Waveform + timeline */}
        <div className="flex-1 min-w-0">
          <Waveform
            pct={pct}
            onSeek={(p) => setCur(p * durationSec)}
          />
          <div className="flex items-center mt-1.5 font-mono text-[10.5px] tabular-nums"
            style={{ color: "var(--muted)" }}>
            <span>{fmt(cur)}</span>
            <div className="flex-1 text-center">
              <span className="px-2 py-0.5 rounded" style={{ background: "var(--surface-2)" }}>
                {playing && <span className="inline-block h-1.5 w-1.5 rounded-full mr-1.5 pulse-dot" style={{ background: "var(--accent)" }} />}
                {fmt(durationSec - cur)} remaining
              </span>
            </div>
            <span>{fmt(durationSec)}</span>
          </div>
        </div>

        {/* Speed */}
        <div className="shrink-0">
          <SpeedControl value={speed} onChange={setSpeed} />
        </div>
      </div>
    </div>
  );
}

function Dot() { return <span className="h-1 w-1 rounded-full inline-block" style={{ background: "var(--border)" }} />; }

function ExportMenu() {
  const [open, setOpen] = React.useState(false);
  const [incTime, setIncTime] = React.useState(true);
  const [incSpk, setIncSpk] = React.useState(false);
  const [lang, setLang] = React.useState("original"); // original | translation | both
  const items = [
    { id: "txt", label: "Plain text", icon: "file-text", ext: ".txt" },
    { id: "srt", label: "Subtitles", icon: "captions", ext: ".srt" },
    { id: "vtt", label: "WebVTT", icon: "captions", ext: ".vtt" },
    { id: "md", label: "Markdown", icon: "file-code-2", ext: ".md" },
    { id: "pdf", label: "PDF", icon: "file", ext: ".pdf" },
    { id: "docx", label: "Word document", icon: "file-text", ext: ".docx" },
    { id: "json", label: "JSON (raw)", icon: "braces", ext: ".json" },
  ];
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="h-8 flex items-center gap-1.5 rounded-lg text-[12px] font-semibold px-2.5 transition-all"
        style={{
          background: open
            ? "var(--accent)"
            : "color-mix(in srgb, var(--accent) 12%, var(--surface-2))",
          border: open
            ? "1px solid var(--accent)"
            : "1px solid color-mix(in srgb, var(--accent) 35%, var(--border))",
          color: open ? "var(--accent-fg)" : "var(--accent)",
          boxShadow: open
            ? "0 1px 0 color-mix(in srgb, white 25%, transparent) inset, 0 4px 12px -4px color-mix(in srgb, var(--accent) 55%, transparent)"
            : "none",
        }}
      >
        <Icon name="download" size={12} strokeWidth={2.5} />
        Export
        <Icon name="chevron-down" size={11} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div
            className="absolute right-0 top-full mt-1.5 w-[300px] rounded-xl p-1.5 z-40 animate-in"
            style={{ background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 16px 40px rgba(0,0,0,0.4)" }}
          >
            {/* Language */}
            <div className="px-2.5 pt-1.5 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em]" style={{ color: "var(--muted)" }}>
              Content
            </div>
            <div className="flex p-0.5 mx-1 mb-1 rounded-md" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
              {[
                { id: "original", label: "Original", sub: "RU" },
                { id: "translation", label: "Translation", sub: "EN" },
                { id: "both", label: "Both", sub: "" },
              ].map(t => (
                <button
                  key={t.id}
                  onClick={() => setLang(t.id)}
                  className="flex-1 h-7 rounded text-[11px] font-semibold transition-all flex items-center justify-center gap-1"
                  style={{
                    background: lang === t.id ? "var(--surface)" : "transparent",
                    color: lang === t.id ? "var(--fg)" : "var(--muted)",
                  }}
                >
                  {t.label}
                  {t.sub && (
                    <span className="font-mono text-[9px] px-1 py-px rounded" style={{ background: lang === t.id ? "color-mix(in srgb, var(--accent) 15%, transparent)" : "transparent", color: lang === t.id ? "var(--accent)" : "var(--muted)" }}>
                      {t.sub}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Format list */}
            <div className="px-2.5 pt-2 pb-1 text-[9.5px] font-semibold uppercase tracking-[0.12em]" style={{ color: "var(--muted)" }}>
              Format
            </div>
            {items.map(it => (
              <button
                key={it.id}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] hover:bg-[var(--surface-2)] transition-colors"
                style={{ color: "var(--fg)" }}
              >
                <Icon name={it.icon} size={13} style={{ color: "var(--muted)" }} />
                <span>{it.label}</span>
                <span className="ml-auto font-mono text-[10.5px]" style={{ color: "var(--muted)" }}>{it.ext}</span>
              </button>
            ))}

            <div className="h-px my-1.5 mx-2" style={{ background: "var(--border)" }} />

            {/* Options */}
            <label className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px] cursor-pointer rounded hover:bg-[var(--surface-2)]" style={{ color: "var(--muted)" }}>
              <input type="checkbox" checked={incTime} onChange={e => setIncTime(e.target.checked)} className="accent-[var(--accent)]" />
              Include timestamps
            </label>
            <label className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px] cursor-pointer rounded hover:bg-[var(--surface-2)]" style={{ color: "var(--muted)" }}>
              <input type="checkbox" checked={incSpk} onChange={e => setIncSpk(e.target.checked)} className="accent-[var(--accent)]" />
              Include speaker labels
            </label>
          </div>
        </>
      )}
    </div>
  );
}

function OverflowMenu() {
  const [open, setOpen] = React.useState(false);
  const items = [
    { id: "rename", label: "Rename", icon: "pencil" },
    { id: "dup", label: "Duplicate", icon: "copy" },
    { id: "share", label: "Share link", icon: "share-2" },
    { id: "regen", label: "Regenerate summary", icon: "refresh-cw" },
    { id: "del", label: "Delete", icon: "trash-2", danger: true },
  ];
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="h-8 w-8 flex items-center justify-center rounded-lg transition-colors"
        style={{
          background: open ? "var(--surface-2)" : "var(--surface-2)",
          border: "1px solid var(--border)",
          color: "var(--muted)",
        }}
        title="More actions"
      >
        <Icon name="more-horizontal" size={13} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div
            className="absolute right-0 top-full mt-1.5 w-[200px] rounded-xl p-1 z-40 animate-in"
            style={{ background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 16px 40px rgba(0,0,0,0.4)" }}
          >
            {items.map(it => (
              <button
                key={it.id}
                onClick={() => setOpen(false)}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] transition-colors hover:bg-[var(--surface-2)]"
                style={{ color: it.danger ? "var(--danger)" : "var(--fg)" }}
              >
                <Icon name={it.icon} size={13} style={{ color: it.danger ? "var(--danger)" : "var(--muted)" }} />
                {it.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ActionBtn({ icon, label, caret, iconOnly }) {
  return (
    <button
      className="h-8 flex items-center gap-1.5 rounded-lg text-[12px] font-medium transition-colors hover:bg-[var(--surface-2)]"
      style={{
        padding: iconOnly ? 0 : "0 10px",
        width: iconOnly ? 32 : "auto",
        justifyContent: iconOnly ? "center" : "flex-start",
        background: "var(--surface-2)",
        border: "1px solid var(--border)",
        color: "var(--fg)",
      }}
    >
      <Icon name={icon} size={13} style={{ color: "var(--muted)" }} />
      {!iconOnly && label}
      {caret && <Icon name="chevron-down" size={11} style={{ color: "var(--muted)" }} />}
    </button>
  );
}

function TransportBtn({ icon, onClick, title }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="h-9 w-9 flex items-center justify-center rounded-lg transition-colors hover:bg-[var(--surface-2)]"
      style={{ color: "var(--muted)" }}
    >
      <Icon name={icon} size={14} />
    </button>
  );
}

function Waveform({ pct, onSeek }) {
  const ref = useRefPlayer(null);
  const onClick = (e) => {
    const rect = ref.current.getBoundingClientRect();
    const p = (e.clientX - rect.left) / rect.width;
    onSeek(Math.max(0, Math.min(1, p)));
  };
  return (
    <div
      ref={ref}
      onClick={onClick}
      className="relative h-[44px] cursor-pointer group"
    >
      <svg width="100%" height="44" viewBox={`0 0 ${WAVEFORM.length * 3} 44`} preserveAspectRatio="none">
        {WAVEFORM.map((h, i) => {
          const barPct = i / (WAVEFORM.length - 1);
          const hPx = h * 38;
          const klass = barPct <= pct ? "past" : "future";
          return (
            <rect
              key={i}
              x={i * 3}
              y={(44 - hPx) / 2}
              width={1.8}
              height={hPx}
              rx={0.9}
              className={`waveform-bar ${klass}`}
            />
          );
        })}
      </svg>
      {/* Playhead */}
      <div
        className="absolute top-0 bottom-0 pointer-events-none"
        style={{
          left: `${pct * 100}%`,
          width: 2,
          background: "var(--fg)",
          opacity: 0.8,
          boxShadow: "0 0 10px color-mix(in srgb, var(--accent) 60%, transparent)",
        }}
      />
    </div>
  );
}

function SpeedControl({ value, onChange }) {
  const [open, setOpen] = useStatePlayer(false);
  const speeds = [0.75, 1, 1.25, 1.5, 1.75, 2];
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="h-9 px-2.5 rounded-lg text-[12px] font-mono font-semibold tabular-nums flex items-center gap-1 transition-colors"
        style={{
          background: "var(--surface-2)",
          border: "1px solid var(--border)",
          color: "var(--fg)",
        }}
      >
        {value.toFixed(2).replace(/\.?0+$/, "")}×
        <Icon name="chevron-down" size={11} style={{ color: "var(--muted)" }} />
      </button>
      {open && (
        <div
          className="absolute right-0 top-full mt-1 rounded-lg overflow-hidden z-10 animate-in"
          style={{ background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 8px 24px rgba(0,0,0,0.3)" }}
        >
          {speeds.map(s => (
            <button
              key={s}
              onClick={() => { onChange(s); setOpen(false); }}
              className="block w-[72px] text-right px-3 py-1.5 text-[12px] font-mono hover:bg-[var(--surface-2)]"
              style={{ color: s === value ? "var(--accent)" : "var(--fg)" }}
            >{s}×</button>
          ))}
        </div>
      )}
    </div>
  );
}

Object.assign(window, { Player });
