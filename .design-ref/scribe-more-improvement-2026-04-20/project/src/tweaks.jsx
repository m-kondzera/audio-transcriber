// Tweaks panel — syncs with the host via postMessage
const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "accent": "mint",
  "theme": "dark",
  "density": "comfortable",
  "fontSerif": "Instrument Serif"
}/*EDITMODE-END*/;

const ACCENTS = {
  mint:    { accent: "#7DD3A8", strong: "#5EBF90", fg: "#07120D", light: "#3C9469", lightStrong: "#2E7A54", lightFg: "#FBF8F2" },
  sage:    { accent: "#A3BFA0", strong: "#7FA181", fg: "#0A1310", light: "#5C7D5E", lightStrong: "#476A49", lightFg: "#FBF8F2" },
  amber:   { accent: "#E8C888", strong: "#D4AE64", fg: "#1A1408", light: "#A67B32", lightStrong: "#8B631E", lightFg: "#FBF8F2" },
  lilac:   { accent: "#C7B8E8", strong: "#A898D4", fg: "#15101F", light: "#6B5A96", lightStrong: "#55467B", lightFg: "#FBF8F2" },
  coral:   { accent: "#F5A794", strong: "#E08874", fg: "#1F0E09", light: "#C15A3E", lightStrong: "#A0442B", lightFg: "#FBF8F2" },
  electric:{ accent: "#00E28E", strong: "#00BE78", fg: "#051A10", light: "#00A065", lightStrong: "#008551", lightFg: "#FBF8F2" }, // original green
};

function applyAccent(name, isLight) {
  const a = ACCENTS[name] || ACCENTS.mint;
  const root = document.documentElement;
  if (isLight) {
    root.style.setProperty("--accent", a.light);
    root.style.setProperty("--accent-strong", a.lightStrong);
    root.style.setProperty("--accent-fg", a.lightFg);
  } else {
    root.style.setProperty("--accent", a.accent);
    root.style.setProperty("--accent-strong", a.strong);
    root.style.setProperty("--accent-fg", a.fg);
  }
}

function TweaksPanel({ tweaks, setTweaks, onClose }) {
  const set = (k, v) => setTweaks(prev => ({ ...prev, [k]: v }));

  return (
    <div
      className="fixed bottom-6 right-6 w-[300px] rounded-2xl z-40 modal-in"
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border)",
        boxShadow: "0 20px 60px -10px rgba(0,0,0,0.5)",
      }}
    >
      <div className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
        <Icon name="sliders-horizontal" size={13} style={{ color: "var(--accent)" }} />
        <span className="font-semibold text-[13px]" style={{ color: "var(--fg)" }}>Tweaks</span>
        <span className="flex-1" />
        <button onClick={onClose} className="h-6 w-6 flex items-center justify-center rounded hover:bg-[var(--surface-2)]" style={{ color: "var(--muted)" }}>
          <Icon name="x" size={13} />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* Accent */}
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2" style={{ color: "var(--muted)" }}>
            Accent color
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {Object.entries(ACCENTS).map(([k, v]) => (
              <button
                key={k}
                onClick={() => set("accent", k)}
                className="h-8 rounded-lg transition-all relative"
                style={{
                  background: v.accent,
                  border: tweaks.accent === k ? "2px solid var(--fg)" : "2px solid transparent",
                  outline: tweaks.accent === k ? "2px solid color-mix(in srgb, var(--fg) 30%, transparent)" : "none",
                  outlineOffset: 1,
                }}
                title={k}
              />
            ))}
          </div>
          <div className="mt-1.5 text-[10.5px] font-mono capitalize" style={{ color: "var(--muted)" }}>{tweaks.accent}</div>
        </div>

        {/* Theme */}
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2" style={{ color: "var(--muted)" }}>
            Theme
          </div>
          <div className="flex p-0.5 rounded-lg" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
            {["dark", "light"].map(t => (
              <button
                key={t}
                onClick={() => set("theme", t)}
                className="flex-1 h-7 rounded-md text-[11.5px] font-semibold capitalize transition-all"
                style={{
                  background: tweaks.theme === t ? "var(--surface)" : "transparent",
                  color: tweaks.theme === t ? "var(--fg)" : "var(--muted)",
                }}
              >{t}</button>
            ))}
          </div>
        </div>

        {/* Density */}
        <div>
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2" style={{ color: "var(--muted)" }}>
            Density
          </div>
          <div className="flex p-0.5 rounded-lg" style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}>
            {["compact", "comfortable"].map(t => (
              <button
                key={t}
                onClick={() => set("density", t)}
                className="flex-1 h-7 rounded-md text-[11.5px] font-semibold capitalize transition-all"
                style={{
                  background: tweaks.density === t ? "var(--surface)" : "transparent",
                  color: tweaks.density === t ? "var(--fg)" : "var(--muted)",
                }}
              >{t}</button>
            ))}
          </div>
        </div>

        <div className="text-[10.5px] leading-relaxed pt-2" style={{ color: "var(--muted)", borderTop: "1px solid var(--border)" }}>
          Try <span style={{ color: "var(--fg)" }}>Lilac</span> or <span style={{ color: "var(--fg)" }}>Sage</span> — softer, more editorial than the original neon green.
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { TweaksPanel, TWEAK_DEFAULTS, applyAccent, ACCENTS });
