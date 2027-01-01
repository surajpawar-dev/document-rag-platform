import { apiConfig } from "./config";
import { requestJson } from "./http";
import type { CollectionRecord, Page } from "./types";

const collectionsUrl = `${apiConfig.documentsBase}/collections`;

export interface CollectionInput {
  name: string;
  description?: string;
  documentIds: string[];
}

/** Your own collections followed by those teammates shared with you, which are read-only. */
export async function listCollections(): Promise<CollectionRecord[]> {
  const [own, shared] = await Promise.all([
    requestJson<Page<CollectionRecord>>(`${collectionsUrl}?page=0&size=100`),
    requestJson<Page<CollectionRecord>>(`${collectionsUrl}/shared?page=0&size=100`).catch(() => null)
  ]);
  return [...own.content, ...(shared?.content ?? []).map((collection) => ({ ...collection, readOnly: true }))];
}

export function shareCollection(id: string, email: string) {
  return requestJson<CollectionRecord>(`${collectionsUrl}/${id}/shares`, { method: "POST", body: JSON.stringify({ email }) });
}

/** Stops sharing with a teammate, or, for a collection shared with you, leaves it. */
export function unshareCollection(id: string, email: string) {
  return requestJson<void>(`${collectionsUrl}/${id}/shares?email=${encodeURIComponent(email)}`, { method: "DELETE" });
}

export function createCollection(input: CollectionInput) {
  return requestJson<CollectionRecord>(collectionsUrl, { method: "POST", body: JSON.stringify(input) });
}

export function updateCollection(id: string, input: CollectionInput) {
  return requestJson<CollectionRecord>(`${collectionsUrl}/${id}`, { method: "PUT", body: JSON.stringify(input) });
}

export function deleteCollection(id: string) {
  return requestJson<void>(`${collectionsUrl}/${id}`, { method: "DELETE" });
}
