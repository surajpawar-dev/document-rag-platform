import { apiConfig } from "./config";
import { requestJson } from "./http";

/** Upload use today, as the upload service counts it. A limit of 0 means there is none. */
export interface UploadUsage {
  uploadsToday: number;
  uploadLimit: number;
  storageBytes: number;
  storageLimitBytes: number;
  resetsAt: string;
  /** The largest single file; missing from older upload services. */
  maxFileSizeBytes?: number;
}

/** Questions asked today, as the query service counts them. A limit of 0 means there is none. */
export interface QuestionUsage {
  questionsToday: number;
  questionLimit: number;
  resetsAt: string;
}

export function getUploadUsage() {
  return requestJson<UploadUsage>(`${apiConfig.uploadBase}/api/uploads/usage`);
}

export function getQuestionUsage() {
  return requestJson<QuestionUsage>(`${apiConfig.queryBase}/api/v1/usage`);
}
