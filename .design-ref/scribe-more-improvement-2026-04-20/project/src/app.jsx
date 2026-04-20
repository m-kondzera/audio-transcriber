// Main App
const { useState, useEffect } = React;

function App() {
  const [view, setView] = useState({ kind: "library", folder: null });
  const [newOpen, setNewOpen] = useState(false);
  const [tweaks, setTweaks] = useState(() => {
    try {
      const saved = localStorage.getItem("scribe.tweaks");
      if (saved) return { ...TWEAK_DEFAULTS, ...JSON.parse(saved) };
    } catch {}
    return TWEAK_DEFAULTS;
  });
  const [tweaksOpen, setTweaksOpen] = useState(false);

  // Apply theme + accent
  useEffect(() => {
    const root = document.documentElement;
    if (tweaks.theme === "light") root.classList.add("light");
    else root.classList.remove("light");
    applyAccent(tweaks.accent, tweaks.theme === "light");
    try { localStorage.setItem("scribe.tweaks", JSON.stringify(tweaks)); } catch {}
    // Notify host (for EDITMODE persistence)
    try {
      window.parent.postMessage({ type: "__edit_mode_set_keys", edits: tweaks }, "*");
    } catch {}
  }, [tweaks]);

  // Edit mode wiring
  useEffect(() => {
    const onMsg = (e) => {
      if (!e.data || typeof e.data !== "object") return;
      if (e.data.type === "__activate_edit_mode") setTweaksOpen(true);
      if (e.data.type === "__deactivate_edit_mode") setTweaksOpen(false);
    };
    window.addEventListener("message", onMsg);
    // announce availability after listener is set up
    try { window.parent.postMessage({ type: "__edit_mode_available" }, "*"); } catch {}
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // Keyboard shortcut for New
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (e.key === "n" || e.key === "N") { setNewOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-screen w-screen overflow-hidden" style={{ background: "var(--bg)" }}>
      <Sidebar
        view={view}
        setView={setView}
        openFolder={(f) => setView({ kind: "library", folder: f })}
        openNew={() => setNewOpen(true)}
        theme={tweaks.theme}
        setTheme={(t) => setTweaks(prev => ({ ...prev, theme: t === "system" ? "dark" : t }))}
      />

      <main className="flex-1 min-w-0 flex flex-col">
        {view.kind === "library" && (
          <Library
            folder={view.folder}
            openDetail={(id) => setView({ kind: "detail", id })}
            openNew={() => setNewOpen(true)}
            setView={setView}
          />
        )}
        {view.kind === "detail" && (
          <Detail transcriptId={view.id} onBack={() => setView({ kind: "library" })} />
        )}
        {view.kind === "settings" && (
          <Settings tweaks={tweaks} setTweaks={setTweaks} />
        )}
      </main>

      <NewModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreate={() => {}}
      />

      {tweaksOpen && (
        <TweaksPanel tweaks={tweaks} setTweaks={setTweaks} onClose={() => setTweaksOpen(false)} />
      )}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
