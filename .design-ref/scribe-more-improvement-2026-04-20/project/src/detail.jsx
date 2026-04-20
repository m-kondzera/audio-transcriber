// Detail view wrapper
function Detail({ transcriptId, onBack }) {
  const [tab, setTab] = React.useState("summary");
  const d = DETAIL_T2; // only one detailed mock for now

  return (
    <div className="flex h-full flex-col" style={{ background: "var(--bg)" }}>
      <Player
        title={d.title}
        lang={d.lang}
        model={d.model}
        duration={d.duration}
        durationSec={d.durationSec}
      />

      {/* Tab rail */}
      <div className="px-8 pt-4" style={{ background: "var(--bg)" }}>
        <div className="flex items-center gap-1" style={{ borderBottom: "1px solid var(--border)" }}>
          {[
            { id: "summary", label: "Summary", icon: "sparkles" },
            { id: "transcript", label: "Transcript", icon: "text", count: d.transcript.length },
            { id: "chapters", label: "Chapters", icon: "list", count: d.chapters },
            { id: "highlights", label: "Highlights", icon: "star", count: 0 },
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className="relative flex items-center gap-1.5 h-10 px-4 text-[13px] font-medium transition-colors"
              style={{ color: tab === t.id ? "var(--fg)" : "var(--muted)" }}
            >
              <Icon name={t.icon} size={13} />
              {t.label}
              {t.count !== undefined && (
                <span
                  className="font-mono text-[10px] px-1 py-0.5 rounded"
                  style={{
                    background: tab === t.id ? "color-mix(in srgb, var(--accent) 14%, transparent)" : "var(--surface-2)",
                    color: tab === t.id ? "var(--accent)" : "var(--muted)",
                  }}
                >{t.count}</span>
              )}
              {tab === t.id && (
                <span
                  className="absolute left-0 right-0 bottom-[-1px] h-[2px] rounded-t"
                  style={{ background: "var(--accent)" }}
                />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-8 py-6">
        <div className="max-w-[1120px] mx-auto">
          {tab === "summary" && <Summary d={d} />}
          {tab === "transcript" && <Transcript d={d} />}
          {tab === "chapters" && <ChaptersTab d={d} />}
          {tab === "highlights" && <HighlightsEmpty />}
        </div>
      </div>
    </div>
  );
}

function ChaptersTab({ d }) {
  return (
    <div className="space-y-2 max-w-[720px]">
      {d.summary.keyPoints.map(k => (
        <div key={k.n}
          className="flex items-center gap-4 p-4 rounded-xl transition-all hover:-translate-y-[1px] cursor-pointer"
          style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
        >
          <div className="h-9 w-9 flex items-center justify-center rounded-lg font-mono text-[12px] font-bold"
            style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)", color: "var(--accent)" }}>{k.n}</div>
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-[14px]" style={{ color: "var(--fg)" }}>{k.title}</div>
            <div className="text-[12px] truncate" style={{ color: "var(--muted)" }}>{k.summary}</div>
          </div>
          <div className="shrink-0 font-mono text-[12px] tabular-nums" style={{ color: "var(--muted)" }}>{k.t}</div>
          <button className="shrink-0 h-8 w-8 flex items-center justify-center rounded-lg"
            style={{ background: "color-mix(in srgb, var(--accent) 12%, transparent)", color: "var(--accent)" }}>
            <Icon name="play" size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

function HighlightsEmpty() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="h-14 w-14 rounded-2xl flex items-center justify-center mb-4"
        style={{ background: "var(--surface)", border: "1px dashed var(--border)", color: "var(--muted)" }}>
        <Icon name="star" size={20} />
      </div>
      <div className="font-serif text-[22px]" style={{ color: "var(--fg)" }}>No highlights yet</div>
      <div className="mt-1 text-[13px]" style={{ color: "var(--muted)" }}>
        Select any text in the transcript and press <span className="kbd">H</span> to highlight.
      </div>
    </div>
  );
}

Object.assign(window, { Detail });
