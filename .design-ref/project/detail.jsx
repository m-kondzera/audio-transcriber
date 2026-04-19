// Detail page — redesigned with a BIG summary hero, tabs, new Export placement.

function Detail({ onBack, summaryMode, setSummaryMode }) {
  const t = ACTIVE_TRANSCRIPT;
  const [tab, setTab] = React.useState("summary"); // summary | transcript | chapters | highlights
  const [exportOpen, setExportOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [currentTime, setCurrentTime] = React.useState(58);

  React.useEffect(() => {
    if (!playing) return;
    const iv = setInterval(() => setCurrentTime(c => Math.min(c + 1, t.durationSec)), 1000);
    return () => clearInterval(iv);
  }, [playing, t.durationSec]);

  return (
    <div className="flex flex-1 flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b px-6"
        style={{ borderColor: "var(--overlay-1)", background: "color-mix(in srgb, var(--background) 70%, transparent)", backdropFilter: "blur(16px)" }}>
        <button onClick={onBack}
          className="flex h-8 w-8 items-center justify-center rounded-lg transition"
          style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--muted)" }}
          onMouseEnter={(e) => { e.currentTarget.style.background = "var(--overlay-2)"; e.currentTarget.style.color = "var(--foreground)"; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = "var(--overlay-1)"; e.currentTarget.style.color = "var(--muted)"; }}>
          <Icon name="arrowLeft" size={15} />
        </button>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 min-w-0">
            <div className="font-semibold tracking-tight text-[15px] truncate">{t.title}</div>
            <button className="text-[var(--muted-2)] hover:text-[var(--foreground)] shrink-0"><Icon name="pencil" size={12} /></button>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-medium tracking-wide uppercase mt-0.5" style={{ color: "var(--muted-2)" }}>
            <span>{t.language}</span><span>·</span>
            <span className="mono px-1.5 py-0.5 rounded" style={{ background: "var(--overlay-1)" }}>{formatDuration(t.durationSec)}</span>
            <span>·</span>
            <span>{t.speakers.length} speakers</span>
            <span>·</span>
            <span className="px-1.5 py-0.5 rounded" style={{ background: "var(--overlay-1)", color: "var(--info)" }}>Diarized</span>
            <span>·</span>
            <span className="mono" style={{ color: "var(--muted-2)" }}>{t.asrModel}</span>
          </div>
        </div>

        {/* Primary actions — Export is FIRST class and prominent */}
        <div className="flex items-center gap-2 relative">
          <button onClick={() => setExportOpen(!exportOpen)}
            className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[13px] font-semibold transition"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--foreground)" }}
            onMouseEnter={(e) => e.currentTarget.style.borderColor = "var(--accent)"}
            onMouseLeave={(e) => e.currentTarget.style.borderColor = "var(--overlay-2)"}>
            <Icon name="download" size={14} />
            Export
            <Icon name="chevronDown" size={12} />
          </button>

          {exportOpen && <ExportModal onClose={() => setExportOpen(false)} />}

          <button onClick={() => setMoreOpen(!moreOpen)}
            className="inline-flex items-center justify-center rounded-lg h-9 w-9 transition"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--muted)" }}>
            <Icon name="more" size={15} />
          </button>
          {moreOpen && (
            <div className="absolute right-0 top-full mt-1 z-30 rounded-xl overflow-hidden w-56"
              style={{ background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 20px 50px -10px rgba(0,0,0,0.6)" }}
              onMouseLeave={() => setMoreOpen(false)}>
              {[
                { icon: "folder", label: "Move to folder" },
                { icon: "pencil", label: "Rename" },
                { icon: "copy", label: "Copy full text" },
                { icon: "share", label: "Copy share link" },
                { icon: "layers", label: "Regenerate insights" },
                { divider: true },
                { icon: "trash", label: "Delete transcript", danger: true },
              ].map((a, i) => a.divider ? <div key={i} className="hr-dim my-1" /> : (
                <button key={i} className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-left transition"
                  style={{ color: a.danger ? "var(--danger)" : "var(--foreground)" }}
                  onMouseEnter={(e) => e.currentTarget.style.background = "var(--overlay-1)"}
                  onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}>
                  <Icon name={a.icon} size={13} className={a.danger ? "" : "text-[var(--muted)]"} />
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Sticky player bar — compact, under the header */}
      <div className="sticky z-10 px-6 py-3"
        style={{ top: 64, background: "color-mix(in srgb, var(--background) 85%, transparent)", backdropFilter: "blur(12px)", borderBottom: "1px solid var(--overlay-1)" }}>
        <PlayerBar t={t} playing={playing} setPlaying={setPlaying} currentTime={currentTime} setCurrentTime={setCurrentTime} />
      </div>

      {/* Tab rail */}
      <div className="px-6 pt-6 border-b" style={{ borderColor: "var(--overlay-1)" }}>
        <div className="flex items-center gap-7 text-[13px] font-semibold">
          {[
            { id: "summary", label: "Summary", count: null },
            { id: "transcript", label: "Transcript", count: `${t.segments.length}` },
            { id: "chapters", label: "Chapters", count: `${t.chapters.length}` },
            { id: "highlights", label: "Highlights", count: `${t.highlights.length}` },
          ].map(o => (
            <button key={o.id} onClick={() => setTab(o.id)} className={`tab-underline pb-2.5 ${tab === o.id ? "is-active" : ""}`}>
              {o.label}
              {o.count && <span className="ml-1.5 text-[11px] font-medium" style={{ color: "var(--muted-2)" }}>{o.count}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <section className="flex-1 px-6 py-8 pb-24">
        {tab === "summary" && <SummaryView t={t} mode={summaryMode} setMode={setSummaryMode} onJump={(sec) => { setCurrentTime(sec); setTab("transcript"); }} />}
        {tab === "transcript" && <TranscriptView t={t} currentTime={currentTime} onSeek={(sec) => { setCurrentTime(sec); setPlaying(true); }} />}
        {tab === "chapters" && <ChaptersView t={t} onJump={(sec) => { setCurrentTime(sec); setTab("transcript"); setPlaying(true); }} currentTime={currentTime} />}
        {tab === "highlights" && <HighlightsView t={t} onJump={(sec) => { setCurrentTime(sec); setTab("transcript"); setPlaying(true); }} />}
      </section>
    </div>
  );
}

function PlayerBar({ t, playing, setPlaying, currentTime, setCurrentTime }) {
  const ratio = currentTime / t.durationSec;
  const bars = waveSeed(t.id, 180);
  const waveRef = React.useRef(null);

  const onWaveClick = (e) => {
    const r = waveRef.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    setCurrentTime(Math.max(0, Math.min(1, x)) * t.durationSec);
  };

  return (
    <div className="flex items-center gap-4">
      <button onClick={() => setCurrentTime(Math.max(0, currentTime - 15))}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition"
        style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--muted)" }}
        onMouseEnter={(e) => e.currentTarget.style.color = "var(--foreground)"}
        onMouseLeave={(e) => e.currentTarget.style.color = "var(--muted)"}>
        <Icon name="rewind" size={14} />
      </button>

      <button onClick={() => setPlaying(!playing)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full btn-accent">
        {playing ? <Icon name="pause" size={16} /> : <Icon name="play" size={16} />}
      </button>

      <button onClick={() => setCurrentTime(Math.min(t.durationSec, currentTime + 15))}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition"
        style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--muted)" }}
        onMouseEnter={(e) => e.currentTarget.style.color = "var(--foreground)"}
        onMouseLeave={(e) => e.currentTarget.style.color = "var(--muted)"}>
        <Icon name="forward" size={14} />
      </button>

      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
        <div ref={waveRef} onClick={onWaveClick}
          className="wave-bars cursor-pointer"
          style={{ height: 36 }}>
          {bars.map((v, i) => (
            <span key={i} className={(i / bars.length) <= ratio ? "played" : ""} style={{ height: `${Math.max(15, v*100)}%` }} />
          ))}
        </div>
        <div className="flex items-center justify-between text-[10px] mono tabular-nums" style={{ color: "var(--muted-2)" }}>
          <span>{formatDuration(currentTime)}</span>
          <span className="text-[var(--muted)] font-semibold">{formatDuration(t.durationSec - currentTime)} remaining</span>
          <span>{formatDuration(t.durationSec)}</span>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button className="rounded-lg px-2 py-1 text-[11px] mono font-bold" style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--muted)" }}>1.0×</button>
      </div>
    </div>
  );
}

// --- SUMMARY VIEW (the big one) ---
function SummaryView({ t, mode = "outline", setMode, onJump }) {
  const s = t.summary;
  const [sub, setSub] = React.useState("overview"); // overview | actions | questions
  const [regen, setRegen] = React.useState(false);

  return (
    <div className="mx-auto max-w-[1100px]">
      {/* Toolbar */}
      <div className="mb-6 flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-0.5 rounded-lg p-0.5" style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
          {[
            { v: "overview", label: "Overview", icon: "book" },
            { v: "actions", label: "Actions", icon: "check", count: s.actions.filter(a => !a.done).length },
            { v: "questions", label: "Q&A", icon: "quote", count: s.questions.length },
          ].map(o => (
            <button key={o.v} onClick={() => setSub(o.v)}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium transition"
              style={{
                background: sub === o.v ? "var(--surface)" : "transparent",
                color: sub === o.v ? "var(--foreground)" : "var(--muted)",
                boxShadow: sub === o.v ? "0 1px 0 rgba(255,255,255,0.05) inset, 0 2px 8px rgba(0,0,0,0.3)" : "none",
              }}>
              <Icon name={o.icon} size={13} />
              {o.label}
              {o.count ? <span className="mono text-[10px] font-bold px-1 rounded" style={{ background: sub === o.v ? "var(--overlay-1)" : "transparent", color: "var(--muted-2)" }}>{o.count}</span> : null}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => setRegen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--muted)" }}
            onMouseEnter={(e) => e.currentTarget.style.color = "var(--foreground)"}
            onMouseLeave={(e) => e.currentTarget.style.color = "var(--muted)"}>
            <Icon name="layers" size={12} />
            Regenerate
          </button>
          <button className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", color: "var(--muted)" }}>
            <Icon name="copy" size={12} />
            Copy summary
          </button>
        </div>
      </div>

      {sub === "overview" && (
        <div className="grid gap-8" style={{ gridTemplateColumns: "minmax(0, 1fr) 300px" }}>
          <div className="min-w-0">
            {/* TL;DR */}
            <div className="mb-10">
              <SectionLabel icon="sparkles" label="TL;DR" time="~45s read" />
              <p className="prose-summary mt-3">{s.tldr}</p>
            </div>

            {/* Key points */}
            <div>
              <SectionLabel icon="hash" label={`Key points · ${s.keyPoints.length}`} />
              <div className="mt-3 flex flex-col gap-3">
                {s.keyPoints.map((kp, i) => (
                  <KeyPointCard key={i} point={kp} index={i} onJump={onJump} />
                ))}
              </div>
            </div>
          </div>

          {/* Side rail — meta & quotes */}
          <div className="sticky top-[180px] self-start flex flex-col gap-4" style={{ maxHeight: "calc(100vh - 200px)" }}>
            <div className="rounded-xl p-4" style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
              <div className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: "var(--muted-2)" }}>At a glance</div>
              <dl className="mt-3 flex flex-col gap-2.5 text-[12px]">
                <MetaRow k="Duration" v={formatDuration(t.durationSec)} mono />
                <MetaRow k="Words" v="6,980" mono />
                <MetaRow k="Speakers" v={String(t.speakers.length)} />
                <MetaRow k="Language" v="English (en-US)" />
                <MetaRow k="Chapters" v={String(t.chapters.length)} />
                <MetaRow k="Reading time" v="~24 min" />
              </dl>
            </div>

            <div className="rounded-xl p-4" style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
              <div className="text-[10px] uppercase tracking-wider font-semibold flex items-center justify-between" style={{ color: "var(--muted-2)" }}>
                <span>Pull quotes</span>
                <button className="hover:text-[var(--foreground)]"><Icon name="layers" size={11} /></button>
              </div>
              <div className="mt-3 flex flex-col gap-3">
                {t.highlights.slice(0, 3).map((h, i) => (
                  <button key={i} onClick={() => onJump(h.start)}
                    className="text-left rounded-lg p-2.5 transition"
                    style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
                    onMouseEnter={(e) => e.currentTarget.style.borderColor = "var(--accent)"}
                    onMouseLeave={(e) => e.currentTarget.style.borderColor = "var(--border)"}>
                    <p className="text-[12.5px] leading-relaxed italic" style={{ color: "var(--foreground)" }}>
                      <span style={{ color: "var(--accent)" }}>“</span>{h.text}<span style={{ color: "var(--accent)" }}>”</span>
                    </p>
                    <div className="mt-1.5 text-[10px] mono font-semibold" style={{ color: "var(--muted-2)" }}>{formatDuration(h.start)}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl p-4" style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
              <div className="text-[10px] uppercase tracking-wider font-semibold" style={{ color: "var(--muted-2)" }}>Speakers</div>
              <div className="mt-3 flex flex-col gap-2">
                {t.speakers.map((sp) => (
                  <div key={sp.id} className="flex items-center gap-2 text-[12px]">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: sp.color }} />
                    <span className="font-semibold">{sp.label}</span>
                    <span className="ml-auto mono text-[10.5px]" style={{ color: "var(--muted-2)" }}>{sp.id === "HOST" ? "47%" : "53%"}</span>
                  </div>
                ))}
              </div>
              <button className="mt-3 w-full text-[11px] font-medium py-1.5 rounded transition"
                style={{ color: "var(--accent)", background: "rgba(0,226,142,0.08)" }}>
                Rename speakers
              </button>
            </div>
          </div>
        </div>
      )}

      {sub === "actions" && <ActionsSection actions={s.actions} />}
      {sub === "questions" && <QuestionsSection questions={s.questions} />}
    </div>
  );
}

function SectionLabel({ icon, label, time }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-6 w-6 items-center justify-center rounded-md" style={{ background: "rgba(0,226,142,0.1)", color: "var(--accent)" }}>
        <Icon name={icon} size={12} />
      </div>
      <h2 className="text-[12px] font-bold uppercase tracking-[0.15em]" style={{ color: "var(--foreground)" }}>{label}</h2>
      <div className="h-px flex-1" style={{ background: "var(--border)" }} />
      {time && <span className="text-[10.5px] mono" style={{ color: "var(--muted-2)" }}>{time}</span>}
    </div>
  );
}

function KeyPointCard({ point, index, onJump }) {
  const [open, setOpen] = React.useState(true);
  return (
    <div className="rounded-xl overflow-hidden transition"
      style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-start gap-4 p-4 text-left">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md mono text-[12px] font-bold"
          style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--accent)" }}>
          {String(index + 1).padStart(2, "0")}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <h3 className="text-[15px] font-semibold leading-tight">{point.title}</h3>
          </div>
          {open && <p className="mt-2 text-[13.5px] leading-relaxed" style={{ color: "var(--muted)" }}>{point.detail}</p>}
        </div>
        <button onClick={(e) => { e.stopPropagation(); onJump(point.time); }}
          className="shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-1 mono text-[11px] font-semibold transition"
          style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--accent)" }}>
          <Icon name="play" size={10} />
          {formatDuration(point.time)}
        </button>
      </button>
    </div>
  );
}

function ActionsSection({ actions }) {
  const [items, setItems] = React.useState(actions);
  const toggle = (i) => setItems(items.map((a, idx) => idx === i ? { ...a, done: !a.done } : a));
  return (
    <div className="max-w-3xl">
      <SectionLabel icon="check" label={`Action items · ${items.filter(a => !a.done).length} open`} />
      <div className="mt-4 flex flex-col gap-2">
        {items.map((a, i) => (
          <label key={i} className="flex items-start gap-3 rounded-lg p-3 cursor-pointer transition"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)", opacity: a.done ? 0.5 : 1 }}>
            <input type="checkbox" checked={a.done} onChange={() => toggle(i)} className="mt-0.5" />
            <span className="text-[14px]" style={{ textDecoration: a.done ? "line-through" : "none" }}>{a.text}</span>
          </label>
        ))}
      </div>
      <button className="mt-4 btn-ghost inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium">
        <Icon name="plus" size={12} /> Add action item
      </button>
    </div>
  );
}

function QuestionsSection({ questions }) {
  return (
    <div className="max-w-3xl">
      <SectionLabel icon="quote" label={`Core questions addressed · ${questions.length}`} />
      <ol className="mt-4 flex flex-col gap-2">
        {questions.map((q, i) => (
          <li key={i} className="flex gap-3 rounded-lg p-3.5"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
            <span className="mono text-[12px] font-bold shrink-0" style={{ color: "var(--accent)" }}>Q{i + 1}</span>
            <span className="text-[14.5px] leading-relaxed">{q}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function MetaRow({ k, v, mono }) {
  return (
    <div className="flex items-center justify-between">
      <dt style={{ color: "var(--muted-2)" }}>{k}</dt>
      <dd className={`font-semibold ${mono ? "mono tabular-nums" : ""}`}>{v}</dd>
    </div>
  );
}

// --- TRANSCRIPT VIEW ---
function TranscriptView({ t, currentTime, onSeek }) {
  const activeIdx = t.segments.findIndex(s => currentTime >= s.start && currentTime <= s.end + 0.1);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center gap-3 mb-6">
        <div className="flex items-center gap-1 rounded-lg p-0.5 text-[11px]" style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
          <button className="rounded-md px-2.5 py-1 font-medium" style={{ background: "var(--surface)", color: "var(--foreground)" }}>With speakers</button>
          <button className="rounded-md px-2.5 py-1" style={{ color: "var(--muted)" }}>Paragraphs</button>
        </div>
        <label className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
          <input type="checkbox" defaultChecked /> Timestamps
        </label>
        <label className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--muted)" }}>
          <input type="checkbox" /> Auto-scroll
        </label>
      </div>

      <ol className="flex flex-col gap-1">
        {t.segments.map((seg, i) => {
          const sp = t.speakers.find(s => s.id === seg.speaker);
          const active = i === activeIdx;
          return (
            <li key={i}
              onClick={() => onSeek(seg.start)}
              className={`seg-row flex gap-4 rounded-lg border px-3 py-3 cursor-pointer ${active ? "active" : ""}`}
              style={{ borderColor: active ? "rgba(0,226,142,0.4)" : "transparent" }}>
              <span className={`shrink-0 mono text-[11px] tabular-nums pt-1 ${active ? "text-[var(--accent)]" : ""}`} style={{ color: active ? "var(--accent)" : "var(--muted-2)" }}>
                {formatDuration(seg.start)}
              </span>
              <div className="min-w-0 flex-1">
                <span className="mb-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                  style={{ background: `${sp.color}22`, color: sp.color }}>
                  {sp.label}
                </span>
                <p className="text-[15px] leading-relaxed">{seg.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// --- CHAPTERS VIEW ---
function ChaptersView({ t, onJump, currentTime }) {
  return (
    <div className="mx-auto max-w-4xl">
      <SectionLabel icon="list2" label={`${t.chapters.length} chapters`} />
      <div className="mt-4 flex flex-col gap-2">
        {t.chapters.map((ch, i) => {
          const active = currentTime >= ch.start && currentTime < ch.end;
          const dur = ch.end - ch.start;
          return (
            <button key={i} onClick={() => onJump(ch.start)}
              className="group flex items-center gap-4 rounded-xl p-4 text-left transition"
              style={{
                background: active ? "rgba(0,226,142,0.06)" : "var(--overlay-1)",
                border: `1px solid ${active ? "rgba(0,226,142,0.4)" : "var(--overlay-2)"}`,
              }}>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg mono text-[13px] font-bold"
                style={{ background: "var(--surface)", border: "1px solid var(--border)", color: active ? "var(--accent)" : "var(--muted)" }}>
                {String(i + 1).padStart(2, "0")}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[14px] font-semibold">{ch.title}</div>
                <div className="text-[11px] mono mt-0.5" style={{ color: "var(--muted-2)" }}>
                  {formatDuration(ch.start)}–{formatDuration(ch.end)} · {formatDuration(dur)}
                </div>
              </div>
              <Icon name="play" size={14} className={active ? "text-[var(--accent)]" : "text-[var(--muted-2)] group-hover:text-[var(--foreground)]"} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

// --- HIGHLIGHTS VIEW ---
function HighlightsView({ t, onJump }) {
  return (
    <div className="mx-auto max-w-3xl">
      <SectionLabel icon="quote" label={`${t.highlights.length} highlights`} />
      <div className="mt-4 flex flex-col gap-3">
        {t.highlights.map((h, i) => (
          <button key={i} onClick={() => onJump(h.start)}
            className="text-left rounded-xl p-5 transition"
            style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
            <p className="text-[18px] leading-relaxed font-medium italic" style={{ color: "var(--foreground)" }}>
              <span style={{ color: "var(--accent)", fontSize: 24 }}>“</span>
              {h.text}
              <span style={{ color: "var(--accent)", fontSize: 24 }}>”</span>
            </p>
            <div className="mt-3 flex items-center gap-2 text-[11px] mono font-semibold" style={{ color: "var(--muted-2)" }}>
              <Icon name="play" size={11} className="text-[var(--accent)]" />
              {formatDuration(h.start)}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

// --- EXPORT MODAL (new placement) ---
function ExportModal({ onClose }) {
  const [format, setFormat] = React.useState("srt");
  const [opts, setOpts] = React.useState({
    timestamps: true,
    speakers: true,
    chapters: true,
    summary: false,
    highlights: false,
    maxLine: 42,
  });

  const FORMATS = [
    { f: "txt", label: "Plain text", desc: "Flowing prose, optional speakers", ext: "TXT" },
    { f: "srt", label: "SubRip", desc: "Subtitles for video editors", ext: "SRT" },
    { f: "vtt", label: "Web VTT", desc: "HTML5 <track> captions", ext: "VTT" },
    { f: "json", label: "JSON", desc: "Full structured data", ext: "JSON" },
    { f: "docx", label: "Word", desc: "Transcript + summary, formatted", ext: "DOCX" },
    { f: "pdf", label: "PDF", desc: "Print-ready summary report", ext: "PDF" },
  ];

  return (
    <div onClick={onClose} className="fixed inset-0 z-40 flex items-start justify-center p-8" style={{ background: "rgba(0,0,0,0.5)", backdropFilter: "blur(4px)" }}>
      <div onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl overflow-hidden mt-16"
        style={{ background: "var(--surface)", border: "1px solid var(--border-strong)", boxShadow: "0 30px 80px -10px rgba(0,0,0,0.8)" }}>
        <div className="flex items-center justify-between px-6 py-4 border-b" style={{ borderColor: "var(--border)" }}>
          <div>
            <h2 className="text-[16px] font-bold">Export transcript</h2>
            <p className="text-[11px] mt-0.5" style={{ color: "var(--muted-2)" }}>{ACTIVE_TRANSCRIPT.title}</p>
          </div>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg transition"
            style={{ color: "var(--muted)" }}
            onMouseEnter={(e) => { e.currentTarget.style.background = "var(--overlay-1)"; e.currentTarget.style.color = "var(--foreground)"; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "var(--muted)"; }}>
            <Icon name="x" size={15} />
          </button>
        </div>

        <div className="grid" style={{ gridTemplateColumns: "220px 1fr" }}>
          {/* Format list */}
          <div className="p-3 border-r" style={{ borderColor: "var(--border)", background: "var(--overlay-3)" }}>
            {FORMATS.map(o => (
              <button key={o.f} onClick={() => setFormat(o.f)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition"
                style={{
                  background: format === o.f ? "rgba(0,226,142,0.1)" : "transparent",
                  color: format === o.f ? "var(--foreground)" : "var(--muted)",
                }}
                onMouseEnter={(e) => format !== o.f && (e.currentTarget.style.background = "var(--overlay-1)")}
                onMouseLeave={(e) => format !== o.f && (e.currentTarget.style.background = "transparent")}>
                <span className="mono text-[9px] font-bold rounded px-1.5 py-0.5"
                  style={{ background: format === o.f ? "var(--accent)" : "var(--overlay-1)", color: format === o.f ? "var(--accent-foreground)" : "var(--muted)" }}>
                  {o.ext}
                </span>
                <div>
                  <div className="text-[13px] font-semibold">{o.label}</div>
                  <div className="text-[10px]" style={{ color: "var(--muted-2)" }}>{o.desc}</div>
                </div>
              </button>
            ))}
          </div>

          {/* Options + preview */}
          <div className="p-5">
            <div className="text-[10px] uppercase tracking-wider font-bold mb-3" style={{ color: "var(--muted-2)" }}>Options</div>
            <div className="grid grid-cols-2 gap-2 mb-5">
              {[
                { k: "timestamps", l: "Timestamps" },
                { k: "speakers", l: "Speaker labels" },
                { k: "chapters", l: "Chapter markers" },
                { k: "summary", l: "Include summary" },
                { k: "highlights", l: "Include highlights" },
              ].map(o => (
                <label key={o.k} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[12.5px] cursor-pointer"
                  style={{ background: "var(--overlay-1)", border: "1px solid var(--overlay-2)" }}>
                  <input type="checkbox" checked={opts[o.k]} onChange={(e) => setOpts({ ...opts, [o.k]: e.target.checked })} />
                  {o.l}
                </label>
              ))}
            </div>

            <div className="text-[10px] uppercase tracking-wider font-bold mb-2" style={{ color: "var(--muted-2)" }}>Preview</div>
            <pre className="rounded-lg p-3 mono text-[11px] leading-relaxed overflow-auto"
              style={{ background: "#0a0a0d", border: "1px solid var(--border)", color: "var(--muted)", maxHeight: 140 }}>
{format === "srt" ? `1
00:00:00,000 --> 00:00:14,000
[HOST] Dr. Shah, thanks for making time. I want
to start with something you said in your last
paper — that we've been thinking about REM sleep
wrong for forty years.

2
00:00:14,000 --> 00:00:58,000
[DR. SHAH] Thanks for having me. The short version
is: we named REM 'rapid eye movement' because that
was the first thing we could measure…` :
format === "vtt" ? `WEBVTT

00:00:00.000 --> 00:00:14.000
<v HOST>Dr. Shah, thanks for making time…

00:00:14.000 --> 00:00:58.000
<v DR. SHAH>Thanks for having me…` :
format === "txt" ? `[00:00] HOST: Dr. Shah, thanks for making time.
I want to start with something you said in your
last paper — that we've been thinking about REM
sleep wrong for forty years.

[00:14] DR. SHAH: Thanks for having me…` :
format === "json" ? `{
  "id": "tx_02",
  "title": "Interview — Dr. Priya Shah…",
  "language": "en",
  "duration_sec": 2913,
  "segments": [
    { "start": 0, "end": 14, "speaker": "HOST",
      "text": "Dr. Shah, thanks for making time…" }
  ]
}` :
format === "docx" ? `Interview — Dr. Priya Shah on Sleep Architecture
─────────────────────────────────────────────
TL;DR  Dr. Priya Shah argues that framing REM as
the 'dreaming' stage has held neuroscience back…

CHAPTER 1 — Cold open & setup  [00:00]
HOST  Dr. Shah, thanks for making time…` :
`Scribe Transcript Report
Interview — Dr. Priya Shah on Sleep Architecture
─────────────────────────────────────────────

Summary
Dr. Priya Shah argues that framing REM as the
'dreaming' stage has held neuroscience back…`}
            </pre>
          </div>
        </div>

        <div className="flex items-center gap-3 px-6 py-4 border-t" style={{ borderColor: "var(--border)" }}>
          <span className="text-[11px] mono" style={{ color: "var(--muted-2)" }}>transcript-{format === "docx" || format === "pdf" ? format : format}.{format}</span>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={onClose} className="btn-ghost rounded-lg px-4 py-2 text-[12.5px] font-semibold">Cancel</button>
            <button onClick={onClose} className="btn-accent rounded-lg px-5 py-2 text-[13px] font-bold inline-flex items-center gap-2">
              <Icon name="download" size={13} />
              Download .{format}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { Detail });
