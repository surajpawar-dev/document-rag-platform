import { apiConfig } from "./config";
import { authFetch } from "./auth";
import { ApiError, requestJson } from "./http";
import { readProblem } from "./problem";
import type { ChunkRecord, DocumentRecord, DocumentResponse, DocumentStatusResponse, Page } from "./types";

/** The most the service returns in one page. */
const largestPage = 100;

export function processDocument(input: {
  fileName: string;
  s3Bucket: string;
  s3Key: string;
  checksum: string;
  language?: string;
}) {
  return requestJson<DocumentResponse>(`${apiConfig.documentsBase}/documents/process`, {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export function getDocument(documentId: string) {
  return requestJson<DocumentResponse>(`${apiConfig.documentsBase}/documents/${documentId}`);
}

export function getDocumentStatus(documentId: string) {
  return requestJson<DocumentStatusResponse>(`${apiConfig.documentsBase}/documents/${documentId}/status`);
}

export function reprocessDocument(documentId: string) {
  return requestJson<DocumentResponse>(`${apiConfig.documentsBase}/documents/${documentId}/reprocess`, {
    method: "POST"
  });
}

export function getDocumentChunks(documentId: string, page = 0, size = 50) {
  return requestJson<Page<ChunkRecord>>(`${apiConfig.documentsBase}/documents/${documentId}/chunks?page=${page}&size=${size}`);
}

/** The chunks found on one page of a document. */
export function getPageChunks(documentId: string, pageNumber: number) {
  return requestJson<Page<ChunkRecord>>(
    `${apiConfig.documentsBase}/documents/${documentId}/chunks?page=0&size=${largestPage}&pageNumber=${pageNumber}`
  );
}

/** The original uploaded file, as a link the page can show or download. Revoke it when done. */
export async function openDocumentFile(documentId: string) {
  const response = await authFetch(`${apiConfig.documentsBase}/documents/${documentId}/file`);
  if (!response.ok) {
    const problem = await readProblem(response, `Request failed with status ${response.status}`);
    throw new ApiError(problem.message, response.status, problem);
  }
  const blob = await response.blob();
  return { url: URL.createObjectURL(blob), type: blob.type };
}

/** Your documents, newest first. */
export async function listDocuments(): Promise<DocumentRecord[]> {
  const page = await requestJson<Page<DocumentResponse>>(`${apiConfig.documentsBase}/documents?page=0&size=${largestPage}`);
  return page.content.map(toRecord);
}

/** Removes a document, its search entries and its stored file. Only its owner can. */
export function deleteDocument(documentId: string) {
  return requestJson<void>(`${apiConfig.documentsBase}/documents/${documentId}`, { method: "DELETE" });
}

export function toRecord(document: DocumentResponse): DocumentRecord {
  const title = document.metadata?.title;
  return {
    id: document.id,
    fileName: document.fileName,
    title: typeof title === "string" ? title : undefined,
    uploadDate: document.createdAt,
    processingStatus: document.processingStatus,
    contentType: document.contentType,
    checksum: document.checksum,
    s3Bucket: document.sourceBucket,
    s3Key: document.sourceKey,
    language: document.language,
    chunkCount: document.chunkCount,
    failureReason: document.failureReason
  };
}
