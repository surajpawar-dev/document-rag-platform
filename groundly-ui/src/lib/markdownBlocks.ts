// A growing answer is split into its finished top-level blocks and the one still being written,
// so each word that arrives only redraws the last block. A split is made only where the two sides
// cannot affect each other: at a blank line outside code, followed by a line that starts at the
// left edge and does not continue a list.
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const INDENTED = /^\s/;
const LIST_ITEM = /^([-*+]|\d{1,9}[.)])(\s|$)/;

/** The answer's top-level blocks, in order. Joined back with blank lines they give the answer again. */
export function splitBlocks(markdown: string): string[] {
  const lines = markdown.split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  let fence: string | null = null;
  let afterBlank = false;

  for (const line of lines) {
    const fenceMatch = FENCE.exec(line);
    if (fence) {
      current.push(line);
      if (fenceMatch && fenceMatch[1][0] === fence[0] && fenceMatch[1].length >= fence.length && line.trim() === fenceMatch[1]) fence = null;
      continue;
    }
    if (line.trim() === "") {
      current.push(line);
      afterBlank = true;
      continue;
    }
    if (afterBlank && current.some((kept) => kept.trim() !== "") && !INDENTED.test(line) && !LIST_ITEM.test(line)) {
      blocks.push(current.join("\n").replace(/\n+$/, ""));
      current = [];
    }
    afterBlank = false;
    if (fenceMatch) fence = fenceMatch[1];
    current.push(line);
  }
  if (current.length) blocks.push(current.join("\n"));
  return blocks;
}
