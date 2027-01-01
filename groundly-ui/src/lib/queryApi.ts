import { authFetch } from "./auth";
import { readProblem } from "./problem";
import { apiConfig } from "./config";
import { readEventStream } from "./sse";
import type { BackendQueryRequest, ChatRequestPayload, QueryStreamEvent } from "./types";

function toBackendQueryRequest(payload: ChatRequestPayload): BackendQueryRequest {
  return {
    question: payload.question,
    mode: payload.mode,
    includeSources: payload.mode !== "GENERAL",
    topK: payload.mode === "GENERAL" ? undefined : 8,
    documentIds: payload.mode === "SPECIFIC" || payload.mode === "COLLECTION" ? payload.documentIds : [],
    conversationId: payload.conversationId,
    fresh: payload.fresh || undefined,
    collectionId: payload.mode === "COLLECTION" && payload.collectionId ? payload.collectionId : undefined
  };
}

export async function streamQuery(
  payload: ChatRequestPayload,
  onEvent: (event: QueryStreamEvent) => void,
  signal?: AbortSignal
) {
  const response = await authFetch(`${apiConfig.queryBase}/api/v1/query/stream`, {
    method: "POST",
    signal,
    headers: {
      Accept: "text/event-stream",
      "Content-Type": "application/json"
    },
    body: JSON.stringify(toBackendQueryRequest(payload))
  });

  if (response.status === 401) {
    throw new Error("Your session has ended. Sign in again to keep chatting.");
  }
  if (!response.ok) {
    const problem = await readProblem(response, `Unable to start chat stream. Status ${response.status}`);
    throw new Error(problem.message);
  }
  if (!response.body) {
    throw new Error("Unable to start chat stream.");
  }

  await readEventStream(response.body, (frame) => {
    if (frame.data === "[DONE]") {
      onEvent({ type: "done" });
      return;
    }
    onEvent(JSON.parse(frame.data) as QueryStreamEvent);
  });
}
