import type { Citation } from "../../lib/citations";

interface SourceCitationsProps {
  citations: Citation[];
  onOpen: (citation: Citation) => void;
}

export function SourceCitations({ citations, onOpen }: SourceCitationsProps) {
  return (
    <div className="citations">
      <span className="section-label">Sources</span>
      {citations.map((citation) => (
        <button type="button" className="citation-card" key={citation.number} onClick={() => onOpen(citation)}>
          <span className="cite-number">{citation.number}</span>
          <strong>{citation.fileName}</strong>
          <span>{citation.page === undefined ? `Part ${citation.passages[0].chunkOrder + 1}` : `Page ${citation.page}`}</span>
          {citation.passages.length > 1 ? <span className="citation-count">{citation.passages.length} passages</span> : null}
          <span className="citation-score">{Math.round(citation.bestScore * 100)}%</span>
        </button>
      ))}
    </div>
  );
}
