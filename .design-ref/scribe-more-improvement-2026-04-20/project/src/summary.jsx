// Summary tab — expanded with more sections
function Summary({ d }) {
  const [sub, setSub] = React.useState("overview");
  const [translated, setTranslated] = React.useState(false);

  return (
    <div className="flex gap-6">
      {/* Main column */}
      <div className="flex-1 min-w-0">
        {/* Sub-tabs */}
        <div className="flex items-center justify-between mb-5">
          <div
            className="inline-flex p-0.5 rounded-lg"
            style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
          >
            {[
              { id: "overview", label: "Overview", icon: "file-text" },
              { id: "actions", label: "Actions", icon: "check-circle" },
              { id: "qa", label: "Q&A", icon: "message-circle-question" },
              { id: "quotes", label: "Quotes", icon: "quote" },
            ].map(t => (
              <button
                key={t.id}
                onClick={() => setSub(t.id)}
                className="flex items-center gap-1.5 h-8 px-3 rounded-md text-[12.5px] font-medium transition-all"
                style={{
                  background: sub === t.id ? "var(--surface-2)" : "transparent",
                  color: sub === t.id ? "var(--fg)" : "var(--muted)",
                }}
              >
                <Icon name={t.icon} size={12} />
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTranslated(v => !v)}
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[11.5px] font-semibold transition-colors"
              style={{
                background: translated ? "color-mix(in srgb, var(--accent) 14%, transparent)" : "var(--surface)",
                border: "1px solid var(--border)",
                color: translated ? "var(--accent)" : "var(--muted)",
              }}
              title="Toggle English translation"
            >
              <Icon name="languages" size={12} />
              {translated ? "EN" : "RU"}
            </button>
            <button
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[11.5px] font-medium hover:bg-[var(--surface-2)]"
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--muted)",
              }}
            >
              <Icon name="refresh-cw" size={11} />
              Regenerate
            </button>
          </div>
        </div>

        {sub === "overview" && <Overview d={d} translated={translated} />}
        {sub === "actions" && <Actions d={d} />}
        {sub === "qa" && <QA d={d} />}
        {sub === "quotes" && <Quotes d={d} />}
      </div>

      {/* Sidebar */}
      <aside className="w-[260px] shrink-0 space-y-4">
        <Glance d={d} />
        <FullQuotes d={d} />
      </aside>
    </div>
  );
}

function TldrCard({ short, long, readingMin }) {
  // "mode" — tldr (short), brief (first 2 paragraphs of long), full
  // If there is no `long`, only "tldr" is available.
  const hasLong = !!long;
  const [mode, setMode] = React.useState("tldr");

  const paragraphs = hasLong ? long.split(/\n\n+/) : [short];
  const briefCutoff = 2;
  const briefText = paragraphs.slice(0, briefCutoff).join("\n\n");
  const text = mode === "tldr" ? short : mode === "brief" ? briefText : long;
  const isClamped = mode === "brief" && paragraphs.length > briefCutoff;
  const wordCount = text.trim().split(/\s+/).length;

  return (
    <div
      className="relative rounded-2xl overflow-hidden"
      style={{
        background: "color-mix(in srgb, var(--accent) 6%, var(--surface))",
        border: "1px solid color-mix(in srgb, var(--accent) 25%, var(--border))",
      }}
    >
      <div className="absolute top-0 right-0 w-48 h-48 rounded-full pointer-events-none"
        style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--accent) 18%, transparent) 0%, transparent 70%)", transform: "translate(30%, -40%)" }}
      />

      <div className="relative px-5 pt-5 pb-0">
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <Icon name="sparkles" size={13} style={{ color: "var(--accent)" }} />
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--accent)" }}>Summary</span>

          {/* Length switcher — only shown when there's a long version */}
          {hasLong && (
            <div
              className="ml-2 inline-flex p-0.5 rounded-md"
              style={{ background: "color-mix(in srgb, var(--bg) 40%, transparent)", border: "1px solid color-mix(in srgb, var(--accent) 20%, var(--border))" }}
            >
              <LenTab active={mode === "tldr"} onClick={() => setMode("tldr")} label="TL;DR" />
              <LenTab active={mode === "brief"} onClick={() => setMode("brief")} label="Brief" />
              <LenTab active={mode === "full"} onClick={() => setMode("full")} label="Full" />
            </div>
          )}

          <span className="ml-auto text-[10.5px] font-mono" style={{ color: "var(--muted)" }}>
            {wordCount} words · ~{Math.max(1, Math.round(wordCount / 220))} min
          </span>
        </div>
      </div>

      <div className="relative px-5">
        <div
          className="font-serif leading-[1.5] whitespace-pre-wrap"
          style={{
            color: "var(--fg)",
            fontSize: mode === "full" ? 17 : 19,
          }}
        >
          {text}
        </div>

        {isClamped && (
          <div
            className="pointer-events-none absolute left-0 right-0 bottom-0 h-16"
            style={{ background: "linear-gradient(to bottom, transparent 0%, color-mix(in srgb, var(--accent) 6%, var(--surface)) 100%)" }}
          />
        )}
      </div>

      {/* Footer with expand affordance */}
      <div className="relative px-5 pt-3 pb-4 flex items-center gap-2">
        {hasLong && mode !== "full" && (
          <button
            onClick={() => setMode("full")}
            className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors"
            style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)", color: "var(--accent)" }}
          >
            <Icon name="chevron-down" size={11} />
            Read full summary
          </button>
        )}
        {hasLong && mode === "full" && (
          <button
            onClick={() => setMode("tldr")}
            className="h-7 px-2.5 rounded-md text-[11.5px] font-semibold flex items-center gap-1 transition-colors hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >
            <Icon name="chevron-up" size={11} />
            Collapse
          </button>
        )}
        <div className="flex-1" />
        <button
          className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          title="Copy"
        >
          <Icon name="copy" size={12} />
        </button>
      </div>
    </div>
  );
}

function LenTab({ active, onClick, label }) {
  return (
    <button
      onClick={onClick}
      className="h-6 px-2.5 rounded text-[10.5px] font-semibold font-mono uppercase tracking-wider transition-all"
      style={{
        background: active ? "var(--accent)" : "transparent",
        color: active ? "var(--accent-fg)" : "var(--muted)",
      }}
    >{label}</button>
  );
}

function Overview({ d, translated }) {
  const short = translated ? d.summary.tldrEn : d.summary.tldr;
  const long = !translated && d.summary.tldrLong ? d.summary.tldrLong : null;
  return (
    <div className="space-y-6">
      <TldrCard short={short} long={long} readingMin={d.readingMin} />

      {/* Key points */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Icon name="list" size={12} style={{ color: "var(--muted)" }} />
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>
            Key points · {d.summary.keyPoints.length}
          </span>
          <div className="flex-1 h-px" style={{ background: "var(--border)" }} />
        </div>
        <div className="space-y-2">
          {d.summary.keyPoints.map(k => (
            <KeyPoint key={k.n} k={k} translated={translated} />
          ))}
        </div>
      </div>
    </div>
  );
}

function KeyPoint({ k, translated }) {
  return (
    <div
      className="group flex gap-4 p-4 rounded-xl transition-all hover:border-[color-mix(in_srgb,var(--accent)_30%,var(--border))]"
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
      }}
    >
      <div
        className="h-8 w-8 shrink-0 flex items-center justify-center rounded-lg font-mono text-[11px] font-bold"
        style={{
          background: "color-mix(in srgb, var(--accent) 12%, transparent)",
          color: "var(--accent)",
        }}
      >{k.n}</div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="font-semibold text-[14px]" style={{ color: "var(--fg)" }}>
            {translated ? k.titleEn : k.title}
          </span>
          {translated && k.titleEn !== k.title && (
            <span className="text-[11px]" style={{ color: "var(--muted)" }}>· {k.title}</span>
          )}
        </div>
        <p className="text-[13px] leading-relaxed" style={{ color: "var(--muted)" }}>{k.summary}</p>
      </div>
      <button
        className="shrink-0 self-start h-7 px-2 flex items-center gap-1 rounded-md text-[11px] font-mono tabular-nums opacity-60 group-hover:opacity-100 transition-opacity"
        style={{ background: "var(--surface-2)", color: "var(--accent)" }}
      >
        <Icon name="play" size={10} />
        {k.t}
      </button>
    </div>
  );
}

function Actions({ d }) {
  return (
    <div className="space-y-2">
      {d.summary.actions.map((a, i) => (
        <div
          key={i}
          className="flex items-start gap-3 p-4 rounded-xl"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <div
            className="h-5 w-5 shrink-0 mt-0.5 rounded flex items-center justify-center"
            style={{ border: "1.5px solid var(--border)" }}
          >
            <Icon name="check" size={11} style={{ color: "transparent" }} />
          </div>
          <span className="text-[13.5px] leading-relaxed" style={{ color: "var(--fg)" }}>{a}</span>
        </div>
      ))}
    </div>
  );
}

function QA({ d }) {
  return (
    <div className="space-y-3">
      {d.summary.questions.map((q, i) => (
        <div
          key={i}
          className="p-4 rounded-xl"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <div className="flex items-start gap-2.5 mb-2">
            <span className="font-mono text-[10px] font-bold mt-1 px-1.5 py-0.5 rounded"
              style={{ background: "color-mix(in srgb, var(--lilac) 20%, transparent)", color: "var(--lilac)" }}>Q</span>
            <span className="font-semibold text-[13.5px]" style={{ color: "var(--fg)" }}>{q.q}</span>
          </div>
          <div className="flex items-start gap-2.5 pl-0.5">
            <span className="font-mono text-[10px] font-bold mt-1 px-1.5 py-0.5 rounded"
              style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)", color: "var(--accent)" }}>A</span>
            <span className="text-[13px] leading-relaxed" style={{ color: "var(--muted)" }}>{q.a}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function Quotes({ d }) {
  return (
    <div className="space-y-3">
      {d.summary.quotes.map((q, i) => (
        <div
          key={i}
          className="p-5 rounded-xl relative"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <Icon name="quote" size={20} style={{ color: "color-mix(in srgb, var(--accent) 50%, transparent)", position: "absolute", top: 14, left: 14 }} />
          <p className="font-serif italic text-[18px] leading-snug pl-7" style={{ color: "var(--fg)" }}>
            "{q.text}"
          </p>
          <div className="pl-7 mt-2 font-mono text-[11px]" style={{ color: "var(--accent)" }}>{q.t}</div>
        </div>
      ))}
    </div>
  );
}

function Glance({ d }) {
  const stats = [
    { label: "Duration", value: d.duration, mono: true },
    { label: "Words", value: d.words.toLocaleString(), mono: true },
    { label: "Speakers", value: d.speakers, mono: true },
    { label: "Language", value: d.lang, mono: true },
    { label: "Chapters", value: d.chapters, mono: true },
    { label: "Reading time", value: `~${d.readingMin} min`, mono: false },
  ];
  return (
    <div
      className="p-4 rounded-xl"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-3" style={{ color: "var(--muted)" }}>
        At a glance
      </div>
      <div className="space-y-2">
        {stats.map(s => (
          <div key={s.label} className="flex items-baseline justify-between">
            <span className="text-[12px]" style={{ color: "var(--muted)" }}>{s.label}</span>
            <span className={`text-[12.5px] ${s.mono ? "font-mono tabular-nums" : ""} font-semibold`} style={{ color: "var(--fg)" }}>
              {s.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function FullQuotes({ d }) {
  return (
    <div
      className="p-4 rounded-xl"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-3" style={{ color: "var(--muted)" }}>
        Full quotes
      </div>
      <div className="space-y-3">
        {d.summary.quotes.map((q, i) => (
          <div key={i} className="text-[12px] leading-relaxed">
            <div className="font-serif italic" style={{ color: "var(--fg)" }}>"{q.text}"</div>
            <div className="mt-0.5 font-mono text-[10.5px]" style={{ color: "var(--accent)" }}>{q.t}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

Object.assign(window, { Summary });
