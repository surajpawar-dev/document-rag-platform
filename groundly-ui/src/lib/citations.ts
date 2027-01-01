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

/**
 * Turns the answer's "[2]" and "[1, 3]" marks into links that open that source. Marks for numbers
 * the answer has no source for, and ordinary Markdown links, are left as they are.
 */
export function linkCitations(markdown: string, known: Set<number>) {
  return markdown.replace(/\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g, (whole, list: string) => {
    const numbers = list.split(",").map((part) => Number(part.trim()));
    if (!numbers.every((number) => known.has(number))) {
      return whole;
    }
    return numbers.map((number) => `[${number}](${citationLink}${number})`).join("");
  });
}

/** The citation number a link made by linkCitations points to, if it is one. */
export function citationOfLink(href: string | undefined) {
  if (!href?.startsWith(citationLink)) {
    return undefined;
  }
  const number = Number(href.slice(citationLink.length));
  return Number.isInteger(number) ? number : undefined;
}

/** Plain text of an answer without its [n] citation marks, for short previews. */
export function withoutCitationMarks(text: string) {
  return text.replace(/\s*\[\d+(?:\s*,\s*\d+)*\](?!\()/g, "").trim();
}
