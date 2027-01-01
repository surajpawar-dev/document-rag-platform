import { apiConfig } from "./config";
import { requestJson } from "./http";

export type ConflictKind = "NUMBERS" | "OPPOSITE";

/** One document's side of a disagreement. */
export interface ConflictSide {
  documentId: string;
  fileName: string;
  title?: string;
  uploadedAt: string;
  versionNumber: number;
  chunkId: string;
  chunkOrder?: number;
  pageNumber?: number;
  /** The sentence that disagrees with the other side. */
  sentence: string;
  passage: string;
  /** Words of the sentence that differ from the other side, to highlight. */
  marks: string[];
}

export interface Conflict {
  kind: ConflictKind;
  reason: string;
  older: ConflictSide;
  newer: ConflictSide;
  closeness: number;
}

export interface ConflictReport {
  conflicts: Conflict[];
  documentsChecked: number;
  sentencesChecked: number;
  /** Some documents or passages were left out to keep the search quick. */
  limited: boolean;
}

/** Finds where the documents disagree; the newest documents when none are given. */
export function findConflicts(documentIds: string[], signal?: AbortSignal) {
  return requestJson<ConflictReport>(`${apiConfig.documentsBase}/documents/conflicts`, {
    method: "POST",
    body: JSON.stringify({ documentIds }),
    signal
  });
}

export const kindLabels: Record<ConflictKind, string> = {
  NUMBERS: "Different numbers",
  OPPOSITE: "Opposite statements"
};

export function sideName(side: ConflictSide) {
  return side.title ?? side.fileName;
}

function sideLine(side: ConflictSide) {
  const where = side.pageNumber == null ? sideName(side) : `${sideName(side)}, page ${side.pageNumber}`;
  return `  ${where} (${new Date(side.uploadedAt).toLocaleDateString()}): "${side.sentence}"`;
}

/** A plain-text list of the conflicts, to paste into an email or a ticket. */
export function conflictReport(report: ConflictReport) {
  const lines = [`Conflicts: ${report.conflicts.length} across ${report.documentsChecked} documents.`, ""];
  report.conflicts.forEach((conflict, index) => {
    lines.push(`${index + 1}. ${kindLabels[conflict.kind]}: ${conflict.reason}`);
    lines.push(sideLine(conflict.older));
    lines.push(sideLine(conflict.newer));
    lines.push("");
  });
  return lines.join("\n").trim();
}
