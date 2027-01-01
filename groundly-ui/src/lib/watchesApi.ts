import { notifyChanged } from "./changes";
import { apiConfig } from "./config";
import { requestJson } from "./http";
import type { Grounding, SearchMode, SourceChunk } from "./types";

/** A question someone watches, with its answer now and, once it changed, the answer before. */
export interface WatchedQuestion {
  id: string;
  question: string;
  mode: SearchMode;
  documentIds?: string[];
  answer: string;
  sources?: SourceChunk[];
  grounding?: Grounding;
  /** True from a change until it is marked as seen. */
  changed: boolean;
  previousAnswer?: string;
  previousSources?: SourceChunk[];
  previousGrounding?: Grounding;
  changedAt?: string;
  checkedAt?: string;
  createdAt: string;
}

export interface WatchCheck {
  watches: WatchedQuestion[];
  /** Questions asked again in this check. */
  checked: number;
  /** Questions with a changed answer not yet marked as seen. */
  changed: number;
}


const watchesUrl = `${apiConfig.queryBase}/api/v1/watches`;

export function listWatches() {
  return requestJson<WatchedQuestion[]>(watchesUrl);
}

export async function watchQuestion(question: string, mode: SearchMode, documentIds: string[]) {
  const watched = await requestJson<WatchedQuestion>(watchesUrl, {
    method: "POST",
    body: JSON.stringify({ question, mode, documentIds })
  });
  notifyChanged("watches");
  return watched;
}

export async function stopWatching(id: string) {
  await requestJson<void>(`${watchesUrl}/${encodeURIComponent(id)}`, { method: "DELETE" });
  notifyChanged("watches");
}

export async function markWatchSeen(id: string) {
  const watched = await requestJson<WatchedQuestion>(`${watchesUrl}/${encodeURIComponent(id)}/seen`, { method: "POST" });
  notifyChanged("watches");
  return watched;
}

/**
 * Asks the watched questions again where the documents may have changed. Without force, only the
 * questions not checked in the last few minutes are asked.
 */
export async function checkWatches(force = false, signal?: AbortSignal) {
  const result = await requestJson<WatchCheck>(`${watchesUrl}/check?force=${force}`, { method: "POST", signal });
  if (result.checked) notifyChanged("watches");
  return result;
}
