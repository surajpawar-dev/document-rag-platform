import { describe, expect, it } from "vitest";
import { citationsOfLink, fileNameOf, groupCitations, linkCitations, trailingPunctuationOf, withoutCitationMarks } from "./citations";
import type { SourceChunk } from "./types";

function chunk(chunkId: string, metadata: Record<string, unknown>, score = 0.5, documentId = "doc-1"): SourceChunk {
  return { documentId, chunkId, chunkOrder: 0, content: `text of ${chunkId}`, score, metadata };
}

describe("groupCitations", () => {
  it("keeps the numbers the answer gave each source", () => {
    const groups = groupCitations([
      chunk("a", { citation: 2, source: "doc-1/report.pdf", pageNumber: 4 }),
      chunk("b", { citation: 1, source: "doc-1/report.pdf", pageNumber: 1 })
    ]);
    expect(groups.map((group) => [group.number, group.page, group.fileName])).toEqual([
      [1, 1, "report.pdf"],
      [2, 4, "report.pdf"]
    ]);
  });

  it("numbers older answers by page, so passages of one page share a number", () => {
    const groups = groupCitations([
      chunk("a", { pageNumber: 3 }, 0.4),
      chunk("b", { pageNumber: 3 }, 0.9),
      chunk("c", { pageNumber: 7 }, 0.2)
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].passages.map((passage) => passage.chunkId)).toEqual(["a", "b"]);
    expect(groups[0].bestScore).toBe(0.9);
    expect(groups[1].number).toBe(2);
  });

  it("lists a passage once even when it comes back twice", () => {
    const groups = groupCitations([chunk("a", { citation: 1 }), chunk("a", { citation: 1 })]);
    expect(groups[0].passages).toHaveLength(1);
  });
});

describe("fileNameOf", () => {
  it("uses the end of the storage path", () => {
    expect(fileNameOf(chunk("a", { source: "abc/notes/plan.md" }))).toBe("plan.md");
  });

  it("falls back to a short document name", () => {
    expect(fileNameOf(chunk("a", {}, 0.5, "1234567890abcdef"))).toBe("Document 12345678");
  });
});

describe("linkCitations", () => {
  const known = new Set([1, 2, 3]);

  it("turns marks into links that carry the word before and the punctuation after", () => {
    expect(linkCitations("Revenue grew [1].", known)).toBe('Revenue [grew](#cite-1 ".")');
  });

  it("links a list of numbers", () => {
    expect(linkCitations("as shown [1, 3]", known)).toBe("as [shown](#cite-1,3)");
  });

  it("leaves marks for sources it does not have, and ordinary links", () => {
    expect(linkCitations("see [9] and [docs](https://example.com)", known)).toBe("see [9] and [docs](https://example.com)");
  });
});

describe("citation links", () => {
  it("reads the numbers back from a link", () => {
    expect(citationsOfLink("#cite-2,3")).toEqual([2, 3]);
    expect(citationsOfLink("https://example.com")).toEqual([]);
    expect(citationsOfLink("#cite-0")).toEqual([]);
  });

  it("keeps only punctuation as the trailing text", () => {
    expect(trailingPunctuationOf(".")).toBe(".");
    expect(trailingPunctuationOf("not punctuation")).toBe("");
  });

  it("drops marks for previews", () => {
    expect(withoutCitationMarks("It rose [1] and fell [2, 3].")).toBe("It rose and fell.");
  });
});
