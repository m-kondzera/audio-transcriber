"use client";

import { useEffect, useState } from "react";
import { usePreferences } from "@/components/shell/preferences-provider";
import { ASR_MODELS, LANGUAGE_LABELS } from "@/lib/asr-catalog";
import type { Preferences } from "@/lib/prefs";

type PrefsAsrModelId = Preferences["defaultAsrModel"];
import { Toggle } from "@/components/ui/toggle";
import { Row, Section } from "./section";

type Provider = { id: string; label: string };

export function DefaultsSection() {
  const { prefs, patch } = usePreferences();
  const [providers, setProviders] = useState<Provider[]>([]);

  useEffect(() => {
    fetch("/api/translate/models")
      .then((r) => r.json())
      .then((d: { providers: { id: string; label: string }[] }) => {
        setProviders(d.providers.map((p) => ({ id: p.id, label: p.label })));
      })
      .catch(() => setProviders([{ id: "llm", label: "LLM" }]));
  }, []);

  const modelLanguages = ASR_MODELS.find((m) => m.id === prefs.defaultAsrModel)?.languages ?? ["multi"];

  return (
    <Section
      title="Transcription defaults"
      subtitle="Pre-filled when you start a new transcription."
    >
      <Row label="Default model" help="Can be overridden per transcription.">
        <div className="grid grid-cols-3 gap-2 max-w-md">
          {ASR_MODELS.map((m) => {
            const disabled = !m.available;
            const active = prefs.defaultAsrModel === m.id;
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (disabled) return;
                  void patch({ defaultAsrModel: m.id as PrefsAsrModelId });
                }}
                className={`text-left p-2.5 rounded-lg transition-all cursor-pointer border disabled:opacity-55 disabled:cursor-not-allowed ${
                  active
                    ? ""
                    : disabled
                    ? "bg-[var(--surface)] border-[var(--border)]"
                    : "bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--surface-2)] hover:border-[var(--muted)]"
                }`}
                style={
                  active
                    ? {
                        background: "color-mix(in srgb, var(--accent) 10%, var(--surface))",
                        borderColor: "color-mix(in srgb, var(--accent) 50%, transparent)",
                      }
                    : undefined
                }
              >
                <div className="text-[12px] font-semibold" style={{ color: "var(--fg)" }}>
                  {m.short}
                </div>
                <div className="text-[10.5px] mt-0.5" style={{ color: "var(--muted)" }}>
                  {disabled ? "Coming soon" : m.tagline}
                </div>
              </button>
            );
          })}
        </div>
      </Row>

      <Row
        label="Default language"
        help="Source language to assume when auto-detect is off."
      >
        <select
          value={prefs.defaultLanguage}
          onChange={(e) => { void patch({ defaultLanguage: e.target.value }); }}
          className="h-9 px-3 pr-8 rounded-lg text-[12.5px] outline-none min-w-[200px] border border-[var(--border)] hover:border-[var(--muted)] transition-colors cursor-pointer"
          style={{
            background: "var(--surface)",
            color: "var(--fg)",
            appearance: "none",
          }}
        >
          {modelLanguages.map((code) => (
            <option key={code} value={code}>
              {LANGUAGE_LABELS[code] ?? code}
            </option>
          ))}
        </select>
      </Row>

      <Row
        label="Speaker diarization by default"
        help="Label who said what — only works with Parakeet and Whisper."
      >
        <Toggle
          checked={prefs.defaultDiarize}
          onChange={(v) => { void patch({ defaultDiarize: v }); }}
        />
      </Row>

      <Row
        label="Auto-translate to English"
        help="Fire the English translation as soon as a transcript finishes."
      >
        <Toggle
          checked={prefs.autoTranslateToEn}
          onChange={(v) => { void patch({ autoTranslateToEn: v }); }}
        />
      </Row>

      <Row
        label="Default translation"
        help="Automatically translate transcripts in the background."
      >
        <select
          value={prefs.defaultTranslationTarget}
          onChange={(e) => { void patch({ defaultTranslationTarget: e.target.value as "none" | "en" }); }}
          className="h-9 px-3 pr-8 rounded-lg text-[12.5px] outline-none min-w-[200px] border border-[var(--border)] hover:border-[var(--muted)] transition-colors cursor-pointer"
          style={{
            background: "var(--surface)",
            color: "var(--fg)",
            appearance: "none",
          }}
        >
          <option value="none">Off</option>
          <option value="en">English</option>
        </select>
      </Row>

      <Row
        label="Translation provider"
        help="Pick a provider. Only enabled providers appear here."
      >
        <select
          value={prefs.translationProvider}
          onChange={(e) => { void patch({ translationProvider: e.target.value as "llm" }); }}
          className="h-9 px-3 pr-8 rounded-lg text-[12.5px] outline-none min-w-[200px] border border-[var(--border)] hover:border-[var(--muted)] transition-colors cursor-pointer"
          style={{
            background: "var(--surface)",
            color: "var(--fg)",
            appearance: "none",
          }}
        >
          {providers.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
      </Row>
    </Section>
  );
}
