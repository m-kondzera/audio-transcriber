"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Download, ChevronDown, Globe2, Clock, Mic2 } from "lucide-react";
import { RenameTitle } from "@/components/rename-title";
import { MoveToFolder } from "@/components/move-to-folder";
import { formatDuration } from "@/lib/format";

// TODO(slice2-t10): wire up DetailOverflow once it lands in the worktree
// Overflow button is intentionally omitted for now.

export function DetailHeader({
  transcript,
  onExportClick,
  speakerCount,
}: {
  transcript: {
    id: string;
    title: string;
    language: string | null;
    durationSec: number | null;
    translate: boolean;
    diarize: boolean;
    asrModel: string;
    folderId: string | null;
  };
  onExportClick: () => void;
  speakerCount: number; // 0 when unknown
}): React.JSX.Element {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-[var(--overlay-1)] bg-background/70 px-6 backdrop-blur-xl shadow-sm">
      {/* Back button */}
      <Link
        href="/library"
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] text-muted transition-all hover:bg-[var(--overlay-2)] hover:text-foreground hover:shadow-sm"
      >
        <ArrowLeft className="h-4 w-4" />
      </Link>

      {/* Title + meta chips */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="font-semibold tracking-tight text-[15px] text-foreground/90">
          <RenameTitle id={transcript.id} initialTitle={transcript.title} />
        </div>

        <div className="flex items-center gap-2 text-[10px] font-medium tracking-wide uppercase mt-0.5 text-muted/80">
          {/* Language */}
          {transcript.language ? (
            <>
              <Globe2 className="h-2.5 w-2.5 shrink-0" />
              <span>{transcript.language}</span>
              <span>·</span>
            </>
          ) : null}

          {/* Duration */}
          <Clock className="h-2.5 w-2.5 shrink-0" />
          <span className="font-mono bg-[var(--overlay-1)] px-1.5 py-0.5 rounded-md">
            {formatDuration(transcript.durationSec)}
          </span>

          {/* Speakers chip — only when known */}
          {speakerCount > 0 ? (
            <>
              <span>·</span>
              <span>{speakerCount} speakers</span>
            </>
          ) : null}

          {/* ASR model */}
          <span>·</span>
          <Mic2 className="h-2.5 w-2.5 shrink-0" />
          <span className="font-mono bg-[var(--overlay-1)] px-1.5 py-0.5 rounded-md text-muted/80">
            {transcript.asrModel}
          </span>

          {/* Translated badge */}
          {transcript.translate ? (
            <>
              <span>·</span>
              <span className="bg-[var(--overlay-1)] px-1.5 py-0.5 rounded-md text-accent">
                Translated
              </span>
            </>
          ) : null}

          {/* Diarized badge */}
          {transcript.diarize ? (
            <>
              <span>·</span>
              <span className="bg-[var(--overlay-1)] px-1.5 py-0.5 rounded-md text-teal-400">
                Diarized
              </span>
            </>
          ) : null}
        </div>
      </div>

      {/* Primary actions */}
      <div className="flex items-center gap-2">
        {/* Export button — ghost pill, prominent, matches design lines 49-57 */}
        <button
          onClick={onExportClick}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--overlay-2)] bg-[var(--overlay-1)] px-3.5 py-2 text-[13px] font-semibold text-foreground transition-colors hover:border-accent"
        >
          <Download className="h-3.5 w-3.5" />
          Export
          <ChevronDown className="h-3 w-3" />
        </button>

        {/* Move to folder */}
        <MoveToFolder id={transcript.id} currentFolderId={transcript.folderId} />
      </div>
    </header>
  );
}
