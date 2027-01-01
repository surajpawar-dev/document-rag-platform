import { ArrowRight, ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getVersionChanges, type VersionChanges } from "../../lib/changesApi";
import { listVersions, openDocumentFile } from "../../lib/documentsApi";
import { formatBytes } from "../../lib/format";
import type { DocumentVersion } from "../../lib/types";
import { StatusBadge } from "../ui/StatusBadge";

interface VersionHistoryProps {
  documentId: string;
  /** Changes when the document changes, such as a new version being added or indexed. */
  refreshKey: string;
}

/** The versions of one document, newest first, with the one answering questions marked. */
export function VersionHistory({ documentId, refreshKey }: VersionHistoryProps) {
  const [versions, setVersions] = useState<DocumentVersion[] | null>(null);
  const [error, setError] = useState("");
  const [changes, setChanges] = useState<VersionChanges | null>(null);

  useEffect(() => {
    let cancelled = false;
    listVersions(documentId)
      .then((found) => {
        if (!cancelled) setVersions(found);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Could not load the versions.");
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, refreshKey]);

  const newestId = versions && versions.length > 1 ? versions[0].id : null;

  useEffect(() => {
    if (!newestId) {
      setChanges(null);
      return;
    }
    const request = new AbortController();
    getVersionChanges(newestId, request.signal)
      .then(setChanges)
      .catch(() => setChanges(null));
    return () => request.abort();
  }, [newestId, refreshKey]);

  const open = async (version: DocumentVersion) => {
    setError("");
    try {
      const file = await openDocumentFile(version.id);
      window.open(file.url, "_blank", "noopener");
      window.setTimeout(() => URL.revokeObjectURL(file.url), 60_000);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : "Could not open that version.");
    }
  };

  if (error) return <div className="error-box">{error}</div>;
  if (!versions) return null;
  const inUse = versions.find((version) => version.current);
  const newest = versions[0];

  return (
    <section className="version-history" aria-label="Versions">
      <h3 className="section-label">{versions.length === 1 ? "1 version" : `${versions.length} versions`}</h3>
      {inUse && newest && inUse.id !== newest.id ? (
        <p className="version-note">
          Answers still come from version {inUse.versionNumber} until version {newest.versionNumber} is ready.
        </p>
      ) : null}
      {changes && changes.previousVersionNumber ? (
        <div className="version-changes">
          <span>
            <strong>What changed in v{changes.versionNumber}:</strong> {changes.summary}
          </span>
          {changes.ready ? (
            <Link className="link-button" to={`/documents/${changes.documentId}/changes`}>
              See changes <ArrowRight size={13} aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      ) : null}
      <ol className="version-list">
        {versions.map((version) => (
          <li key={version.id} className={version.current ? "current" : undefined}>
            <span className="version-number">v{version.versionNumber}</span>
            <span className="version-text">
              <strong>{version.current ? "In use for answers" : version.supersededAt ? `Replaced ${when(version.supersededAt)}` : "New version"}</strong>
              <span>
                Uploaded {when(version.createdAt)}
                {version.pageCount ? ` · ${version.pageCount} ${version.pageCount === 1 ? "page" : "pages"}` : ""}
                {version.sizeBytes ? ` · ${formatBytes(version.sizeBytes)}` : ""}
              </span>
            </span>
            {version.supersededAt ? <span aria-hidden="true" /> : <StatusBadge status={version.processingStatus} />}
            <button type="button" className="link-button" onClick={() => void open(version)}>
              Open file <ExternalLink size={13} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function when(value: string) {
  const date = new Date(value);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleString([], { month: "short", day: "numeric", year: sameYear ? undefined : "numeric", hour: "numeric", minute: "2-digit" });
}
