import type { SourceChunk } from "../../lib/types";

/** The file name from a source's storage path, such as "id/report.pdf". */
function fileNameOf(source: SourceChunk) {
  const path = source.metadata?.source;
  if (typeof path === "string" && path.length > 0) {
    return path.slice(path.lastIndexOf("/") + 1);
  }
  return `Document ${source.documentId.slice(0, 8)}`;
}

function pageOf(source: SourceChunk) {
  const page = source.metadata?.pageNumber;
  return typeof page === "number" ? page : undefined;
}

export function SourceCitations({ sources }: { sources: SourceChunk[] }) {
  return (
    <div className="citations">
      <span className="section-label">Sources</span>
      {sources.map((source, index) => {
        const page = pageOf(source);
        return (
          <details className="citation-card" key={`${source.chunkId}-${index}`}>
            <summary>
              <strong>{fileNameOf(source)}</strong>
              <span>{page === undefined ? `Part ${source.chunkOrder + 1}` : `Page ${page}`}</span>
              <span>{Math.round(source.score * 100)}%</span>
            </summary>
            <p>{source.content}</p>
          </details>
        );
      })}
    </div>
  );
}
