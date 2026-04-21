"use client";

import { Languages } from "lucide-react";

export function TranslationBanner({
  provider,
  fromLang,
  toLang,
  state,
  progress,
  error,
  onRetranslate,
}: {
  provider: string;
  fromLang: string;
  toLang: string;
  state: "idle" | "loading" | "streaming" | "done" | "error";
  progress: { done: number; total: number } | null;
  error: string | null;
  onRetranslate: () => void;
}) {
  const streaming = state === "streaming" || state === "loading";
  const errored = state === "error";
  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null;
  return (
    <div
      className="flex items-center gap-2 mb-3 px-3 py-2 rounded-lg text-[11.5px]"
      style={{
        background: errored
          ? "color-mix(in srgb, var(--danger) 10%, var(--surface))"
          : "color-mix(in srgb, var(--lilac) 8%, var(--surface))",
        border: errored
          ? "1px solid color-mix(in srgb, var(--danger) 35%, var(--border))"
          : "1px solid color-mix(in srgb, var(--lilac) 25%, var(--border))",
        color: "var(--muted)",
      }}
    >
      <Languages size={12} style={{ color: errored ? "var(--danger)" : "var(--lilac)" }} />
      {errored ? (
        <span>Translation failed &middot; <span style={{ color: "var(--danger)" }}>{error}</span></span>
      ) : (
        <span>
          Machine translated {fromLang.toUpperCase()} &rarr; {toLang.toUpperCase()} &middot;{" "}
          <span style={{ color: "var(--fg)" }}>{provider}</span>
          {streaming && pct !== null ? <> &middot; {pct}%</> : null}
        </span>
      )}
      <span className="flex-1" />
      <button
        type="button"
        onClick={onRetranslate}
        disabled={streaming}
        className="font-semibold hover:underline disabled:opacity-50 disabled:cursor-not-allowed disabled:no-underline"
        style={{ color: errored ? "var(--danger)" : "var(--lilac)" }}
      >
        Retranslate
      </button>
    </div>
  );
}
