import { FileText, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Citation } from "../../lib/citations";
import { getPageChunks, openDocumentFile } from "../../lib/documentsApi";
import type { ChunkRecord } from "../../lib/types";
import { IconButton } from "../ui/IconButton";

interface SourceViewerProps {
  citation: Citation;
  onClose: () => void;
}

interface PageText {
  id: string;
  content: string;
  cited: boolean;
}

/** Shows a cited page with the passages the answer used marked, and the original file on request. */
export function SourceViewer({ citation, onClose }: SourceViewerProps) {
  const [pageChunks, setPageChunks] = useState<ChunkRecord[] | null>(null);
  const [file, setFile] = useState<{ url: string; type: string } | null>(null);
  const [fileError, setFileError] = useState("");
  const [loadingFile, setLoadingFile] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (citation.page === undefined || citation.shared) {
      return;
    }
    let current = true;
    getPageChunks(citation.documentId, citation.page)
      .then((page) => {
        if (current) {
          setPageChunks(page.content);
        }
      })
      .catch(() => {
        if (current) {
          setPageChunks([]);
        }
      });
    return () => {
      current = false;
    };
  }, [citation.documentId, citation.page, citation.shared]);

  useEffect(() => () => {
    if (file) {
      URL.revokeObjectURL(file.url);
    }
  }, [file]);

  const text = useMemo<PageText[]>(() => {
    const citedIds = new Set(citation.passages.map((passage) => passage.chunkId));
    if (pageChunks && pageChunks.length > 0) {
      return [...pageChunks]
        .sort((left, right) => left.chunkOrder - right.chunkOrder)
        .map((chunk) => ({ id: chunk.id, content: chunk.content, cited: citedIds.has(chunk.id) }));
    }
    return citation.passages.map((passage) => ({ id: passage.chunkId, content: passage.content, cited: true }));
  }, [citation.passages, pageChunks]);

  const showFile = async () => {
    setFileError("");
    setLoadingFile(true);
    try {
      setFile(await openDocumentFile(citation.documentId));
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "The file could not be opened.");
    } finally {
      setLoadingFile(false);
    }
  };

  const isPdf = file?.type === "application/pdf";
  const where = citation.page === undefined ? "Cited passage" : `Page ${citation.page}`;

  return (
    <div className="viewer-backdrop" role="presentation" onClick={onClose}>
      <section
        className="source-viewer glass-panel"
        role="dialog"
        aria-modal="true"
        aria-label={citation.number ? `Source ${citation.number}: ${citation.fileName}` : `Source: ${citation.fileName}`}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="viewer-header">
          <div>
            {citation.number ? <span className="cite-number">{citation.number}</span> : null}
            <strong>{citation.fileName}</strong>
            <span className="viewer-where">{where}</span>
          </div>
          <IconButton label="Close" onClick={onClose}>
            <X size={18} />
          </IconButton>
        </header>

        {file ? (
          isPdf ? (
            <iframe
              className="viewer-file"
              title={citation.fileName}
              src={citation.page === undefined ? file.url : `${file.url}#page=${citation.page}`}
            />
          ) : (
            <p className="viewer-note">
              This file type opens outside the page.{" "}
              <a href={file.url} download={citation.fileName}>
                Download {citation.fileName}
              </a>
            </p>
          )
        ) : (
          <div className="viewer-text">
            {citation.page !== undefined && pageChunks === null && !citation.shared ? <p className="viewer-note">Loading the page...</p> : null}
            {text.map((part) =>
              part.cited ? (
                <p key={part.id}>
                  <mark>{part.content}</mark>
                </p>
              ) : (
                <p key={part.id}>{part.content}</p>
              )
            )}
          </div>
        )}

        <footer className="viewer-footer">
          {fileError ? <span className="error-text">{fileError}</span> : null}
          {citation.shared ? (
            <span className="viewer-note">Only the quoted passage is shared. The file stays with its owner.</span>
          ) : file ? (
            <button type="button" className="secondary-button" onClick={() => setFile(null)}>
              Show the cited text
            </button>
          ) : (
            <button type="button" className="secondary-button" disabled={loadingFile} onClick={() => void showFile()}>
              <FileText size={16} />
              {loadingFile ? "Opening..." : citation.page === undefined ? "Open the file" : `Open the file at page ${citation.page}`}
            </button>
          )}
        </footer>
      </section>
    </div>
  );
}
