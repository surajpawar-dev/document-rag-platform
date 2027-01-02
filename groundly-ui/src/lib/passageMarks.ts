/**
 * Finds cited passages inside a rendered document and marks them, so the original file can open
 * at the exact spot. Passages are matched on their letters alone: spacing, line breaks, letter
 * case and curly quotes may differ between the stored passage and the file as it is drawn. A PDF's
 * text layer, for one, often splits a line into pieces with no spaces between them.
 */

/** The fewest letters a piece of a passage needs to be marked on its own when the whole passage isn't found. */
const MIN_PIECE_LENGTH = 20;
/** Class given to every mark this adds, so a page can style it and find the first one. */
export const PASSAGE_MARK_CLASS = "passage-mark";

const SKIPPED_ELEMENTS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "TITLE"]);

interface TextIndex {
  /** The document's letters, lower case, with all spacing left out. */
  text: string;
  /** For each character of text, the text node and offset it came from. */
  nodes: Text[];
  offsets: number[];
}

function normalChar(char: string) {
  switch (char) {
    case "\u2018":
    case "\u2019":
      return "'";
    case "\u201c":
    case "\u201d":
      return '"';
    case "\u2013":
    case "\u2014":
      return "-";
    case "\u00a0":
      return " ";
    default:
      return char.toLowerCase();
  }
}

/** The same normalising the document text gets, keeping single spaces so it can be split into sentences. */
export function normalise(text: string) {
  let result = "";
  for (const char of text) {
    const next = normalChar(char);
    if (/\s/.test(next)) {
      if (result.length > 0 && !result.endsWith(" ")) result += " ";
    } else {
      result += next;
    }
  }
  return result.trimEnd();
}

const searchKey = (text: string) => text.replace(/ /g, "");

function indexText(root: Node): TextIndex {
  const index: TextIndex = { text: "", nodes: [], offsets: [] };
  const document = root.ownerDocument ?? (root as Document);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (SKIPPED_ELEMENTS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const value = node.data;
    for (let offset = 0; offset < value.length; offset += 1) {
      const next = normalChar(value[offset]);
      if (/\s/.test(next)) continue;
      index.text += next;
      index.nodes.push(node);
      index.offsets.push(offset);
    }
  }
  return index;
}

/** The pieces of a passage to look for: the whole of it, or failing that its sentences. */
function piecesOf(passage: string) {
  const whole = normalise(passage);
  if (!whole) return [];
  const sentences = whole
    .split(/(?<=[.!?;:])\s+/)
    .map((sentence) => searchKey(sentence))
    .filter((sentence) => sentence.length >= MIN_PIECE_LENGTH);
  return [searchKey(whole), ...sentences];
}

interface Span {
  start: number;
  end: number;
}

function findSpans(index: TextIndex, passages: string[]) {
  const spans: Span[] = [];
  const taken = (start: number, end: number) => spans.some((span) => start < span.end && end > span.start);
  for (const passage of passages) {
    const [whole, ...sentences] = piecesOf(passage);
    if (!whole) continue;
    const at = index.text.indexOf(whole);
    if (at >= 0) {
      if (!taken(at, at + whole.length)) spans.push({ start: at, end: at + whole.length });
      continue;
    }
    // A passage cut at a page or part edge may only partly appear; its sentences are marked one by one.
    for (const sentence of sentences) {
      const found = index.text.indexOf(sentence);
      if (found >= 0 && !taken(found, found + sentence.length)) spans.push({ start: found, end: found + sentence.length });
    }
  }
  return spans.sort((left, right) => left.start - right.start);
}

/** Wraps one stretch of the index in marks, one mark per text node it crosses. */
function wrapSpan(index: TextIndex, span: Span) {
  const marks: HTMLElement[] = [];
  const pieces = new Map<Text, { from: number; to: number }>();
  const order: Text[] = [];
  for (let at = span.start; at < span.end; at += 1) {
    const node = index.nodes[at];
    const offset = index.offsets[at];
    const piece = pieces.get(node);
    if (piece) {
      piece.to = Math.max(piece.to, offset + 1);
    } else {
      pieces.set(node, { from: offset, to: offset + 1 });
      order.push(node);
    }
  }
  for (const node of order) {
    const piece = pieces.get(node);
    if (!piece || !node.parentNode) continue;
    const to = Math.min(piece.to, node.data.length);
    if (to <= piece.from) continue;
    const range = node.ownerDocument.createRange();
    range.setStart(node, piece.from);
    range.setEnd(node, to);
    const mark = node.ownerDocument.createElement("mark");
    mark.className = PASSAGE_MARK_CLASS;
    range.surroundContents(mark);
    marks.push(mark);
  }
  return marks;
}

/**
 * Marks every passage found under root and returns them in reading order, each as the marks it
 * took (one per text node it crosses). Text nodes are split as needed, so call this on a tree
 * nothing else will redraw.
 */
export function markPassages(root: Node, passages: string[]): HTMLElement[][] {
  const index = indexText(root);
  const spans = findSpans(index, passages);
  // Later stretches first, so splitting a node never moves the offsets of an earlier stretch.
  const found = [...spans].reverse().map((span) => wrapSpan(index, span));
  return found.filter((marks) => marks.length > 0).reverse();
}

/** Brings a mark to about a third of the way down its scrolling box, without moving the page around it. */
export function bringIntoView(mark: HTMLElement, box: HTMLElement) {
  const boxTop = box === box.ownerDocument.scrollingElement ? 0 : box.getBoundingClientRect().top;
  const top = mark.getBoundingClientRect().top - boxTop + box.scrollTop;
  box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "auto" });
}
