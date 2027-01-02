import { Children, useMemo } from "react";
import type { Components } from "react-markdown";
import { type Citation, citationsOfLink, linkCitations, trailingPunctuationOf } from "../../lib/citations";
import { prefetchSource } from "../../lib/pageCache";
import { MarkdownAnswer } from "../markdown/MarkdownAnswer";

interface CitedAnswerProps {
  content: string;
  citations: Citation[];
  onOpen: (citation: Citation) => void;
  streaming?: boolean;
}

/** An answer with its [n] markers turned into buttons that open the passage they point to. */
export function CitedAnswer({ content, citations, onOpen, streaming }: CitedAnswerProps) {
  const linked = useMemo(
    () => (citations.length ? linkCitations(content, new Set(citations.map((citation) => citation.number))) : content),
    [citations, content]
  );
  const components = useMemo<Components>(
    () => ({
      a: ({ href, title, children }) => {
        const cited = citationsOfLink(href)
          .map((number) => citations.find((candidate) => candidate.number === number))
          .filter((citation): citation is Citation => citation !== undefined);
        if (cited.length) {
          // The word before the marks, the marks and the punctuation after them are one unit, so the
          // line never breaks between them.
          return (
            <span className="cite-group">
              {Children.count(children) > 0 ? <>{children} </> : null}
              {cited.map((citation) => (
                <button
                  key={citation.number}
                  type="button"
                  className="cite-marker"
                  title={`${citation.fileName}${citation.page === undefined ? "" : `, page ${citation.page}`}`}
                  onPointerDown={() => prefetchSource(citation)}
                  onClick={() => onOpen(citation)}
                >
                  {citation.number}
                </button>
              ))}
              {trailingPunctuationOf(title)}
            </span>
          );
        }
        return (
          <a href={href} target="_blank" rel="noreferrer noopener">
            {children}
          </a>
        );
      }
    }),
    [citations, onOpen]
  );
  return <MarkdownAnswer content={linked} components={components} streaming={streaming} />;
}
