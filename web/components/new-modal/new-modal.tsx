// web/components/new-modal/new-modal.tsx
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Play, X, Plus } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { SourceTabs } from "./source-tabs";
import { DropZone } from "./drop-zone";
import { ModelCard } from "./model-card";
import { LanguagePopover } from "./language-popover";
import { OptionChip } from "./option-chip";
import { ASR_MODELS, getModel, type AsrModelId } from "@/lib/asr-catalog";
import { usePreferences } from "@/components/shell/preferences-provider";
import { startNewTranscription } from "@/lib/new-transcription";

type Mode = "upload" | "youtube";

export function NewModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (id: string) => void;
}) {
  const { prefs } = usePreferences();

  const [mode, setMode] = useState<Mode>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [modelId, setModelId] = useState<AsrModelId>(prefs.defaultAsrModel);
  const [lang, setLang] = useState<string>(prefs.defaultLanguage);
  const [translate, setTranslate] = useState<boolean>(prefs.autoTranslateToEn);
  const [diarize, setDiarize] = useState<boolean>(prefs.defaultDiarize);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const model = useMemo(() => getModel(modelId), [modelId]);

  // Enforce model capabilities.
  useEffect(() => {
    if (!model.supportsTranslate) setTranslate(false);
    if (!model.supportsDiarization) setDiarize(false);
    // Reset language if the new model doesn't support the current pick.
    if (!model.languages.includes(lang)) setLang(model.languages[0] ?? "multi");
  }, [modelId, model, lang]);

  // Reset on close.
  useEffect(() => {
    if (open) return;
    setFile(null);
    setUrl("");
    setError(null);
  }, [open]);

  // Focus the URL input when switching to the YouTube tab.
  useEffect(() => {
    if (!open || mode !== "youtube") return;
    const id = window.requestAnimationFrame(() => {
      urlInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [mode, open]);

  const canSubmit =
    !submitting && ((mode === "upload" && file) || (mode === "youtube" && url.trim()));

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const req =
        mode === "upload"
          ? { mode: "upload" as const, file: file!, language: lang, translate, diarize, asrModel: modelId }
          : { mode: "youtube" as const, url: url.trim(), language: lang, translate, diarize, asrModel: modelId };
      const { id } = await startNewTranscription(req);
      onSuccess(id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start transcription");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} labelledBy="new-modal-title" maxWidth={560}>
      {/* Header */}
      <div
        className="flex items-start justify-between px-6 pt-5 pb-4"
        style={{ borderBottom: "1px solid var(--border)" }}
      >
        <div className="flex items-start gap-3">
          <div
            className="h-9 w-9 rounded-xl flex items-center justify-center"
            style={{
              background: "color-mix(in srgb, var(--accent) 14%, transparent)",
              color: "var(--accent)",
            }}
          >
            <Plus size={18} strokeWidth={2.4} />
          </div>
          <div>
            <div
              id="new-modal-title"
              className="text-[18px] font-semibold tracking-tight leading-tight"
              style={{ color: "var(--fg)" }}
            >
              New transcription
            </div>
            <div className="text-[12.5px]" style={{ color: "var(--muted)" }}>
              Upload a file or paste a YouTube URL.
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="h-8 w-8 flex items-center justify-center rounded-lg hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
          aria-label="Close"
        >
          <X size={16} />
        </button>
      </div>

      {/* Body */}
      <div className="px-6 pt-5 pb-6 space-y-5">
        <SourceTabs mode={mode} onChange={setMode} />

        {mode === "upload" ? (
          <DropZone file={file} onFile={setFile} />
        ) : (
          <div className="relative">
            <input
              ref={urlInputRef}
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              className="w-full pl-10 pr-3 h-11 rounded-xl text-[13px] outline-none transition-all focus:ring-2"
              style={{
                background: "var(--surface-2)",
                border: "1px solid var(--border)",
                color: "var(--fg)",
                ["--tw-ring-color" as string]: "color-mix(in srgb, var(--accent) 40%, transparent)",
              } as React.CSSProperties}
            />
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-2">
            <span
              className="text-[10.5px] font-semibold uppercase tracking-[0.12em]"
              style={{ color: "var(--muted)" }}
            >
              AI Model
            </span>
            <span className="text-[11px]" style={{ color: "var(--muted)" }}>
              {ASR_MODELS.length} available
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {ASR_MODELS.map((m) => (
              <ModelCard
                key={m.id}
                model={m}
                active={modelId === m.id}
                onClick={() => setModelId(m.id)}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <div
              className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2"
              style={{ color: "var(--muted)" }}
            >
              Source language
            </div>
            <LanguagePopover value={lang} onChange={setLang} supported={model.languages} />
          </div>
          <div>
            <div
              className="text-[10.5px] font-semibold uppercase tracking-[0.12em] mb-2"
              style={{ color: "var(--muted)" }}
            >
              Output
            </div>
            <div className="flex gap-2">
              <OptionChip
                kind="translate"
                label="Translate to EN"
                checked={translate}
                onClick={() => setTranslate((v) => !v)}
                disabled={!model.supportsTranslate}
              />
              <OptionChip
                kind="diarize"
                label="Diarize"
                checked={diarize}
                onClick={() => setDiarize((v) => !v)}
                disabled={!model.supportsDiarization}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div
        className="px-6 py-4 flex items-center justify-end gap-3"
        style={{
          borderTop: "1px solid var(--border)",
          background: "color-mix(in srgb, var(--surface-2) 40%, transparent)",
        }}
      >
        {error ? (
          <span className="mr-auto text-[12px]" style={{ color: "var(--danger)" }}>{error}</span>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="h-10 px-4 rounded-lg text-[13px] font-medium transition-colors hover:bg-[var(--surface-2)]"
          style={{ color: "var(--muted)" }}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!canSubmit}
          onClick={onSubmit}
          className="h-10 px-4 rounded-lg text-[13px] font-semibold flex items-center gap-2 transition-all disabled:opacity-40"
          style={{
            background: "var(--accent)",
            color: "var(--accent-fg)",
            boxShadow:
              "0 1px 0 color-mix(in srgb, white 30%, transparent) inset, 0 6px 14px -6px color-mix(in srgb, var(--accent) 55%, transparent)",
          }}
        >
          <Play size={13} strokeWidth={2.5} />
          {submitting ? "Starting…" : "Start transcription"}
        </button>
      </div>
    </Dialog>
  );
}
