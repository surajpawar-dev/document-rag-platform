import { Eye, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { DocumentUpload } from "../components/documents/DocumentUpload";
import { IconButton } from "../components/ui/IconButton";
import { PageHeader } from "../components/ui/PageHeader";
import { StatusBadge } from "../components/ui/StatusBadge";
import { notifyChanged, useServerList } from "../lib/changes";
import { watchDocumentProgress, type DocumentProgress } from "../lib/documentEvents";
import { deleteDocument, getDocument, getDocumentChunks, listDocuments, reprocessDocument } from "../lib/documentsApi";
import { uploadDocument } from "../lib/uploadApi";
import type { DocumentRecord } from "../lib/types";

export function DocumentsPage() {
  const { user } = useAuth();
  const { items: saved, setItems: setSaved, error: loadError } = useServerList("documents", listDocuments);
  const [pending, setPending] = useState<DocumentRecord[]>([]);
  const documents = useMemo(() => [...pending.filter((item) => !saved.some((document) => document.id === item.id)), ...saved], [pending, saved]);
  const [selected, setSelected] = useState<DocumentRecord | null>(null);
  const [chunks, setChunks] = useState<unknown>(null);
  const [error, setError] = useState("");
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

  /** Uploads one file; the upload panel shows its progress and any failure. */
  const upload = async (file: File, title: string, onProgress: (share: number) => void) => {
    const metadata = await uploadDocument(file, title, user?.email ?? "ui-user", onProgress);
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
        language: detail.language
      };
      setSelected(nextDocument);
      replace(nextDocument);
      setChunks(await getDocumentChunks(document.id, 0, 10));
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
      <PageHeader title="Documents" description={`${documents.length} uploaded, ${indexedCount} indexed`} />
      {error || loadError ? <div className="error-box">{error || loadError}</div> : null}
      <DocumentUpload onUpload={upload} />

      <section className="table-panel glass-panel">
        <table>
          <thead>
            <tr>
              <th>Document Name</th>
              <th>Upload Date</th>
              <th>Status</th>
              <th>Chunks</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {documents.length ? (
              documents.map((document) => (
                <tr key={document.id}>
                  <td>
                    <strong>{document.title || document.fileName}</strong>
                    <span>{document.fileName}</span>
                  </td>
                  <td>{new Date(document.uploadDate).toLocaleString()}</td>
                  <td><StatusBadge status={document.processingStatus} progress={document.progress} /></td>
                  <td>{document.chunkCount ?? "-"}</td>
                  <td className="icon-actions">
                    <IconButton label={`View ${document.title || document.fileName}`} onClick={() => void viewDocument(document)}><Eye size={16} /></IconButton>
                    <IconButton label={`Re-index ${document.title || document.fileName}`} onClick={() => void reindex(document)}><RefreshCw size={16} /></IconButton>
                    <IconButton label={`Delete ${document.title || document.fileName}`} onClick={() => void remove(document)}><Trash2 size={16} /></IconButton>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="empty-cell">Upload a document to populate document management.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {selected ? (
        <section className="detail-panel glass-panel">
          <h2>{selected.title || selected.fileName}</h2>
          <p>{selected.failureReason || "Document details and first chunks will appear here when available from the processing service."}</p>
          <pre>{chunks ? JSON.stringify(chunks, null, 2) : "No chunks loaded."}</pre>
        </section>
      ) : null}
    </div>
  );
}
