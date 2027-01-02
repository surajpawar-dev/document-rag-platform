import { describe, expect, it } from "vitest";
import { groundingLine, groundingSummary } from "./grounding";
import type { GroundingLevel } from "./types";

describe("groundingSummary", () => {
  it("counts backed sentences", () => {
    expect(groundingSummary({ level: "PARTIAL", score: 60, supportedSentences: 3, checkedSentences: 5 })).toEqual({
      label: "Partly backed",
      detail: "3 of 5 sentences found in the sources"
    });
  });

  it("uses the singular for one sentence", () => {
    expect(groundingSummary({ level: "STRONG", score: 100, supportedSentences: 1, checkedSentences: 1 })?.detail).toBe(
      "1 of 1 sentence found in the sources"
    );
  });

  it("says nothing was made up when the documents have no answer", () => {
    expect(groundingSummary({ level: "NOT_FOUND", supportedSentences: 0, checkedSentences: 0 })?.detail).toBe("Nothing was made up");
  });

  it("shows nothing for an unchecked or unknown level", () => {
    expect(groundingSummary(undefined)).toBeUndefined();
    expect(groundingSummary({ level: "SOMETHING_NEW" as GroundingLevel, supportedSentences: 0, checkedSentences: 0 })).toBeUndefined();
  });
});

describe("groundingLine", () => {
  it("adds the score for an export", () => {
    expect(groundingLine({ level: "STRONG", score: 86, supportedSentences: 6, checkedSentences: 7 })).toBe(
      "Backed by your documents (86/100, 6 of 7 sentences found in the sources)"
    );
  });
});
