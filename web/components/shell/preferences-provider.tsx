"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Preferences, PreferencesPartial } from "@/lib/prefs";
import { applyAccent } from "@/lib/accents";

type Ctx = {
  prefs: Preferences;
  patch: (p: PreferencesPartial) => Promise<void>;
};

const PreferencesContext = createContext<Ctx | null>(null);

export function usePreferences(): Ctx {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used inside PreferencesProvider");
  return ctx;
}

export function PreferencesProvider({
  initial,
  children,
}: {
  initial: Preferences;
  children: React.ReactNode;
}) {
  const [prefs, setPrefs] = useState<Preferences>(initial);

  // Apply runtime token effects whenever prefs change.
  useEffect(() => {
    const isLight = resolveIsLight(prefs.theme);
    const root = document.documentElement;
    root.classList.toggle("light", isLight);
    root.dataset.theme = prefs.theme;
    root.dataset.accent = prefs.accent;
    root.dataset.density = prefs.density;
    applyAccent(prefs.accent, isLight);
  }, [prefs.theme, prefs.accent, prefs.density]);

  // Cross-tab sync via BroadcastChannel.
  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel("scribe-prefs");
    ch.onmessage = (e: MessageEvent<Preferences>) => {
      if (e.data && typeof e.data === "object") setPrefs(e.data);
    };
    return () => ch.close();
  }, []);

  // React to OS theme changes when theme === "system".
  // Applies DOM mutations directly instead of indirecting through setState so that
  // React's Object.is bail-out on unchanged primitive deps doesn't suppress the update.
  useEffect(() => {
    if (prefs.theme !== "system" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const handler = (e: MediaQueryListEvent) => {
      const isLight = e.matches;
      const root = document.documentElement;
      root.classList.toggle("light", isLight);
      applyAccent(prefs.accent, isLight);
    };
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [prefs.theme, prefs.accent]);

  const patch = useCallback(async (p: PreferencesPartial) => {
    // Capture pre-change state via functional updater so rapid-fire calls
    // don't race on a stale closed-over `prefs`, and so failure reverts to
    // the actual pre-call state rather than a potentially stale snapshot.
    let before: Preferences | null = null;
    setPrefs((prev) => {
      before = prev;
      return { ...prev, ...p };
    });

    try {
      const res = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(p),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { preferences: Preferences };
      setPrefs(data.preferences);
      // Broadcast to other tabs.
      try {
        new BroadcastChannel("scribe-prefs").postMessage(data.preferences);
      } catch {}
    } catch (e) {
      // Revert to the state captured before this patch was applied.
      if (before) setPrefs(before);
      throw e;
    }
  }, []);

  return (
    <PreferencesContext.Provider value={{ prefs, patch }}>
      {children}
    </PreferencesContext.Provider>
  );
}

function resolveIsLight(theme: "dark" | "light" | "system"): boolean {
  if (theme === "light") return true;
  if (theme === "dark") return false;
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: light)").matches;
}
