"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { UploadCloud, Link as LinkIcon, Loader2 } from "lucide-react";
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
    } catch {}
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        LS_KEY,
        JSON.stringify({ model, language, translate, diarize }),
      );
    } catch {}
  }, [model, language, translate, diarize]);

  const currentModel = getModel(model);

  // If the user's saved language isn't valid for the selected model, reset it.
  useEffect(() => {
    if (!currentModel.languages.includes(language)) {
      setLanguage(currentModel.languages[0] ?? "multi");
    }
    if (translate && !currentModel.supportsTranslate) setTranslate(false);
    if (diarize && !currentModel.supportsDiarization) setDiarize(false);
  }, [currentModel, language, translate, diarize]);

  const onDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  }, []);

  const submit = async () => {
    setError(null);

    if (mode === "upload" && !file) {
      setError("Pick an audio file first.");
      return;
    }
    if (mode === "youtube" && !url.trim()) {
      setError("Paste a YouTube URL.");
      return;
    }

    setBusy(true);
    try {
      let sourcePath: string | undefined;
      let sourceName: string | undefined;

      if (mode === "upload" && file) {
        const form = new FormData();
        form.append("file", file);
        const up = await fetch("/api/upload", { method: "POST", body: form });
        if (!up.ok) throw new Error((await up.text()) || "upload failed");
        const uploaded = (await up.json()) as { sourcePath: string; sourceName: string };
        sourcePath = uploaded.sourcePath;
        sourceName = uploaded.sourceName;
      }

      const create = await fetch("/api/transcriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceType: mode,
          sourcePath,
          sourceUrl: mode === "youtube" ? url.trim() : undefined,
          sourceName,
          title: sourceName?.replace(/\.[^.]+$/, "") || undefined,
          language,
          translate,
          diarize,
          asrModel: model,
        }),
      });
      if (!create.ok) throw new Error((await create.text()) || "create failed");
      const { id } = (await create.json()) as { id: string };
      router.push(`/t/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "unknown error");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-2">
        <ModeTab
          active={mode === "upload"}
          onClick={() => setMode("upload")}
          icon={<UploadCloud className="h-4 w-4" />}
        >
          Upload file
        </ModeTab>
        <ModeTab
          active={mode === "youtube"}
          onClick={() => setMode("youtube")}
          icon={<LinkIcon className="h-4 w-4" />}
        >
          YouTube URL
        </ModeTab>
      </div>

      {mode === "upload" ? (
        <div
          onDrop={onDrop}
          onDragOver={(e) => e.preventDefault()}
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-xl border-2 border-dashed border-border bg-surface p-10 text-center transition hover:border-accent"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,video/*,.wav,.mp3,.m4a,.ogg,.flac,.opus,.webm,.mp4,.mov"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-background">
            <UploadCloud className="h-5 w-5 text-muted" />
          </div>
          <div className="mt-4 text-sm font-medium">
            {file ? file.name : "Drop an audio file or click to browse"}
          </div>
          <p className="mt-1 text-xs text-muted">
            WAV, MP3, M4A, OGG, FLAC, OPUS, WEBM, MP4 — we'll convert for you
          </p>
        </div>
      ) : (
        <div>
          <label className="block text-sm font-medium">YouTube URL</label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="mt-2 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none transition focus:border-accent"
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm lg:col-span-2">
          <span className="text-xs uppercase tracking-wide text-muted">Model</span>
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none transition focus:border-accent"
          >
            {ASR_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} — {m.description}
              </option>
            ))}
          </select>
        </label>

        <label className="text-sm lg:col-span-2">
          <span className="text-xs uppercase tracking-wide text-muted">Source language</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none transition focus:border-accent"
          >
            {currentModel.languages.map((code) => (
              <option key={code} value={code}>
                {LANGUAGE_LABELS[code] ?? code}
              </option>
            ))}
          </select>
        </label>

        {currentModel.supportsTranslate ? (
          <Toggle
            label="Translate to English"
            description="Whisper's translate task"
            checked={translate}
            onChange={setTranslate}
          />
        ) : null}

        {currentModel.supportsDiarization ? (
          <Toggle
            label="Speaker diarization"
            description="Label who said what"
            checked={diarize}
            onChange={setDiarize}
          />
        ) : null}
      </div>

      {error ? (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          {error}
        </div>
      ) : null}

      <div className="flex items-center justify-end">
        <button
          onClick={submit}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition hover:opacity-90 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Transcribe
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
      className={
        "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition " +
        (active
          ? "bg-surface text-foreground"
          : "text-muted hover:bg-surface hover:text-foreground")
      }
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
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-surface p-3 transition hover:border-foreground/20">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description ? <span className="block text-xs text-muted">{description}</span> : null}
      </span>
    </label>
  );
}
