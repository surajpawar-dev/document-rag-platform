import { authFetch } from "./auth";
import { apiConfig } from "./config";
import { readEventStream } from "./sse";
import type { ProcessingStatus } from "./types";

/** A document's progress, as the processing service sends it. */
export interface DocumentProgress {
  documentId: string;
  fileName: string;
  status: ProcessingStatus | string;
  /** From 0 to 100. */
  progress: number;
  chunkCount?: number;
  failureReason?: string;
  changedAt: string;
}

interface Handlers {
  onProgress: (progress: DocumentProgress) => void;
  /** Called each time the stream opens, so the caller can catch up on anything missed. */
  onConnected?: () => void;
}

const firstRetryMs = 1_000;
const longestRetryMs = 30_000;

/**
 * Listens for live progress on the signed-in person's documents until the signal aborts, opening
 * the stream again after it closes or fails. Stops for good when live progress is turned off.
 */
export async function watchDocumentProgress(handlers: Handlers, signal: AbortSignal) {
  let retryMs = firstRetryMs;
  while (!signal.aborted) {
    try {
      const response = await authFetch(`${apiConfig.documentsBase}/documents/events`, {
        signal,
        headers: { Accept: "text/event-stream, application/problem+json" }
      });
      if (response.status === 404) return;
      if (response.ok && response.body) {
        await readEventStream(response.body, (frame) => {
          if (frame.event === "ready") {
            retryMs = firstRetryMs;
            handlers.onConnected?.();
          } else if (frame.event === "status") {
            handlers.onProgress(JSON.parse(frame.data) as DocumentProgress);
          }
        });
      }
    } catch {
      if (signal.aborted) return;
    }
    await wait(retryMs, signal);
    retryMs = Math.min(retryMs * 2, longestRetryMs);
  }
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });
}
