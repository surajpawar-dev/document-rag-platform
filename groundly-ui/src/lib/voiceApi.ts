import { authFetch } from "./auth";
import { apiConfig } from "./config";
import { ApiError, requestJson } from "./http";
import { readProblem } from "./problem";

/** Whether the query service can turn a recording into text, and its limits. */
export interface TranscriptionConfig {
  enabled: boolean;
  maxSeconds: number;
  maxBytes: number;
}

const OFF: TranscriptionConfig = { enabled: false, maxSeconds: 120, maxBytes: 10 * 1024 * 1024 };
let cached: Promise<TranscriptionConfig> | undefined;

/** Asked once per page load; a service without the endpoint counts as off. */
export function getTranscriptionConfig(): Promise<TranscriptionConfig> {
  cached ??= requestJson<TranscriptionConfig>(`${apiConfig.queryBase}/api/v1/transcriptions/config`).catch(() => OFF);
  return cached;
}

/** Sends a recording to the server and returns the words heard in it. */
export async function transcribe(audio: Blob, language: string, signal?: AbortSignal): Promise<string> {
  const extension = audio.type.includes("mp4") ? "m4a" : audio.type.includes("ogg") ? "ogg" : "webm";
  const form = new FormData();
  form.append("audio", audio, `question.${extension}`);
  if (language) form.append("language", language);
  const response = await authFetch(`${apiConfig.queryBase}/api/v1/transcriptions`, { method: "POST", body: form, signal });
  if (!response.ok) {
    const problem = await readProblem(response, "The recording could not be turned into text.");
    throw new ApiError(problem.message, response.status, problem);
  }
  const body = (await response.json()) as { text?: string };
  return body.text?.trim() ?? "";
}
