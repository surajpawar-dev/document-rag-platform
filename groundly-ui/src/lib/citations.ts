import type { SourceChunk } from "./types";

/** One numbered source of an answer: a page of a file, or one passage of a file without pages. */
export interface Citation {
  /** The number the answer cites it by; 0 for a source shown outside an answer. */
  number: number;
  documentId: string;
  fileName: string;
  page?: number;
  passages: SourceChunk[];
  bestScore: number;
  /** From a shared chat: only the quoted passages are available, not the file. */
  shared?: boolean;
}

const citationLink = "#cite-";

/** The file name from a source's storage path, such as "id/report.pdf". */
export function fileNameOf(source: SourceChunk) {
  const path = source.metadata?.source;
  if (typeof path === "string" && path.trim().length > 0) {
    return path.slice(path.lastIndexOf("/") + 1);
  }
  return `Document ${source.documentId.slice(0, 8)}`;
}

export function pageOf(source: SourceChunk) {
  const page = source.metadata?.pageNumber;
  return typeof page === "number" ? page : undefined;
}

function placeOf(source: SourceChunk) {
  const page = pageOf(source);
  return page === undefined ? `${source.documentId}/part/${source.chunkId}` : `${source.documentId}/page/${page}`;
}

/**
 * Groups sources by the number the answer cites them by. Answers saved before sources were numbered
 * are numbered the same way here: passages from one page of one file share a number.
 */
export function groupCitations(sources: SourceChunk[]): Citation[] {
  const byPlace = new Map<string, number>();
  const groups = new Map<number, Citation>();
  for (const source of sources) {
    const given = source.metadata?.citation;
    let number: number;
    if (typeof given === "number") {
      number = given;
    } else {
      const place = placeOf(source);
      number = byPlace.get(place) ?? byPlace.size + 1;
      byPlace.set(place, number);
    }
    const group = groups.get(number);
    if (group) {
      if (!group.passages.some((passage) => passage.chunkId === source.chunkId)) {
        group.passages.push(source);
      }
      group.bestScore = Math.max(group.bestScore, source.score);
    } else {
      groups.set(number, {
        number,
        documentId: source.documentId,
        fileName: fileNameOf(source),
        page: pageOf(source),
        passages: [source],
        bestScore: source.score,
        shared: source.metadata?.shared === true
      });
    }
  }
  return [...groups.values()].sort((left, right) => left.number - right.number);
}

/** Punctuation that stays on the same line as the citation before it. */
const TRAILING_PUNCTUATION = /^[.,;:!?)\]\u201d\u2019\u00bb]+/;

/**
 * Turns the answer's "[2]" and "[1, 3]" marks into links that open those sources. Marks for numbers
 * the answer has no source for, and ordinary Markdown links, are left as they are. The plain word
 * before a mark becomes the link's text and the punctuation after it the link's title, so the mark
 * is drawn with both and never wraps onto a line by itself.
 */
export function linkCitations(markdown: string, known: Set<number>) {
  return markdown.replace(
    /(?:(^|[\s(])([\p{L}\p{N}\p{Sc}%'\u2019.,-]{1,40})[ \t]?)?\[(\d+(?:\s*,\s*\d+)*)\](?!\()([.,;:!?)\]\u201d\u2019\u00bb]*)/gu,
    (whole: string, lead: string | undefined, word: string | undefined, list: string, punctuation: string) => {
      const numbers = list.split(",").map((part) => Number(part.trim()));
      if (!numbers.every((number) => known.has(number))) {
        return whole;
      }
      const title = punctuation ? ` "${punctuation}"` : "";
      return `${lead ?? ""}[${word ?? ""}](${citationLink}${numbers.join(",")}${title})`;
    }
  );
}

/** The citation numbers a link made by linkCitations points to; empty for any other link. */
export function citationsOfLink(href: string | undefined) {
  if (!href?.startsWith(citationLink)) {
    return [];
  }
  const numbers = href.slice(citationLink.length).split(",").map(Number);
  return numbers.every((number) => Number.isInteger(number) && number > 0) ? numbers : [];
}

/** The punctuation that linkCitations moved into a citation link's title. */
export function trailingPunctuationOf(title: string | undefined) {
  return title && TRAILING_PUNCTUATION.test(title) ? title : "";
}

/** Plain text of an answer without its [n] citation marks, for short previews. */
export function withoutCitationMarks(text: string) {
  return text.replace(/\s*\[\d+(?:\s*,\s*\d+)*\](?!\()/g, "").trim();
}
