export type Chapter = { title: string; start: number; end: number };
export type Highlight = { text: string; start: number; end: number };

export function parseChapters(raw: string | null | undefined): Chapter[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data)
      ? data.map((c) => ({
          title: String(c.title ?? ""),
          start: Number(c.start ?? 0),
          end: Number(c.end ?? 0),
        }))
      : [];
  } catch {
    return [];
  }
}

export function parseHighlights(raw: string | null | undefined): Highlight[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    return Array.isArray(data)
      ? data.map((h) => ({
          text: String(h.text ?? ""),
          start: Number(h.start ?? 0),
          end: Number(h.end ?? 0),
        }))
      : [];
  } catch {
    return [];
  }
}
