// Settings page — accent color, theme, and other preferences
const ACCENT_META = [
  { id: "mint",     label: "Mint",      note: "Default · soft editorial green" },
  { id: "sage",     label: "Sage",      note: "Muted olive — low contrast, easy on eyes" },
  { id: "amber",    label: "Amber",     note: "Warm tan — great on cream theme" },
  { id: "lilac",    label: "Lilac",     note: "Cool violet — feels calm & studious" },
  { id: "coral",    label: "Coral",     note: "Warm apricot — high energy" },
  { id: "electric", label: "Electric",  note: "Original vibrant green" },
];

function Settings({ tweaks, setTweaks }) {
  const set = (k, v) => setTweaks(prev => ({ ...prev, [k]: v }));

  return (
    <div className="flex h-full flex-col" style={{ background: "var(--bg)" }}>
      <header className="px-8 pt-7 pb-2">
        <div className="text-[12px] font-semibold uppercase tracking-[0.14em]" style={{ color: "var(--muted)" }}>Preferences</div>
        <h1 className="font-serif text-[34px] leading-tight tracking-tight mt-1" style={{ color: "var(--fg)" }}>
          Settings
        </h1>
      </header>

      <div className="flex-1 overflow-y-auto px-8 pb-12">
        <div className="max-w-[760px] space-y-8 pt-6">

          {/* Appearance */}
          <Section title="Appearance" subtitle="How Scribe looks across the app.">
            <Row label="Accent color" help="Used for buttons, highlights, waveforms and links.">
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  {ACCENT_META.map(a => (
                    <AccentRadio
                      key={a.id}
                      active={tweaks.accent === a.id}
                      onClick={() => set("accent", a.id)}
                      meta={a}
                      swatch={ACCENTS[a.id]}
                      isLight={tweaks.theme === "light"}
                    />
                  ))}
                </div>
                <button
                  onClick={() => set("accent", "mint")}
                  className="text-[11.5px] flex items-center gap-1 hover:underline"
                  style={{ color: "var(--muted)" }}
                >
                  <Icon name="rotate-ccw" size={10} />
                  Reset to default (Mint)
                </button>
              </div>
            </Row>

            <Row label="Theme" help="Light uses a warm cream background; dark is graphite.">
              <div className="flex p-0.5 rounded-lg w-fit" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                {[
                  { id: "dark",  icon: "moon",    label: "Dark" },
                  { id: "light", icon: "sun",     label: "Light" },
                  { id: "system", icon: "monitor", label: "System" },
                ].map(t => (
                  <button
                    key={t.id}
                    onClick={() => set("theme", t.id === "system" ? "dark" : t.id)}
                    className="h-8 px-3 rounded-md text-[12px] font-semibold flex items-center gap-1.5 transition-all"
                    style={{
                      background: tweaks.theme === t.id ? "var(--surface)" : "transparent",
                      color: tweaks.theme === t.id ? "var(--fg)" : "var(--muted)",
                    }}
                  >
                    <Icon name={t.icon} size={12} />
                    {t.label}
                  </button>
                ))}
              </div>
            </Row>

            <Row label="Density" help="Compact fits more on screen; comfortable adds breathing room.">
              <div className="flex p-0.5 rounded-lg w-fit" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                {["compact", "comfortable"].map(t => (
                  <button
                    key={t}
                    onClick={() => set("density", t)}
                    className="h-8 px-3 rounded-md text-[12px] font-semibold capitalize transition-all"
                    style={{
                      background: tweaks.density === t ? "var(--surface)" : "transparent",
                      color: tweaks.density === t ? "var(--fg)" : "var(--muted)",
                    }}
                  >{t}</button>
                ))}
              </div>
            </Row>
          </Section>

          {/* Transcription defaults */}
          <Section title="Transcription defaults" subtitle="Pre-filled when you start a new transcription.">
            <Row label="Default model" help="Can be overridden per transcription.">
              <div className="grid grid-cols-3 gap-2 max-w-md">
                {MODELS.map(m => (
                  <button
                    key={m.id}
                    className="text-left p-2.5 rounded-lg transition-all"
                    style={{
                      background: m.id === MODELS[0].id ? "color-mix(in srgb, var(--accent) 10%, var(--surface))" : "var(--surface)",
                      border: m.id === MODELS[0].id
                        ? "1px solid color-mix(in srgb, var(--accent) 50%, transparent)"
                        : "1px solid var(--border)",
                    }}
                  >
                    <div className="text-[12px] font-semibold" style={{ color: "var(--fg)" }}>{m.short}</div>
                    <div className="text-[10.5px] mt-0.5" style={{ color: "var(--muted)" }}>{m.tagline}</div>
                  </button>
                ))}
              </div>
            </Row>

            <Row label="Default language" help="Source language to assume when auto-detect is off.">
              <select className="h-9 px-3 pr-8 rounded-lg text-[12.5px] outline-none min-w-[200px]"
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  color: "var(--fg)",
                  appearance: "none",
                }}>
                {LANGUAGES.map(l => <option key={l.code}>{l.label}</option>)}
              </select>
            </Row>

            <ToggleRow
              label="Speaker diarization by default"
              help="Label who said what — only works with Parakeet and Whisper."
              checked={true}
              onChange={() => {}}
            />
            <ToggleRow
              label="Auto-translate to English"
              help="Generate an English translation alongside the original transcript."
              checked={false}
              onChange={() => {}}
            />
          </Section>

          {/* Account */}
          <Section title="Account">
            <Row label="Email">
              <span className="text-[13px] font-mono" style={{ color: "var(--muted)" }}>maxim.kondzera@gmail.com</span>
            </Row>
            <Row label="Plan">
              <div className="flex items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded text-[10.5px] font-mono font-semibold uppercase tracking-wider"
                  style={{ background: "color-mix(in srgb, var(--accent) 14%, transparent)", color: "var(--accent)" }}
                >Pro</span>
                <span className="text-[11.5px]" style={{ color: "var(--muted)" }}>240 / 600 minutes this month</span>
              </div>
            </Row>
            <Row label="Danger zone">
              <button
                className="h-9 px-3 rounded-lg text-[12px] font-medium"
                style={{
                  background: "color-mix(in srgb, var(--danger) 10%, transparent)",
                  border: "1px solid color-mix(in srgb, var(--danger) 35%, transparent)",
                  color: "var(--danger)",
                }}
              >
                <Icon name="trash-2" size={11} style={{ marginRight: 5, marginBottom: -1 }} />
                Delete all transcripts
              </button>
            </Row>
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ title, subtitle, children }) {
  return (
    <section>
      <div className="mb-4">
        <h2 className="font-serif text-[22px] leading-tight" style={{ color: "var(--fg)" }}>{title}</h2>
        {subtitle && <p className="text-[12.5px] mt-0.5" style={{ color: "var(--muted)" }}>{subtitle}</p>}
      </div>
      <div
        className="rounded-xl divide-y overflow-hidden"
        style={{ background: "var(--surface)", border: "1px solid var(--border)", borderColor: "var(--border)" }}
      >
        {children}
      </div>
    </section>
  );
}

function Row({ label, help, children }) {
  return (
    <div className="px-5 py-4 grid items-start gap-5" style={{ gridTemplateColumns: "220px 1fr", borderColor: "var(--border)" }}>
      <div className="pt-1">
        <div className="text-[12.5px] font-semibold" style={{ color: "var(--fg)" }}>{label}</div>
        {help && <div className="text-[11.5px] mt-0.5 leading-snug" style={{ color: "var(--muted)" }}>{help}</div>}
      </div>
      <div>{children}</div>
    </div>
  );
}

function ToggleRow({ label, help, checked, onChange }) {
  return (
    <div className="px-5 py-3.5 flex items-center gap-5">
      <div className="flex-1">
        <div className="text-[12.5px] font-semibold" style={{ color: "var(--fg)" }}>{label}</div>
        {help && <div className="text-[11.5px] mt-0.5 leading-snug" style={{ color: "var(--muted)" }}>{help}</div>}
      </div>
      <button
        onClick={() => onChange(!checked)}
        className="relative h-5 w-9 rounded-full transition-colors shrink-0"
        style={{ background: checked ? "var(--accent)" : "var(--surface-2)", border: "1px solid var(--border)" }}
      >
        <span
          className="absolute top-0.5 h-3.5 w-3.5 rounded-full bg-white transition-all"
          style={{ left: checked ? "calc(100% - 18px)" : 2, boxShadow: "0 1px 2px rgba(0,0,0,0.25)" }}
        />
      </button>
    </div>
  );
}

function AccentRadio({ active, onClick, meta, swatch, isLight }) {
  const color = isLight ? swatch.light : swatch.accent;
  return (
    <button
      onClick={onClick}
      className="text-left p-3 rounded-xl transition-all relative"
      style={{
        background: active ? "color-mix(in srgb, var(--accent) 8%, var(--surface))" : "var(--surface)",
        border: active
          ? "1px solid color-mix(in srgb, var(--accent) 55%, transparent)"
          : "1px solid var(--border)",
        boxShadow: active ? "0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent)" : "none",
      }}
    >
      <div className="flex items-center gap-2.5">
        <div className="relative">
          <span
            className="block h-6 w-6 rounded-full"
            style={{ background: color, boxShadow: "0 1px 2px rgba(0,0,0,0.2)" }}
          />
          {active && (
            <span
              className="absolute inset-0 flex items-center justify-center"
              style={{ color: isLight ? swatch.lightFg : swatch.fg }}
            >
              <Icon name="check" size={12} strokeWidth={3} />
            </span>
          )}
        </div>
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold" style={{ color: "var(--fg)" }}>
            {meta.label}
            {meta.id === "mint" && (
              <span className="ml-1.5 font-mono text-[8.5px] uppercase tracking-wider px-1 py-0.5 rounded"
                style={{ background: "color-mix(in srgb, var(--accent) 18%, transparent)", color: "var(--accent)" }}>
                Default
              </span>
            )}
          </div>
          <div className="text-[10.5px] leading-tight mt-0.5 truncate" style={{ color: "var(--muted)" }}>{meta.note}</div>
        </div>
      </div>
    </button>
  );
}

Object.assign(window, { Settings });
