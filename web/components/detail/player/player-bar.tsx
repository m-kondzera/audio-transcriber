"use client";

import Link from "next/link";
import { ArrowLeft, Cpu, MoreHorizontal, Pause, Play, RotateCcw, RotateCw, FolderInput, VolumeX } from "lucide-react";
import type { MutableRefObject } from "react";
import { useState } from "react";
import { Dot } from "./dot";
import { Waveform } from "./waveform";
import { TransportButton } from "./transport-button";
import { SpeedControl } from "./speed-control";
import { OverflowMenu } from "./overflow-menu";
import { ExportQuickPopover } from "../export/export-popover";
import { MoveToFolderButton } from "@/components/move-to-folder";
import { formatDuration } from "@/lib/format";

type Ctl = {
  play: () => void;
  pause: () => void;
  seekTo: (sec: number) => void;
  setSpeed: (r: number) => void;
};

export function PlayerBar({
  transcriptId,
  title,
  lang,
  model,
  duration,
  durationSec,
  currentTime,
  playing,
  speed,
  waveRef,
  src,
  folderId,
  sourceType,
  sourceUrl,
  onBack,
  onTogglePlay,
  onSkip,
  onSpeedChange,
  onTimeUpdate,
  onPlayStateChange,
  onOpenBundleExport,
  onRegenerate,
  onRename,
  onDelete,
}: {
  transcriptId: string;
  title: string;
  lang: string | null;
  model: string;
  duration: string;
  durationSec: number;
  currentTime: number;
  playing: boolean;
  speed: number;
  waveRef: MutableRefObject<Ctl | null>;
  src: string;
  folderId: string | null;
  sourceType: string;
  sourceUrl: string | null;
  onBack?: () => void;
  onTogglePlay: () => void;
  onSkip: (delta: number) => void;
  onSpeedChange: (s: number) => void;
  onTimeUpdate: (sec: number) => void;
  onPlayStateChange: (playing: boolean) => void;
  onOpenBundleExport: () => void;
  onRegenerate: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const remaining = Math.max(0, durationSec - currentTime);
  const [audioMissing, setAudioMissing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  // Bumping the key remounts Waveform after a successful restore so its
  // HEAD preflight re-runs against the now-present R2 object instead of
  // trusting our stale `audioMissing=false`.
  const [waveformKey, setWaveformKey] = useState(0);
  const canRestore = sourceType === "youtube" && !!sourceUrl;
  const playbackDisabled = audioMissing;

  const handleRestore = async () => {
    if (restoring) return;
    setRestoring(true);
    setRestoreError(null);
    try {
      const res = await fetch(`/api/transcriptions/${transcriptId}/audio/restore`, {
        method: "POST",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || `restore failed (${res.status})`);
      }
      setAudioMissing(false);
      setWaveformKey((k) => k + 1);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : "restore failed");
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="px-6 pt-4 pb-3 sticky top-0 z-10"
      style={{
        background: "var(--surface)",
        borderBottom: "1px solid var(--border)",
      }}
    >
      {/* Row 1: title + meta + actions */}
      <div className="flex items-center gap-3 mb-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="h-8 w-8 flex items-center justify-center rounded-lg cursor-pointer hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
            aria-label="Back"
          >
            <ArrowLeft size={15} />
          </button>
        ) : (
          <Link
            href="/library"
            className="h-8 w-8 flex items-center justify-center rounded-lg cursor-pointer hover:bg-[var(--surface-2)]"
            style={{ color: "var(--muted)" }}
            aria-label="Back to library"
          >
            <ArrowLeft size={15} />
          </Link>
        )}
        <div className="min-w-0">
          <div
            className="text-[18px] font-semibold leading-tight tracking-tight truncate"
            style={{ color: "var(--fg)" }}
          >
            {title}
          </div>
          <div
            className="flex items-center gap-2.5 mt-0.5 text-[11px]"
            style={{ color: "var(--muted)" }}
          >
            <span className="font-mono">{(lang ?? "—").toUpperCase()}</span>
            <Dot />
            <span className="font-mono tabular-nums">{duration}</span>
            <Dot />
            <span className="font-mono truncate max-w-[260px]" title={model}>
              <Cpu size={10} style={{ marginRight: 4, marginBottom: -1, display: "inline-block" }} />
              {model}
            </span>
          </div>
        </div>
        <div className="flex-1" />
        <ExportQuickPopover transcriptId={transcriptId} />
        <MoveToFolderButton transcriptId={transcriptId} currentFolderId={folderId}>
          {(openMove) => (
            <button
              type="button"
              onClick={openMove}
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-lg text-[12px] font-medium transition-colors cursor-pointer bg-[var(--surface-2)] hover:bg-[var(--border)]"
              style={{
                border: "1px solid var(--border)",
                color: "var(--fg)",
              }}
            >
              <FolderInput size={13} style={{ color: "var(--muted)" }} />
              Move
            </button>
          )}
        </MoveToFolderButton>
        <OverflowMenu
          onRename={onRename}
          onDelete={onDelete}
          onRegenerate={onRegenerate}
          onOpenBundleExport={onOpenBundleExport}
        />
      </div>

      {/* Row 2: transport + waveform + speed */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1 shrink-0">
          <TransportButton
            icon={<RotateCcw size={14} />}
            onClick={() => onSkip(-10)}
            title="Back 10s"
            disabled={playbackDisabled}
          />
          <button
            type="button"
            onClick={onTogglePlay}
            disabled={playbackDisabled}
            className="h-11 w-11 flex items-center justify-center rounded-full transition-all cursor-pointer hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed"
            style={{
              background: "var(--accent)",
              color: "var(--accent-fg)",
              boxShadow:
                "0 1px 0 rgba(255,255,255,0.2) inset, 0 6px 16px -6px color-mix(in srgb, var(--accent) 60%, transparent)",
            }}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <Pause size={16} strokeWidth={2.5} /> : <Play size={16} strokeWidth={2.5} style={{ marginLeft: 2 }} />}
          </button>
          <TransportButton
            icon={<RotateCw size={14} />}
            onClick={() => onSkip(10)}
            title="Forward 10s"
            disabled={playbackDisabled}
          />
        </div>

        <div className="flex-1 min-w-0">
          {audioMissing ? (
            <AudioUnavailablePanel
              canRestore={canRestore}
              restoring={restoring}
              error={restoreError}
              onRestore={handleRestore}
            />
          ) : (
            <Waveform
              key={waveformKey}
              src={src}
              speed={speed}
              waveRef={waveRef}
              onReady={() => {}}
              onTimeUpdate={onTimeUpdate}
              onPlayStateChange={onPlayStateChange}
              onAudioMissing={() => setAudioMissing(true)}
            />
          )}
          <div
            className="flex items-center mt-1.5 font-mono text-[10.5px] tabular-nums"
            style={{ color: "var(--muted)" }}
          >
            <span>{formatDuration(currentTime)}</span>
            <div className="flex-1 text-center">
              <span
                className="px-2 py-0.5 rounded"
                style={{ background: "var(--surface-2)" }}
              >
                {playing ? (
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full mr-1.5 pulse-dot"
                    style={{ background: "var(--accent)" }}
                  />
                ) : null}
                {formatDuration(remaining)} remaining
              </span>
            </div>
            <span>{formatDuration(durationSec)}</span>
          </div>
        </div>

        <div className="shrink-0">
          <SpeedControl value={speed} onChange={onSpeedChange} />
        </div>
      </div>
    </div>
  );
}

function AudioUnavailablePanel({
  canRestore,
  restoring,
  error,
  onRestore,
}: {
  canRestore: boolean;
  restoring: boolean;
  error: string | null;
  onRestore: () => void;
}) {
  return (
    <div
      className="flex h-[44px] items-center justify-between gap-3 rounded-md px-3"
      style={{ background: "var(--surface-2)", border: "1px solid var(--border)" }}
    >
      <div className="flex min-w-0 items-center gap-2 text-[12px]" style={{ color: "var(--muted)" }}>
        <VolumeX size={13} />
        <span className="shrink-0">Audio unavailable</span>
        {error ? (
          <span className="truncate text-[11px]" style={{ color: "var(--danger)" }} title={error}>
            — {error}
          </span>
        ) : (
          <span className="truncate text-[11px]">
            — transcript intact; the WAV isn&rsquo;t in storage.
          </span>
        )}
      </div>
      {canRestore ? (
        <button
          type="button"
          onClick={onRestore}
          disabled={restoring}
          className="shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition-opacity disabled:opacity-50"
          style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
        >
          {restoring ? "Restoring…" : "Restore audio"}
        </button>
      ) : null}
    </div>
  );
}
