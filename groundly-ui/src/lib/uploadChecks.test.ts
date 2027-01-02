import { describe, expect, it } from "vitest";
import { contentFits, describeProblems, type FileProblem, findProblem, limitsFrom } from "./uploadChecks";

const MB = 1024 * 1024;

function pdf(size = 64) {
  const bytes = new Uint8Array(size).fill(0x41);
  bytes.set([0x25, 0x50, 0x44, 0x46, 0x2d]);
  return new File([bytes], "report.pdf", { type: "application/pdf" });
}

describe("upload checks", () => {
  it("passes a real-looking PDF within the limits", async () => {
    expect(await findProblem(pdf(), { maxFileSizeBytes: MB })).toBeNull();
  });

  it("refuses empty files", async () => {
    expect(await findProblem(new File([], "empty.txt"))).toBe("empty");
  });

  it("refuses a file over the size limit before reading it", async () => {
    expect(await findProblem(pdf(2048), { maxFileSizeBytes: 1024 })).toBe("too-large");
  });

  it("refuses a file larger than the storage left", async () => {
    expect(await findProblem(pdf(2048), { maxFileSizeBytes: MB, storageLeftBytes: 1000 })).toBe("no-room");
  });

  it("refuses a file whose contents don't match its extension", async () => {
    const program = new File([new Uint8Array([0x4d, 0x5a, 0, 0])], "invoice.pdf");
    expect(await findProblem(program)).toBe("wrong-content");
  });

  it("judges text by the absence of zero bytes", () => {
    expect(contentFits("notes.md", new TextEncoder().encode("# Notes"))).toBe(true);
    expect(contentFits("notes.txt", new Uint8Array([0x61, 0, 0x62]))).toBe(false);
    expect(contentFits("letter.docx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14]))).toBe(true);
  });

  it("reads the limits from the usage answer", () => {
    const base = { uploadsToday: 0, uploadLimit: 0, resetsAt: "" };
    expect(limitsFrom({ ...base, storageBytes: 100, storageLimitBytes: 0, maxFileSizeBytes: 50 })).toEqual({
      maxFileSizeBytes: 50,
      storageLeftBytes: undefined
    });
    expect(limitsFrom({ ...base, storageBytes: 100, storageLimitBytes: 300 })).toEqual({ maxFileSizeBytes: 0, storageLeftBytes: 200 });
  });

  it("names the skipped files in one sentence a kind", () => {
    const problems = new Map<FileProblem, string[]>([
      ["too-large", ["a.pdf", "b.pdf", "c.pdf", "d.pdf"]],
      ["wrong-content", ["e.pdf"]]
    ]);
    expect(describeProblems(problems, { maxFileSizeBytes: 1024 * MB })).toBe(
      "Skipped 4 files over the 1 GB limit: a.pdf, b.pdf, c.pdf and 1 more. Skipped 1 file whose contents don't match its file type: e.pdf."
    );
  });
});
