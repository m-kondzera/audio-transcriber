"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, Link as LinkIcon, Loader2, Play } from "lucide-react";
import { ASR_MODELS, DEFAULT_MODEL_ID, LANGUAGE_LABELS, getModel } from "@/lib/asr-catalog";

type Mode = "upload" | "youtube";

const LS_KEY = "audiotx.new-form";

type Prefs = {
  model: string;
  language: string;
  translate: boolean;
  diarize: boolean;
};

export function NewTranscriptionForm() {
  const router = useRouter();

  const initialPrefs: Prefs = (() => {
    if (typeof window === "undefined") {
      return { model: DEFAULT_MODEL_ID, language: "multi", translate: false, diarize: false };
    }
    try {
      const raw = window.localStorage.getItem(LS_KEY);
      if (raw) return { model: DEFAULT_MODEL_ID, language: "multi", translate: false, diarize: false, ...JSON.parse(raw) };
    } catch { }
    return { model: DEFAULT_MODEL_ID, language: "multi", translate: false, diarize: false };
  })();

  const [mode, setMode] = useState<Mode>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [model, setModel] = useState<string>(initialPrefs.model);
  const [language, setLanguage] = useState(initialPrefs.language);
  const [translate, setTranslate] = useState(initialPrefs.translate);
  const [diarize, setDiarize] = useState(initialPrefs.diarize);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        LS_KEY,
        JSON.stringify({ model, language, translate, diarize }),
      );
    } catch { }
  }, [model, language, translate, diarize]);

  const currentModel = getModel(model);

  useEffect(() => {
    if (!currentModel.languages.includes(language)) {
      setLanguage(currentModel.languages[0] ?? "multi");
    }
    if (translate && !currentModel.supportsTranslate) setTranslate(false);
    if (diarize && !currentModel.supportsDiarization) setDiarize(false);
  }, [currentModel, language, translate, diarize]);

  const onDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(true);
  }, []);

  const onDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
  }, []);

  const onDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  }, []);

  const submit = async () => {
    setError(null);

    if (mode === "upload" && !file) {
      setError("Please select an audio file first.");
      return;
    }
    if (mode === "youtube" && !url.trim()) {
      setError("Please paste a valid YouTube URL.");
      return;
    }

    setBusy(true);
    try {
      let sourceKey: string | undefined;
      let sourceName: string | undefined;

      if (mode === "upload" && file) {
        const presign = await fetch("/api/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: file.name,
            contentType: file.type || "application/octet-stream",
            size: file.size,
          }),
        });
        if (!presign.ok) throw new Error((await presign.text()) || "Upload failed");
        const { uploadUrl, sourceKey: key, sourceName: name, contentType } = (await presign.json()) as {
          uploadUrl: string;
          sourceKey: string;
          sourceName: string;
          contentType: string;
        };
        const put = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": contentType },
          body: file,
        });
        if (!put.ok) throw new Error(`Upload to storage failed (${put.status})`);
        sourceKey = key;
        sourceName = name;
      }

      const create = await fetch("/api/transcriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: mode,
          sourceKey,
          sourceUrl: mode === "youtube" ? url.trim() : undefined,
          sourceName,
          title: sourceName?.replace(/\.[^.]+$/, "") || undefined,
          language,
          translate,
          diarize,
          asrModel: model,
        }),
      });
      if (!create.ok) throw new Error((await create.text()) || "Creation failed");
      const { id } = (await create.json()) as { id: string };
      router.push(`/t/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unknown error occurred");
      setBusy(false);
    }
  };

  return (
    <div className="glass-panel mx-auto flex w-full max-w-2xl flex-col gap-8 rounded-3xl p-8 shadow-2xl relative overflow-hidden">
      {/* Background ambient light */}
      <div className="absolute -top-32 -left-32 w-64 h-64 bg-accent/10 rounded-full blur-3xl pointer-events-none"></div>

      {/* Segmented Control for Mode */}
      <div className="relative z-10 flex w-full rounded-2xl border border-[var(--overlay-2)] bg-[var(--overlay-3)] p-1 shadow-inner">
        <ModeTab
          active={mode === "upload"}
          onClick={() => setMode("upload")}
          icon={<UploadCloud className="h-4 w-4" />}
        >
          Upload File
        </ModeTab>
        <ModeTab
          active={mode === "youtube"}
          onClick={() => setMode("youtube")}
          icon={<LinkIcon className="h-4 w-4" />}
        >
          YouTube URL
        </ModeTab>
      </div>

      <div className="relative z-10">
        {mode === "upload" ? (
          <div
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onClick={() => fileInputRef.current?.click()}
            className={`group flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-dashed p-12 text-center transition-all duration-300 ${dragActive
                ? "border-accent bg-accent/5 scale-[1.02]"
                : "border-[var(--overlay-2)] bg-surface/30 hover:border-accent/40 hover:bg-surface/50"
              }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,video/*,.wav,.mp3,.m4a,.ogg,.flac,.opus,.webm,.mp4,.mov"
              className="hidden"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-surface to-[var(--overlay-1)] shadow-lg border border-[var(--overlay-2)] transition-transform duration-300 group-hover:scale-110 group-hover:shadow-accent/20">
              <UploadCloud className={`h-7 w-7 transition-colors ${dragActive ? "text-accent" : "text-muted group-hover:text-foreground"}`} />
            </div>
            <div className="mt-6 text-base font-bold text-foreground">
              {file ? (
                <span className="text-accent">{file.name}</span>
              ) : (
                "Drop an audio file or click to browse"
              )}
            </div>
            <p className="mt-2 text-sm text-muted max-w-[280px]">
              WAV, MP3, M4A, OGG, FLAC, OPUS, WEBM, MP4 supported
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold tracking-wide text-foreground/80 pl-1">YouTube URL</label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full rounded-2xl border border-[var(--overlay-2)] bg-[var(--overlay-3)] px-4 py-4 text-base outline-none shadow-inner transition-all focus:border-accent/50 focus:bg-surface/50 focus:ring-2 focus:ring-accent/20 placeholder:text-muted"
            />
          </div>
        )}
      </div>

      <div className="relative z-10 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-muted pl-1">AI Model</label>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="w-full rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-3 py-1.5 text-[12px] outline-none transition-all focus:border-accent/50 focus:ring-2 focus:ring-accent/20 appearance-none cursor-pointer"
          >
            {ASR_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.description}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-muted pl-1">Source Language</label>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="w-full rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-3 py-1.5 text-[12px] outline-none transition-all focus:border-accent/50 focus:ring-2 focus:ring-accent/20 appearance-none cursor-pointer"
          >
            {currentModel.languages.map((code) => (
              <option key={code} value={code}>
                {LANGUAGE_LABELS[code] ?? code}
              </option>
            ))}
          </select>
        </div>

        {currentModel.supportsTranslate || currentModel.supportsDiarization ? (
          <div className="col-span-1 sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            {currentModel.supportsTranslate && (
              <Toggle
                label="Translate to English"
                description="Whisper's native translation"
                checked={translate}
                onChange={setTranslate}
              />
            )}
            {currentModel.supportsDiarization && (
              <Toggle
                label="Speaker Diarization"
                description="Label who said what"
                checked={diarize}
                onChange={setDiarize}
              />
            )}
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="relative z-10 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm font-medium text-danger shadow-sm">
          {error}
        </div>
      ) : null}

      <div className="relative z-10 mt-2">
        <button
          onClick={submit}
          disabled={busy}
          className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-b from-accent to-[#00c97e] py-4 text-base font-bold text-accent-foreground shadow-[0_1px_0_rgba(255,255,255,0.3)_inset,0_12px_30px_-8px_rgba(0,226,142,0.5)] transition-all hover:scale-[1.02] hover:shadow-[0_1px_0_rgba(255,255,255,0.35)_inset,0_16px_40px_-10px_rgba(0,226,142,0.65)] active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Play className="h-5 w-5 fill-accent-foreground" />
          )}
          {busy ? "Starting Transcription..." : "Start Transcription"}
        </button>
      </div>
    </div>
  );
}

function ModeTab({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold transition-all duration-200 ${active
          ? "bg-surface text-foreground shadow-md border border-[var(--overlay-1)]"
          : "text-muted hover:text-foreground hover:bg-[var(--overlay-1)] border border-transparent"
        }`}
    >
      {icon}
      {children}
    </button>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="group flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-[var(--overlay-1)] bg-surface/40 p-4 transition-all hover:border-[var(--overlay-2)] hover:bg-surface/60">
      <input
        type="checkbox"
        className="sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div className="flex flex-col">
        <span className="text-sm font-bold text-foreground/90 group-hover:text-foreground">{label}</span>
        {description ? <span className="mt-0.5 text-xs text-muted/80">{description}</span> : null}
      </div>
      <div className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors duration-300 ease-in-out ${checked ? 'bg-accent' : 'bg-[var(--overlay-3)]'}`}>
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-300 ease-in-out ${checked ? "translate-x-6" : "translate-x-1"
            }`}
        />
      </div>
    </label>
  );
}

