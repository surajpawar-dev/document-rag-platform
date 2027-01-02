import { describe, expect, it } from "vitest";
import { ACCEPTED_FILE_TYPES, contentTypeOf, isAcceptedFile, withContentType } from "./fileTypes";

describe("file types", () => {
  it("accepts the upload service's types whatever the case", () => {
    expect(isAcceptedFile(new File(["x"], "Report.PDF"))).toBe(true);
    expect(isAcceptedFile(new File(["x"], "notes.markdown"))).toBe(true);
    expect(isAcceptedFile(new File(["x"], "setup.exe"))).toBe(false);
    expect(isAcceptedFile(new File(["x"], "README"))).toBe(false);
  });

  it("takes the type from the extension, since browsers often leave it out", () => {
    expect(contentTypeOf(new File(["x"], "plan.md"))).toBe("text/markdown");
    expect(contentTypeOf(new File(["x"], "data.bin", { type: "application/x-thing" }))).toBe("application/x-thing");
    expect(contentTypeOf(new File(["x"], "data.bin"))).toBe("application/octet-stream");
  });

  it("relabels a file only when its type is wrong", () => {
    const right = new File(["x"], "a.txt", { type: "text/plain" });
    expect(withContentType(right)).toBe(right);
    const relabelled = withContentType(new File(["x"], "a.md"));
    expect(relabelled.type).toBe("text/markdown");
    expect(relabelled.name).toBe("a.md");
  });

  it("lists extensions and types once each for the file picker", () => {
    const parts = ACCEPTED_FILE_TYPES.split(",");
    expect(new Set(parts).size).toBe(parts.length);
    expect(parts).toContain(".docx");
    expect(parts).toContain("text/html");
  });
});
