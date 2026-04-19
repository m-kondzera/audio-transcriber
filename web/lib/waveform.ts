// Deterministic "waveform" pattern per id so a row always renders the same
// bars. No audio analysis — pure visual filler keyed to the transcript id.
export function waveSeed(id: string, length = 40): number[] {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const bars: number[] = [];
  for (let i = 0; i < length; i++) {
    h = (h * 1103515245 + 12345) & 0x7fffffff;
    const v = 0.3 + ((h % 1000) / 1000) * 0.7;
    const env = Math.sin((i / length) * Math.PI) * 0.4 + 0.6;
    bars.push(v * env);
  }
  return bars;
}
