// New transcription modal — redesigned
const { useState: useStateNew, useEffect: useEffectNew } = React;

function NewModal({ open, onClose, onCreate }) {
  const [mode, setMode] = useStateNew("upload");
  const [file, setFile] = useStateNew(null);
  const [url, setUrl] = useStateNew("");
  const [modelId, setModelId] = useStateNew(MODELS[0].id);
  const [lang, setLang] = useStateNew("auto");
  const [translate, setTranslate] = useStateNew(false);
  const [diarize, setDiarize] = useStateNew(true);
  const [dragging, setDragging] = useStateNew(false);

  const model = MODELS.find(m => m.id === modelId);

  useEffectNew(() => {
    if (!model.supportsTranslate) setTranslate(false);
    if (!model.supportsDiarize) setDiarize(false);
  }, [modelId]);

  useEffectNew(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const canSubmit = (mode === "upload" && file) || (mode === "youtube" && url.trim());

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6"
      style={{ background: "color-mix(in srgb, var(--bg) 70%, transparent)", backdropFilter: "blur(8px)" }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="modal-in relative w-full max-w-[560px] rounded-2xl overflow-hidden"
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          boxShadow: "0 30px 80px -20px rgba(0,0,0,0.5), 0 0 0 1px color-mix(in srgb, var(--fg) 3%, transparent)",
        }}
      >
        {/* Header */}
        <div
          className="flex items-start justify-between px-6 pt-5 pb-4"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="flex items-start gap-3">
            <div
              className="h-9 w-9 rounded-xl flex items-center justify-center"
              style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)", color: "var(--accent)" }}
            >
              <Icon name="plus" size={18} strokeWidth={2.4} />
            </div>
            <div>
              <div className="font-serif text-[22px] leading-tight" style={{ color: "var(--fg)" }}>New transcription</div>
              <div className="text-[12.5px]" style={{ color: "var(--muted)" }}>
                Upload a file or paste a YouTube URL.
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          ><Icon name="x" size={16} /></button>
        </div>

        <div className="px-6 pt-5 pb-6 space-y-5">
          {/* Source mode */}
          <div
            className="flex p-1 rounded-xl"
            style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
          >
            <SourceTab active={mode === "upload"} onClick={() => setMode("upload")} icon="upload-cloud" label="Upload file" />
            <SourceTab active={mode === "youtube"} onClick={() => setMode("youtube")} icon="link-2" label="YouTube URL" />
          </div>

          {/* Source input */}
          {mode === "upload" ? (
            <label
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) setFile(f); }}
              className="block rounded-xl cursor-pointer transition-all"
              style={{
                border: `1.5px dashed ${dragging ? "var(--accent)" : "var(--border)"}`,
                background: dragging ? "color-mix(in srgb, var(--accent) 7%, transparent)" : "color-mix(in srgb, var(--surface-2) 50%, transparent)",
                padding: "28px 20px",
              }}
            >
              <input type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              <div className="flex flex-col items-center text-center">
                <div
                  className="h-11 w-11 rounded-xl flex items-center justify-center mb-3"
                  style={{ background: "var(--surface)", border: "1px solid var(--border)", color: dragging ? "var(--accent)" : "var(--muted)" }}
                >
                  <Icon name="upload-cloud" size={20} />
                </div>
                <div className="text-[14px] font-semibold" style={{ color: "var(--fg)" }}>
                  {file ? <span style={{ color: "var(--accent)" }}>{file.name}</span> : "Drop an audio file or click to browse"}
                </div>
                <div className="mt-1 font-mono text-[10.5px] tracking-wide" style={{ color: "var(--muted)" }}>
                  WAV · MP3 · M4A · OGG · FLAC · OPUS · WEBM · MP4
                </div>
              </div>
            </label>
          ) : (
            <div className="relative">
              <Icon name="link-2" size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: "var(--muted)" }} />
              <input
                type="url"
                value={url}
                onChange={e => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=…"
                className="w-full pl-10 pr-3 h-11 rounded-xl text-[13px] outline-none transition-all focus:ring-2"
                style={{
                  background: "var(--surface-2)",
                  border: "1px solid var(--border)",
                  color: "var(--fg)",
                  "--tw-ring-color": "color-mix(in srgb, var(--accent) 40%, transparent)",
                }}
              />
            </div>
          )}

          {/* MODEL PICKER — segmented cards instead of dropdown */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em]" style={{ color: "var(--muted)" }}>AI Model</span>
              <span className="text-[11px]" style={{ color: "var(--muted)" }}>{MODELS.length} available</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {MODELS.map(m => (
                <ModelCard key={m.id} model={m} active={modelId === m.id} onClick={() => setModelId(m.id)} />
              ))}
            </div>
          </div>

          {/* Language + Options row */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2" style={{ color: "var(--muted)" }}>Source language</div>
              <LangSelect value={lang} onChange={setLang} />
            </div>
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2" style={{ color: "var(--muted)" }}>Output</div>
              <div className="flex gap-2">
                <OptChip
                  label="Translate to EN"
                  icon="languages"
                  checked={translate}
                  onClick={() => setTranslate(v => !v)}
                  disabled={!model.supportsTranslate}
                />
                <OptChip
                  label="Diarize"
                  icon="users"
                  checked={diarize}
                  onClick={() => setDiarize(v => !v)}
                  disabled={!model.supportsDiarize}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          className="px-6 py-4 flex items-center gap-3"
          style={{ borderTop: "1px solid var(--border)", background: "color-mix(in srgb, var(--surface-2) 40%, transparent)" }}
        >
          <div className="text-[11.5px]" style={{ color: "var(--muted)" }}>
            <Icon name="info" size={12} style={{ marginRight: 4, marginBottom: -1 }} />
            Est. {mode === "upload" ? "1–2 min" : "3–5 min"} for a 10-min clip
          </div>
          <div className="flex-1" />
          <button
            onClick={onClose}
            className="h-10 px-4 rounded-lg text-[13px] font-medium transition-colors hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
          >Cancel</button>
          <button
            disabled={!canSubmit}
            onClick={() => { onCreate({ mode, file, url, model: modelId, lang, translate, diarize }); onClose(); }}
            className="h-10 px-4 rounded-lg text-[13px] font-semibold flex items-center gap-2 transition-all disabled:opacity-40"
            style={{
              background: "var(--accent)",
              color: "var(--accent-fg)",
              boxShadow: "0 1px 0 color-mix(in srgb, white 30%, transparent) inset, 0 6px 14px -6px color-mix(in srgb, var(--accent) 55%, transparent)",
            }}
          >
            <Icon name="play" size={13} strokeWidth={2.5} />
            Start transcription
          </button>
        </div>
      </div>
    </div>
  );
}

function SourceTab({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className="flex-1 h-9 flex items-center justify-center gap-2 rounded-lg text-[12.5px] font-semibold transition-all"
      style={{
        background: active ? "var(--surface)" : "transparent",
        color: active ? "var(--fg)" : "var(--muted)",
        boxShadow: active ? "0 1px 3px rgba(0,0,0,0.2)" : "none",
        border: active ? "1px solid var(--border)" : "1px solid transparent",
      }}
    >
      <Icon name={icon} size={14} style={{ color: active ? "var(--accent)" : "var(--muted)" }} />
      {label}
    </button>
  );
}

function ModelCard({ model, active, onClick }) {
  return (
    <button
      onClick={onClick}
      className="text-left p-3 rounded-xl transition-all relative"
      style={{
        background: active ? "color-mix(in srgb, var(--accent) 10%, var(--surface-2))" : "var(--surface-2)",
        border: active ? "1px solid color-mix(in srgb, var(--accent) 55%, transparent)" : "1px solid var(--border)",
        boxShadow: active ? "0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent)" : "none",
      }}
    >
      {model.badge && (
        <span
          className="absolute -top-1.5 right-2 font-mono text-[9px] px-1.5 py-0.5 rounded uppercase tracking-wider"
          style={{
            background: model.badge === "New" ? "var(--lilac)" : "var(--accent)",
            color: model.badge === "New" ? "#1a1528" : "var(--accent-fg)",
          }}
        >{model.badge}</span>
      )}
      <div className="flex items-center gap-1.5 mb-1.5">
        <div
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: active ? "var(--accent)" : "var(--muted)" }}
        />
        <div className="text-[12px] font-semibold" style={{ color: active ? "var(--fg)" : "var(--fg)" }}>{model.short}</div>
      </div>
      <div className="text-[10.5px] leading-tight mb-2" style={{ color: "var(--muted)" }}>{model.tagline}</div>
      <div className="flex items-center gap-2">
        <Meter label="⚡" value={model.speed} />
        <Meter label="◎" value={model.quality} />
      </div>
    </button>
  );
}

function Meter({ label, value }) {
  return (
    <div className="flex items-center gap-0.5">
      <span className="text-[8.5px] mr-0.5" style={{ color: "var(--muted)" }}>{label}</span>
      {[1,2,3,4,5].map(i => (
        <span
          key={i}
          className="h-1 w-1 rounded-full"
          style={{ background: i <= value ? "var(--accent)" : "color-mix(in srgb, var(--fg) 12%, transparent)" }}
        />
      ))}
    </div>
  );
}

function LangSelect({ value, onChange }) {
  const [open, setOpen] = useStateNew(false);
  const cur = LANGUAGES.find(l => l.code === value) || LANGUAGES[0];
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full h-10 px-3 flex items-center gap-2 rounded-lg text-[12.5px] font-medium"
        style={{ background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--fg)" }}
      >
        <Icon name="globe" size={13} style={{ color: "var(--muted)" }} />
        {cur.label}
        <Icon name="chevron-down" size={13} className="ml-auto" style={{ color: "var(--muted)" }} />
      </button>
      {open && (
        <div
          className="absolute left-0 right-0 top-full mt-1 rounded-lg overflow-hidden z-10 animate-in"
          style={{ background: "var(--surface)", border: "1px solid var(--border)", boxShadow: "0 8px 24px rgba(0,0,0,0.3)" }}
        >
          {LANGUAGES.map(l => (
            <button
              key={l.code}
              onClick={() => { onChange(l.code); setOpen(false); }}
              className="w-full text-left px-3 py-2 text-[12.5px] hover:bg-[var(--surface-2)]"
              style={{ color: l.code === value ? "var(--accent)" : "var(--fg)" }}
            >{l.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function OptChip({ label, icon, checked, onClick, disabled }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="flex-1 h-10 px-3 flex items-center justify-center gap-1.5 rounded-lg text-[12px] font-semibold transition-all disabled:opacity-35 disabled:cursor-not-allowed"
      style={{
        background: checked ? "color-mix(in srgb, var(--accent) 14%, transparent)" : "var(--surface-2)",
        border: checked ? "1px solid color-mix(in srgb, var(--accent) 50%, transparent)" : "1px solid var(--border)",
        color: checked ? "var(--accent)" : "var(--muted)",
      }}
    >
      <Icon name={icon} size={12} />
      {label}
    </button>
  );
}

Object.assign(window, { NewModal });
