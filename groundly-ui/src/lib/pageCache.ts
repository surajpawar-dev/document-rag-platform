import type { Citation } from "./citations";
import { getPageChunks } from "./documentsApi";
import type { ChunkRecord } from "./types";

// Page text for the source viewer, kept for the visit so a page opens at once the second time.
// A request starts as soon as a finger or pointer lands on a source, a little before the tap ends.
const pages = new Map<string, Promise<ChunkRecord[]>>();
const MAX_PAGES = 40;

function keyOf(documentId: string, page: number) {
  return `${documentId}:${page}`;
}

/** The text of one page of a document, fetched once. A failed fetch is forgotten so it can be tried again. */
export function loadPage(documentId: string, page: number): Promise<ChunkRecord[]> {
  const key = keyOf(documentId, page);
  let loading = pages.get(key);
  if (!loading) {
    loading = getPageChunks(documentId, page).then((result) => result.content);
    loading.catch(() => pages.delete(key));
    if (pages.size >= MAX_PAGES) {
      const oldest = pages.keys().next().value;
      if (oldest !== undefined) pages.delete(oldest);
    }
    pages.set(key, loading);
  }
  return loading;
}

/** Starts loading the page a source points to, for a viewer that is about to open. */
export function prefetchSource(citation: Citation) {
  if (citation.page === undefined || citation.shared) return;
  void loadPage(citation.documentId, citation.page).catch(() => undefined);
}
