import { describe, expect, it } from "vitest";
import { readEventStream, type SseFrame } from "./sse";

function stream(...parts: string[]) {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      parts.forEach((part) => controller.enqueue(encoder.encode(part)));
      controller.close();
    }
  });
}

describe("readEventStream", () => {
  it("joins messages split across chunks and skips keep-alives", async () => {
    const frames: SseFrame[] = [];
    await readEventStream(stream("event: token\ndata: Hel", "lo\n\n: keep-alive\n\n", "data: {\"done\":true}\r\n\r\n"), (frame) =>
      frames.push(frame)
    );
    expect(frames).toEqual([
      { event: "token", data: "Hello" },
      { event: undefined, data: '{"done":true}' }
    ]);
  });

  it("joins a message's data lines", async () => {
    const frames: SseFrame[] = [];
    await readEventStream(stream("data: one\ndata: two\n\n"), (frame) => frames.push(frame));
    expect(frames).toEqual([{ event: undefined, data: "one\ntwo" }]);
  });
});
