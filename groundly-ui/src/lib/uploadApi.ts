import { authSendWithProgress } from "./auth";
import { contentTypeOf, withContentType } from "./fileTypes";
import { apiConfig } from "./config";
import { ApiError, requestJson } from "./http";
import { readProblem } from "./problem";
import { sendWithProgress, toResponse } from "./sendWithProgress";
import type { FileMetadataResponse, InitiateUploadResponse } from "./types";

export async function initiateUpload(file: File, title: string, uploadedBy: string, checksum?: string) {
  return requestJson<InitiateUploadResponse>(`${apiConfig.uploadBase}/api/uploads/initiate`, {
    method: "POST",
    body: JSON.stringify({
      bookId: "default",
      title,
      fileName: file.name,
      contentType: contentTypeOf(file),
      size: file.size,
      uploadedBy,
      checksum,
      idempotencyKey: `${file.name}-${file.size}-${Date.now()}`
    })
  });
}

export async function uploadContent(fileId: string, file: File, onProgress?: (share: number) => void) {
  const formData = new FormData();
  formData.append("file", withContentType(file));

  const response = toResponse(
    await authSendWithProgress(`${apiConfig.uploadBase}/api/uploads/${fileId}/content`, {
      method: "POST",
      body: formData,
      onProgress
    })
  );

  if (!response.ok) {
    const problem = await readProblem(response, `Upload failed with status ${response.status}`);
    throw new ApiError(problem.message, response.status, problem);
  }

  return response.json() as Promise<FileMetadataResponse>;
}

export function completeUpload(fileId: string) {
  return requestJson<FileMetadataResponse>(`${apiConfig.uploadBase}/api/uploads/${fileId}/complete`, {
    method: "POST"
  });
}

export function getUploadMetadata(fileId: string) {
  return requestJson<FileMetadataResponse>(`${apiConfig.uploadBase}/api/uploads/${fileId}`);
}

async function sha256Hex(file: File): Promise<string | undefined> {
  // crypto.subtle only exists in secure contexts (https or localhost).
  if (!globalThis.crypto?.subtle) {
    return undefined;
  }
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

async function uploadToPresignedUrl(uploadUrl: string, file: File, onProgress?: (share: number) => void) {
  // No token on purpose: the presigned URL carries its own signature and must not get the token.
  const sent = await sendWithProgress(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentTypeOf(file) },
    body: file,
    onProgress
  });
  if (sent.status < 200 || sent.status >= 300) {
    throw new Error(`Upload to storage failed with status ${sent.status}`);
  }
}

/**
 * Uploads a document (PDF, Word, text, Markdown or HTML) with the strategy the upload service picks for its size:
 * small files go through the service, larger ones straight to S3 with a presigned URL.
 */
export async function uploadDocument(file: File, title: string, uploadedBy: string, onProgress?: (share: number) => void) {
  const checksum = await sha256Hex(file);
  const initiated = await initiateUpload(file, title, uploadedBy, checksum);

  switch (initiated.strategy) {
    case "BACKEND":
      return uploadContent(initiated.fileId, file, onProgress);
    case "DIRECT_S3":
      if (!initiated.uploadUrl) {
        throw new Error("The upload service did not return an upload URL.");
      }
      if (!checksum) {
        throw new Error("Large uploads need the page to be opened on https or localhost.");
      }
      await uploadToPresignedUrl(initiated.uploadUrl, file, onProgress);
      return completeUpload(initiated.fileId);
    default:
      throw new Error("Files this large need a multipart upload, which the UI does not support yet.");
  }
}

/** Has the upload service fetch a web page or a shared Google Drive file and index it like an upload. */
export function importFromLink(url: string, title: string | undefined, uploadedBy: string) {
  return requestJson<FileMetadataResponse>(`${apiConfig.uploadBase}/api/uploads/import`, {
    method: "POST",
    body: JSON.stringify({ url, title: title || undefined, uploadedBy })
  });
}
