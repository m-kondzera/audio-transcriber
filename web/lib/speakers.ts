const SPEAKER_HEX = [
  "#00e28e", "#60a5fa", "#f472b6", "#fbbf24", "#a78bfa", "#34d399",
] as const;

export function speakerColor(speaker: string | null | undefined): string {
  if (!speaker) return "#a1a1aa";
  let hash = 0;
  for (const ch of speaker) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return SPEAKER_HEX[Math.abs(hash) % SPEAKER_HEX.length];
}

export function speakingPercentByTotal(
  segments: { start: number; end: number; speaker?: string | null }[],
  total: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (total <= 0) return out;
  for (const s of segments) {
    if (!s.speaker) continue;
    out[s.speaker] = (out[s.speaker] ?? 0) + Math.max(0, s.end - s.start);
  }
  for (const k of Object.keys(out)) out[k] = Math.round((out[k] / total) * 100);
  return out;
}

export function speakerLabel(id: string): string {
  // Placeholder: Slice 3 leaves rename as decorative, so just titleCase the id.
  const t = id.toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
