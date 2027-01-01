import type { CollectionRecord, DocumentRecord, SearchScope } from "./types";

export const GENERAL_SCOPE: SearchScope = { mode: "GENERAL", documentIds: [], collectionId: "" };

/**
 * The scope a saved chat last used, checked against what the person still has: a deleted
 * collection falls back to the documents it held, and documents that are gone are dropped. When
 * nothing is left to search, the chat opens on General AI.
 */
export function restoreScope(saved: SearchScope, documents: DocumentRecord[], collections: CollectionRecord[]): SearchScope {
  if (saved.mode === "GENERAL" || saved.mode === "ALL_DOCUMENTS") {
    return { mode: saved.mode, documentIds: [], collectionId: "" };
  }
  if (saved.mode === "COLLECTION" && collections.some((collection) => collection.id === saved.collectionId)) {
    return { mode: "COLLECTION", documentIds: [], collectionId: saved.collectionId };
  }
  const known = new Set(documents.map((document) => document.id));
  const documentIds = saved.documentIds.filter((id) => known.has(id));
  return documentIds.length ? { mode: "SPECIFIC", documentIds, collectionId: "" } : GENERAL_SCOPE;
}
