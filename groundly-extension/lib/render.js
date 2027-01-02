// Draws an answer with DOM calls only, never as HTML, so nothing in an answer can run as code.
// It understands the little Markdown that answers use: paragraphs, lists, bold, inline code,
// headings and the citation marks "[2]" and "[1, 3]".

import { splitCitations } from "./groundly.js";

const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s+/;
const HEADING = /^#{1,6}\s+/;

/**
 * Fills `target` with the answer. `onCitation(number, element)` is called for each citation mark
 * so the caller can link it to its source.
 */
export function renderAnswer(target, text, onCitation) {
  const page = target.ownerDocument;
  target.replaceChildren();
  for (const block of String(text).replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    const lines = block.split("\n").filter((line) => line.trim());
    if (lines.length === 0) continue;
    if (lines.every((line) => LIST_ITEM.test(line))) {
      const ordered = /^\s*\d/.test(lines[0]);
      const list = page.createElement(ordered ? "ol" : "ul");
      for (const line of lines) {
        const item = page.createElement("li");
        appendInline(item, line.replace(LIST_ITEM, ""), onCitation);
        list.append(item);
      }
      target.append(list);
    } else if (lines.length === 1 && HEADING.test(lines[0])) {
      const heading = page.createElement("h3");
      appendInline(heading, lines[0].replace(HEADING, ""), onCitation);
      target.append(heading);
    } else {
      const paragraph = page.createElement("p");
      lines.forEach((line, index) => {
        if (index > 0) paragraph.append(page.createElement("br"));
        appendInline(paragraph, line.replace(LIST_ITEM, "• "), onCitation);
      });
      target.append(paragraph);
    }
  }
}

/** The plain word before a citation mark, kept on the same line as the mark. */
const WORD_BEFORE = /(^|\s)([^\s*`]{1,40})[ \t]?$/;
/** Punctuation right after a citation mark, kept on the same line as the mark. */
const PUNCTUATION_AFTER = /^[.,;:!?)\]\u201d\u2019\u00bb]+/;

function appendInline(parent, text, onCitation) {
  const page = parent.ownerDocument;
  let carried = "";
  const parts = splitCitations(text);
  parts.forEach((part, index) => {
    if (!part.citations) {
      let plain = part.text.slice(carried.length);
      carried = "";
      if (parts[index + 1]?.citations) {
        // The word before a mark is drawn with the mark, so the mark never starts a line alone.
        const word = WORD_BEFORE.exec(plain);
        if (word) {
          part.word = word[2];
          plain = plain.slice(0, word.index + word[1].length);
        }
      }
      if (plain) appendEmphasis(parent, plain);
      return;
    }
    const group = page.createElement("span");
    group.className = "cite-group";
    const word = parts[index - 1]?.word;
    if (word) group.append(page.createTextNode(`${word} `));
    for (const number of part.citations) {
      const mark = page.createElement("sup");
      mark.className = "cite";
      mark.textContent = String(number);
      onCitation?.(number, mark);
      group.append(mark);
    }
    // The full stop after a mark stays with it rather than wrapping onto a line by itself.
    const punctuation = PUNCTUATION_AFTER.exec(parts[index + 1]?.text ?? "");
    if (punctuation) {
      group.append(page.createTextNode(punctuation[0]));
      carried = punctuation[0];
    }
    parent.append(group);
  });
}

function appendEmphasis(parent, text) {
  const page = parent.ownerDocument;
  const pattern = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parent.append(page.createTextNode(text.slice(last, match.index)));
    const element = page.createElement(match[1] !== undefined ? "strong" : "code");
    element.textContent = match[1] ?? match[2];
    parent.append(element);
    last = match.index + match[0].length;
  }
  if (last < text.length) parent.append(page.createTextNode(text.slice(last)));
}
