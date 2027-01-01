import { CircleCheck, FileText, GitCompareArrows } from "lucide-react";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { CiteMark } from "../components/brand/CiteMark";
import { ScopeSelector } from "../components/chat/ScopeSelector";
import { SourceViewer } from "../components/chat/SourceViewer";
import { CopyButton } from "../components/ui/CopyButton";
import { PageHeader } from "../components/ui/PageHeader";
import { useServerList } from "../lib/changes";
import type { Citation } from "../lib/citations";
import { listCollections } from "../lib/collectionsApi";
import { conflictReport, findConflicts, kindLabels, sideName, type ConflictReport, type ConflictSide } from "../lib/conflictsApi";
import { listDocuments } from "../lib/documentsApi";
import type { SearchScope } from "../lib/types";

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The sentence with the words that differ from the other side highlighted. */
function Marked({ sentence, marks }: { sentence: string; marks: string[] }) {
  if (!marks.length) return <>{sentence}</>;
  const pattern = new RegExp(`(?<![\\p{L}\\d])(${marks.map(escapeRegExp).join("|")})(?![\\p{L}\\d])`, "giu");
  const parts = sentence.split(pattern);
  return (
    <>
      {parts.map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : <Fragment key={index}>{part}</Fragment>))}
    </>
  );
}

function citationOf(side: ConflictSide): Citation {
  return {
    number: 0,
    documentId: side.documentId,
    fileName: side.fileName,
    page: side.pageNumber ?? undefined,
    bestScore: 0,
    passages: [{ documentId: side.documentId, chunkId: side.chunkId, chunkOrder: side.chunkOrder ?? 0, content: side.passage, score: 0 }]
  };
}

function Side({ side, label, newer, onOpen }: { side: ConflictSide; label: string; newer?: boolean; onOpen: () => void }) {
  return (
    <div className={`conflict-side${newer ? " newer" : ""}`}>
      <div className="conflict-side-head">
        <span className="conflict-side-label">{label}</span>
        <time dateTime={side.uploadedAt}>Uploaded {new Date(side.uploadedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</time>
      </div>
      <blockquote className="conflict-quote">
        <Marked sentence={side.sentence} marks={side.marks} />
      </blockquote>
      <button type="button" className="claim-source-link" onClick={onOpen}>
        <FileText size={14} aria-hidden="true" />
        {sideName(side)}
        {side.pageNumber == null ? "" : ` · page ${side.pageNumber}`}
      </button>
    </div>
  );
}

/** Finds places where two documents say different things, such as an old policy and a new one. */
export function ConflictsPage() {
  const [scope, setScope] = useState<SearchScope>({ mode: "ALL_DOCUMENTS", documentIds: [], collectionId: "" });
  const [report, setReport] = useState<ConflictReport | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const [opened, setOpened] = useState<Citation | null>(null);
  const controller = useRef<AbortController | null>(null);
  const documents = useServerList("documents", listDocuments).items;
  const collections = useServerList("collections", listCollections).items;

  const documentIds = scope.mode === "COLLECTION" ? collections.find((item) => item.id === scope.collectionId)?.documentIds ?? [] : scope.mode === "SPECIFIC" ? scope.documentIds : [];

  const search = useCallback(async (ids: string[]) => {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setSearching(true);
    setError("");
    try {
      setReport(await findConflicts(ids, request.signal));
    } catch (searchError) {
      if (request.signal.aborted) return;
      setError(searchError instanceof Error ? searchError.message : "Could not compare the documents.");
    } finally {
      if (controller.current === request) setSearching(false);
    }
  }, []);

  useEffect(() => {
    void search([]);
    return () => controller.current?.abort();
  }, [search]);

  const run = () => {
    if (scope.mode === "SPECIFIC" && scope.documentIds.length < 2) {
      setError("Pick at least two documents to compare.");
      return;
    }
    if (scope.mode === "COLLECTION" && !scope.collectionId) {
      setError("Pick a collection to compare.");
      return;
    }
    void search(documentIds);
  };

  return (
    <div className="page-stack check-page conflicts-page">
      <PageHeader title="Conflicts" description="Places where two of your documents say different things, such as an old policy and a new one, shown side by side." />

      <div className="check-form conflicts-toolbar glass-panel">
        <div className="check-toolbar">
          <div className="scope-down">
            <ScopeSelector scope={scope} documents={documents} collections={collections} onChange={setScope} documentsOnly />
          </div>
          {report ? <CopyButton text={conflictReport(report)} label="Copy list" shownLabel="Copy list" showText className="secondary-button compact" /> : null}
          <button type="button" className="primary-action" disabled={searching} onClick={run}>
            {searching ? <CiteMark size={16} thinking title="Comparing" /> : <GitCompareArrows size={16} aria-hidden="true" />}
            {searching ? "Comparing" : "Find conflicts"}
          </button>
        </div>
      </div>

      {error ? (
        <div className="error-box" role="alert">
          {error}
        </div>
      ) : null}

      {report ? (
        <section className="check-results" aria-live="polite" aria-label="Conflicts found">
          <p className="conflict-summary">
            {report.conflicts.length ? (
              <>
                <strong>
                  {report.conflicts.length} {report.conflicts.length === 1 ? "conflict" : "conflicts"}
                </strong>{" "}
                across {report.documentsChecked} documents
              </>
            ) : (
              <>
                <CircleCheck size={16} aria-hidden="true" /> No conflicts across {report.documentsChecked} {report.documentsChecked === 1 ? "document" : "documents"}.
              </>
            )}
            {report.limited ? <span className="conflict-limited"> Only the newest documents and first passages were compared.</span> : null}
          </p>

          {report.conflicts.length ? (
            <ol className="conflict-list">
              {report.conflicts.map((conflict, index) => (
                <li key={`${conflict.older.chunkId}-${conflict.newer.chunkId}-${index}`} className="conflict-card">
                  <div className="claim-head">
                    <span className={`conflict-kind ${conflict.kind.toLowerCase()}`}>{kindLabels[conflict.kind]}</span>
                    <span className="claim-reason">{conflict.reason}</span>
                  </div>
                  <div className="conflict-sides">
                    <Side side={conflict.older} label="Older" onOpen={() => setOpened(citationOf(conflict.older))} />
                    <Side side={conflict.newer} label="Newer" newer onOpen={() => setOpened(citationOf(conflict.newer))} />
                  </div>
                </li>
              ))}
            </ol>
          ) : report.documentsChecked < 2 ? (
            <p className="check-empty">Upload at least two documents to compare them.</p>
          ) : null}
        </section>
      ) : searching ? (
        <p className="check-empty">Comparing your documents…</p>
      ) : null}

      {opened ? <SourceViewer citation={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  );
}
