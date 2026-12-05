export function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return "--:--";
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function formatTimestamp(sec: number): string {
  // HH:MM:SS.mmm for SRT/VTT
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s - h * 3600 - m * 60;
  const whole = Math.floor(r);
  const ms = Math.round((r - whole) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(whole).padStart(
    2,
    "0",
  )}.${String(ms).padStart(3, "0")}`;
}

export function formatRelative(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString();
}

export function relativeTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const diff = Math.max(0, Date.now() - d.getTime());
  const s = Math.floor(diff / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 30) return `${days}d ago`;
  const mo = Math.floor(days / 30);
  return `${mo}mo ago`;
}

// Locale-pinned thousands grouping: a bare toLocaleString() renders "1 852"
// on the server and "1,852" in the browser when their locales differ, which
// hydration-mismatches.
export function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

// Pipeline stage ids (api/pipeline.py) -> what to show next to a progress
// bar. The percentage restarts for every stage, so the label is what tells
// the user the job is advancing rather than looping.
const STAGE_LABELS: Record<string, string> = {
  starting: "Starting",
  download: "Downloading audio",
  normalize: "Preparing audio",
  transcribe: "Transcribing",
  diarize: "Identifying speakers",
  insights: "Generating summary",
  long_summary: "Writing detailed summary",
  translate_segments: "Translating transcript",
  translate_insights: "Translating summary",
};

export function stageLabel(stage: string | null | undefined): string {
  return STAGE_LABELS[stage ?? "starting"] ?? "Processing";
}
