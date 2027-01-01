import { Eye, FilePlus2, FileText, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { DocumentUpload } from "../components/documents/DocumentUpload";
import { VersionHistory } from "../components/documents/VersionHistory";
import { IconButton } from "../components/ui/IconButton";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { notifyChanged, useServerList } from "../lib/changes";
import { watchDocumentProgress, type DocumentProgress } from "../lib/documentEvents";
import { addVersion, deleteDocument, getDocument, getDocumentChunks, listDocuments, reprocessDocument } from "../lib/documentsApi";
import { importFromLink, uploadDocument } from "../lib/uploadApi";
import { formatBytes } from "../lib/format";
import type { ChunkRecord, DocumentRecord, FileMetadataResponse } from "../lib/types";
import { EmptyState } from "../components/ui/EmptyState";

export function DocumentsPage() {
  const { user } = useAuth();
  const { items: saved, setItems: setSaved, error: loadError } = useServerList("documents", listDocuments);
  const [pending, setPending] = useState<DocumentRecord[]>([]);
  const documents = useMemo(() => [...pending.filter((item) => !saved.some((document) => document.id === item.id)), ...saved], [pending, saved]);
  const [selected, setSelected] = useState<DocumentRecord | null>(null);
  const [chunks, setChunks] = useState<ChunkRecord[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [replacing, setReplacing] = useState<{ id: string; share: number } | null>(null);
  const versionInput = useRef<HTMLInputElement>(null);
  const versionOf = useRef<DocumentRecord | null>(null);
  const indexedCount = useMemo(() => documents.filter((document) => document.processingStatus === "INDEXED").length, [documents]);

  const replace = (next: DocumentRecord) => {
    setSaved((current) => current.map((item) => (item.id === next.id ? { ...item, ...next } : item)));
  };

  const connectedBefore = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    const apply = (update: DocumentProgress) => (item: DocumentRecord) =>
      item.id === update.documentId
        ? {
            ...item,
            processingStatus: update.status,
            progress: update.progress,
            chunkCount: update.chunkCount ?? item.chunkCount,
            failureReason: update.failureReason ?? undefined
          }
        : item;
    void watchDocumentProgress(
      {
        onProgress: (update) => {
          setSaved((current) => current.map(apply(update)));
          setPending((current) => current.map(apply(update)));
          setSelected((current) => (current ? apply(update)(current) : current));
          if (update.status === "INDEXED" || update.status === "FAILED") notifyChanged("documents");
        },
        onConnected: () => {
          // A stream that opens again may have missed changes, so load the list once more.
          if (connectedBefore.current) notifyChanged("documents");
          connectedBefore.current = true;
        }
      },
      controller.signal
    );
    return () => controller.abort();
  }, [setSaved]);

  /** Shows a just-added file in the list at once, before the next list load brings it back. */
  const showAdded = (metadata: FileMetadataResponse) => {
    const document: DocumentRecord = {
      id: metadata.fileId,
      fileId: metadata.fileId,
      fileName: metadata.fileName,
      title: metadata.title,
      uploadDate: metadata.createdAt,
      processingStatus: metadata.status,
      size: metadata.size,
      contentType: metadata.contentType,
      checksum: metadata.checksum,
      s3Key: metadata.s3Key
    };
    setPending((current) => [document, ...current.filter((item) => item.id !== document.id)]);
    notifyChanged("documents");
  };

  /** Uploads one file; the upload panel shows its progress and any failure. */
  const upload = async (file: File, title: string, onProgress: (share: number) => void) => {
    showAdded(await uploadDocument(file, title, user?.email ?? "ui-user", onProgress));
  };

  /** Imports a web page or a shared Google Drive file; the link row shows any failure. */
  const importLink = async (url: string, title: string) => {
    showAdded(await importFromLink(url, title, user?.email ?? "ui-user"));
  };

  const chooseNewVersion = (document: DocumentRecord) => {
    versionOf.current = document;
    versionInput.current?.click();
  };

  /** Uploads a file as the newest version of a document. The old version answers until the new one is ready. */
  const uploadNewVersion = async (file: File) => {
    const document = versionOf.current;
    if (!document) return;
    setError("");
    setNotice("");
    setReplacing({ id: document.id, share: 0 });
    try {
      const metadata = await uploadDocument(file, document.title || document.fileName, user?.email ?? "ui-user", (share) =>
        setReplacing({ id: document.id, share })
      );
      const versions = await addVersion(document.id, metadata.fileId);
      const newest = versions[0];
      setNotice(
        `Version ${newest?.versionNumber ?? 2} of ${document.title || document.fileName} is being processed. Answers use the earlier version until it is ready.`
      );
      // The earlier version leaves the list, so it must not linger as a just-uploaded row.
      setPending((current) => current.filter((item) => item.id !== document.id));
      if (selected?.id === document.id && newest) setSelected(null);
      notifyChanged("documents");
      notifyChanged("collections");
    } catch (versionError) {
      setError(versionError instanceof Error ? versionError.message : "The new version could not be added.");
    } finally {
      setReplacing(null);
    }
  };

  const viewDocument = async (document: DocumentRecord) => {
    setError("");
    setSelected(document);
    setChunks(null);
    try {
      const detail = await getDocument(document.id);
      const nextDocument: DocumentRecord = {
        ...document,
        fileName: detail.fileName,
        processingStatus: detail.processingStatus,
        chunkCount: detail.chunkCount,
        failureReason: detail.failureReason,
        language: detail.language,
        versionNumber: detail.versionNumber
      };
      setSelected(nextDocument);
      replace(nextDocument);
      setChunks((await getDocumentChunks(document.id, 0, 10)).content);
    } catch (viewError) {
      setError(viewError instanceof Error ? viewError.message : "Could not load document details.");
    }
  };

  const reindex = async (document: DocumentRecord) => {
    setError("");
    try {
      const detail = await reprocessDocument(document.id);
      replace({ ...document, processingStatus: detail.processingStatus });
    } catch (reindexError) {
      setError(reindexError instanceof Error ? reindexError.message : "Re-index failed.");
    }
  };

  const remove = async (document: DocumentRecord) => {
    const name = document.title || document.fileName;
    if (!window.confirm(`Delete ${name}? It will be removed from storage and search, and cannot be brought back.`)) return;
    setError("");
    try {
      await deleteDocument(document.id);
      setPending((current) => current.filter((item) => item.id !== document.id));
      if (selected?.id === document.id) setSelected(null);
      notifyChanged("documents");
      notifyChanged("collections");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Delete failed.");
    }
  };

  return (
    <div className="page-stack">
      <PageHeader title="Documents" description={documents.length ? `${documents.length} uploaded, ${indexedCount} ready to search` : "Upload files to search them in chat."} />
      {error || loadError ? <div className="error-box">{error || loadError}</div> : null}
      {notice ? (
        <div className="notice-box" role="status">
          <span>{notice}</span>
          <IconButton label="Dismiss" onClick={() => setNotice("")}>
            <X size={14} />
          </IconButton>
        </div>
      ) : null}
      <input
        ref={versionInput}
        type="file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void uploadNewVersion(file);
        }}
      />
      <DocumentUpload onUpload={upload} onImportLink={importLink} />

      <section className="table-panel">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Uploaded</th>
              <th>Status</th>
              <th className="numeric">Parts</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {documents.length ? (
              documents.map((document) => {
                const name = document.title || document.fileName;
                return (
                  <tr key={document.id} className={selected?.id === document.id ? "selected" : undefined}>
                    <td>
                      <div className="file-cell">
                        <span className="file-icon" aria-hidden="true">
                          <FileText size={16} />
                        </span>
                        <span className="file-text">
                          <strong title={name}>
                            {name}
                            {document.versionNumber && document.versionNumber > 1 ? <span className="version-chip">v{document.versionNumber}</span> : null}
                          </strong>
                          <span>{replacing?.id === document.id ? `Uploading new version… ${Math.round(replacing.share * 100)}%` : detailsOf(document)}</span>
                        </span>
                      </div>
                    </td>
                    <td className="nowrap">{shortDate(document.uploadDate)}</td>
                    <td><StatusBadge status={document.processingStatus} progress={document.progress} /></td>
                    <td className="numeric">{document.chunkCount ?? "–"}</td>
                    <td>
                      <div className="row-actions">
                        <IconButton label={`View ${name}`} onClick={() => void viewDocument(document)}><Eye size={16} /></IconButton>
                        <IconButton label={`Upload a new version of ${name}`} disabled={Boolean(replacing)} onClick={() => chooseNewVersion(document)}><FilePlus2 size={16} /></IconButton>
                        <IconButton label={`Re-index ${name}`} onClick={() => void reindex(document)}><RefreshCw size={16} /></IconButton>
                        <IconButton label={`Delete ${name}`} className="danger" onClick={() => void remove(document)}><Trash2 size={16} /></IconButton>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={5} className="empty-cell">
                  <EmptyState
                    icon={<FileText size={18} />}
                    title="No documents yet"
                    hint="Drop a file in the box above, or add one from a link. Every answer then points to the passage it came from."
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {selected ? (
        <section className="detail-panel" aria-label={`Details of ${selected.title || selected.fileName}`}>
          <header className="detail-header">
            <div>
              <h2>{selected.title || selected.fileName}</h2>
              <p>{detailsOf(selected)}{selected.language ? ` · ${selected.language}` : ""}</p>
            </div>
            <IconButton label="Close details" onClick={() => setSelected(null)}>
              <X size={16} />
            </IconButton>
          </header>
          {selected.failureReason ? <div className="error-box">{selected.failureReason}</div> : null}
          <VersionHistory documentId={selected.id} refreshKey={`${selected.processingStatus}-${selected.versionNumber ?? 1}`} />
          {chunks === null ? (
            <div className="skeleton-stack" aria-label="Loading parts">
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
          ) : chunks.length ? (
            <ol className="chunk-list">
              {chunks.map((chunk) => (
                <li key={chunk.id}>
                  <span className="chunk-place">{chunk.pageNumber ? `Page ${chunk.pageNumber}` : `Part ${chunk.chunkOrder + 1}`}</span>
                  <p>{chunk.content}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No text parts yet. They appear once the file has been read.</p>
          )}
        </section>
      ) : null}
    </div>
  );
}

/** The file's kind and size, with its file name when the title is different. */
function detailsOf(document: DocumentRecord) {
  const dot = document.fileName.lastIndexOf(".");
  const kind = dot > 0 ? document.fileName.slice(dot + 1).toUpperCase() : "File";
  const parts = [kind];
  if (document.size) parts.push(formatBytes(document.size));
  if (document.title && document.title !== document.fileName && !document.fileName.startsWith(`${document.title}.`)) parts.push(document.fileName);
  return parts.join(" · ");
}

function shortDate(value: string) {
  const when = new Date(value);
  const sameYear = when.getFullYear() === new Date().getFullYear();
  return when.toLocaleString([], { month: "short", day: "numeric", year: sameYear ? undefined : "numeric", hour: "numeric", minute: "2-digit" });
}
