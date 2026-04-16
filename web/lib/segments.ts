export type Word = {
  start: number;
  end: number;
  word: string;
  confidence?: number;
  speaker?: string | null;
};

export type Segment = {
  start: number;
  end: number;
  text: string;
  speaker?: string | null;
  words?: Word[];
};

export function parseSegments(raw: string | null | undefined): Segment[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as Segment[]) : [];
  } catch {
    return [];
  }
}
