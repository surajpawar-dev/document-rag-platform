/** One message from a server-sent event stream. */
export interface SseFrame {
  event?: string;
  data: string;
}

/**
 * Reads a server-sent event stream until it ends, passing each message on. Keep-alive comments
 * and messages without data are skipped.
 */
export async function readEventStream(body: ReadableStream<Uint8Array>, onFrame: (frame: SseFrame) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    const frames = buffer.split(/\n\n/);
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const parsed = parseFrame(frame);
      if (parsed) onFrame(parsed);
    }
  }
}

function parseFrame(frame: string): SseFrame | null {
  let event: string | undefined;
  const data: string[] = [];
  for (const line of frame.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trim());
  }
  return data.length ? { event, data: data.join("\n") } : null;
}
