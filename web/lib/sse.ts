// Shared SSE frame parser — this loop used to be copy-pasted at every
// EventSource-less fetch-streaming call site.
//
// Yields the JSON payload of each `data:` frame; comment/keepalive frames and
// malformed JSON are skipped. The caller owns the reader: create it, pass it
// in, and cancel it for early termination (the generator then ends on the
// next read()).
export async function* sseEvents<T>(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): AsyncGenerator<T, void, void> {
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      let event: T;
      try {
        event = JSON.parse(payload) as T;
      } catch {
        continue;
      }
      yield event;
    }
  }
}
