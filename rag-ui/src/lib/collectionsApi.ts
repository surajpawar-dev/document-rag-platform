import { apiConfig } from "./config";
import { requestJson } from "./http";
import type { CollectionRecord, Page } from "./types";

const collectionsUrl = `${apiConfig.documentsBase}/collections`;

export interface CollectionInput {
  name: string;
  description?: string;
  documentIds: string[];
}

export async function listCollections(): Promise<CollectionRecord[]> {
  const page = await requestJson<Page<CollectionRecord>>(`${collectionsUrl}?page=0&size=100`);
  return page.content;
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
