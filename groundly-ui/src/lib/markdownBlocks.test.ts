import { describe, expect, it } from "vitest";
import { splitBlocks } from "./markdownBlocks";

describe("splitBlocks", () => {
  it("splits at blank lines between paragraphs", () => {
    expect(splitBlocks("First.\n\nSecond.")).toEqual(["First.", "Second."]);
  });

  it("keeps a code block with blank lines in one piece", () => {
    const code = "```js\nconst a = 1;\n\nconst b = 2;\n```";
    expect(splitBlocks(`Intro\n\n${code}\n\nAfter`)).toEqual(["Intro", code, "After"]);
  });

  it("keeps a loose list together", () => {
    const list = "- one\n\n- two\n\n  more of two";
    expect(splitBlocks(list)).toEqual([list]);
  });

  it("gives the answer back when joined", () => {
    const answer = "# Title\n\nText with *words*.\n\n1. a\n2. b\n\n> quote";
    expect(splitBlocks(answer).join("\n\n")).toBe(answer);
  });

  it("treats an unfinished code block as the last block", () => {
    expect(splitBlocks("Intro\n\n```py\nprint(1)\n\nprint(2)")).toEqual(["Intro", "```py\nprint(1)\n\nprint(2)"]);
  });
});
