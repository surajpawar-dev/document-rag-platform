import { apiConfig } from "./config";
import { requestJson } from "./http";

export type ChangeKind = "CHANGED" | "ADDED" | "REMOVED";

/** A sentence as one version has it. */
export interface ChangeSide {
  sentence: string;
  /** Words the other version does not have, to highlight. */
  marks: string[];
  chunkId: string;
  chunkOrder?: number;
  pageNumber?: number;
  passage: string;
}

export interface SentenceChange {
  kind: ChangeKind;
  /** Such as "Was 3, now 5."; only for changed sentences. */
  reason?: string;
  before?: ChangeSide;
  after?: ChangeSide;
}

export interface VersionChanges {
  documentId: string;
  fileName: string;
  versionNumber: number;
  uploadedAt: string;
  previousDocumentId?: string;
  previousVersionNumber?: number;
  previousUploadedAt?: string;
  /** Whether both versions have been read, so the comparison is complete. */
  ready: boolean;
  summary: string;
  changed: number;
  added: number;
  removed: number;
  unchanged: number;
  changes: SentenceChange[];
  limited: boolean;
}

export interface AffectedAnswer {
  kind: "CHAT" | "SAVED";
  conversationId?: string;
  messageId?: string;
  title?: string;
  question?: string;
  answer?: string;
  answeredAt: string;
  /** Whether a passage the answer used holds a sentence that changed. */
  usedChangedPart: boolean;
  changedSentence?: string;
}

export interface AffectedAnswers {
  answers: AffectedAnswer[];
  affected: number;
  unaffected: number;
}

/** What differs between this version of a document and the one before it. */
export function getVersionChanges(documentId: string, signal?: AbortSignal) {
  return requestJson<VersionChanges>(`${apiConfig.documentsBase}/documents/${documentId}/changes`, { signal });
}

/** The sentences of the earlier version that an answer may have relied on and that are now different. */
export function changedSentences(changes: VersionChanges) {
  return changes.changes.flatMap((change) => (change.before ? [change.before.sentence] : [])).slice(0, 300);
}

/** The person's answers that used the earlier version, those that used a changed part first. */
export function findAffectedAnswers(previousDocumentId: string, sentences: string[], signal?: AbortSignal) {
  return requestJson<AffectedAnswers>(`${apiConfig.queryBase}/api/v1/answers/affected`, {
    method: "POST",
    body: JSON.stringify({ documentId: previousDocumentId, changedSentences: sentences }),
    signal
  });
}

/** Forgets the saved answers built from the earlier version, so the same question is answered afresh. */
export function forgetSavedAnswers(previousDocumentId: string) {
  return requestJson<{ forgotten: number }>(`${apiConfig.queryBase}/api/v1/answers/saved?documentId=${encodeURIComponent(previousDocumentId)}`, {
    method: "DELETE"
  });
}
