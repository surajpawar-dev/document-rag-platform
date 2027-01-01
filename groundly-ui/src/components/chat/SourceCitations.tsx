import { FileText } from "lucide-react";
import type { Citation } from "../../lib/citations";
import { prefetchSource } from "../../lib/pageCache";

interface SourceCitationsProps {
  citations: Citation[];
  onOpen: (citation: Citation) => void;
}

function placeOf(citation: Citation) {
  return citation.page === undefined ? `Part ${citation.passages[0].chunkOrder + 1}` : `Page ${citation.page}`;
}

export function SourceCitations({ citations, onOpen }: SourceCitationsProps) {
  return (
    <div className="citations">
      <span className="citations-label">Sources</span>
      <div className="citation-list">
        {citations.map((citation) => (
          <button
            type="button"
            className="citation-chip"
            key={citation.number}
            title={`${citation.fileName}, ${placeOf(citation)}${citation.passages.length > 1 ? `, ${citation.passages.length} passages` : ""}, ${Math.round(citation.bestScore * 100)}% match`}
            onPointerDown={() => prefetchSource(citation)}
            onClick={() => onOpen(citation)}
          >
            <span className="cite-number">{citation.number}</span>
            <FileText size={13} aria-hidden="true" />
            <span className="citation-name">{citation.fileName}</span>
            <span className="citation-place">{placeOf(citation)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
