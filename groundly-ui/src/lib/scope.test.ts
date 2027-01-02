import { describe, expect, it } from "vitest";
import { GENERAL_SCOPE, restoreScope } from "./scope";
import type { CollectionRecord, DocumentRecord } from "./types";

const documents = [{ id: "d1" }, { id: "d2" }] as DocumentRecord[];
const collections = [{ id: "c1", name: "Contracts", documentIds: ["d1"], createdAt: "2026-12-01" }] as CollectionRecord[];

describe("restoreScope", () => {
  it("keeps a collection that still exists", () => {
    expect(restoreScope({ mode: "COLLECTION", documentIds: [], collectionId: "c1" }, documents, collections)).toEqual({
      mode: "COLLECTION",
      documentIds: [],
      collectionId: "c1"
    });
  });

  it("drops documents that are gone", () => {
    expect(restoreScope({ mode: "SPECIFIC", documentIds: ["d2", "gone"], collectionId: "" }, documents, collections)).toEqual({
      mode: "SPECIFIC",
      documentIds: ["d2"],
      collectionId: ""
    });
  });

  it("opens on General when nothing is left to search", () => {
    expect(restoreScope({ mode: "SPECIFIC", documentIds: ["gone"], collectionId: "" }, documents, collections)).toEqual(GENERAL_SCOPE);
  });

  it("keeps all documents as it was", () => {
    expect(restoreScope({ mode: "ALL_DOCUMENTS", documentIds: ["d1"], collectionId: "x" }, documents, collections)).toEqual({
      mode: "ALL_DOCUMENTS",
      documentIds: [],
      collectionId: ""
    });
  });
});
