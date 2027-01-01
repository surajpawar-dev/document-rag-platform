import { ArrowLeft, FileText, MessageSquare, Minus, PenLine, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CiteMark } from "../components/brand/CiteMark";
import { SourceViewer } from "../components/chat/SourceViewer";
import { MarkedText } from "../components/ui/MarkedText";
import { PageHeader } from "../components/ui/PageHeader";
import {
  changedSentences,
  findAffectedAnswers,
  forgetSavedAnswers,
  getVersionChanges,
  type AffectedAnswer,
  type AffectedAnswers,
  type ChangeKind,
  type ChangeSide,
  type VersionChanges
} from "../lib/changesApi";
import { withoutCitationMarks, type Citation } from "../lib/citations";

const kindLabels: Record<ChangeKind, string> = { CHANGED: "Changed", ADDED: "Added", REMOVED: "Removed" };
const kindIcons: Record<ChangeKind, typeof Plus> = { CHANGED: PenLine, ADDED: Plus, REMOVED: Minus };

function day(value?: string) {
  return value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
}

function citationOf(side: ChangeSide, documentId: string, fileName: string): Citation {
  return {
    number: 0,
    documentId,
    fileName,
    page: side.pageNumber ?? undefined,
    bestScore: 0,
    passages: [{ documentId, chunkId: side.chunkId, chunkOrder: side.chunkOrder ?? 0, content: side.passage, score: 0 }]
  };
}

function AnswerCard({ answer }: { answer: AffectedAnswer }) {
  return (
    <li className={`affected-card${answer.usedChangedPart ? " changed" : ""}`}>
      <div className="affected-head">
        <span className="affected-kind">{answer.kind === "CHAT" ? "Chat" : "Saved answer"}</span>
        <time dateTime={answer.answeredAt}>{day(answer.answeredAt)}</time>
      </div>
      <strong className="affected-question">{answer.question ?? answer.title ?? "Untitled question"}</strong>
      {answer.answer ? <p className="affected-answer">{withoutCitationMarks(answer.answer)}</p> : null}
      {answer.changedSentence ? (
        <p className="affected-used">
          It used: <q>{answer.changedSentence}</q>
        </p>
      ) : null}
      {answer.conversationId ? (
        <Link className="claim-source-link" to={`/chat?session=${answer.conversationId}`}>
          <MessageSquare size={14} aria-hidden="true" />
          Open chat
        </Link>
      ) : null}
    </li>
  );
}

/** What differs between a version of a document and the one before it, and which answers it touches. */
export function ChangesPage() {
  const { id = "" } = useParams();
  const [changes, setChanges] = useState<VersionChanges | null>(null);
  const [answers, setAnswers] = useState<AffectedAnswers | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<ChangeKind | null>(null);
  const [opened, setOpened] = useState<Citation | null>(null);
  const [forgetting, setForgetting] = useState(false);
  const [forgotten, setForgotten] = useState<number | null>(null);

  useEffect(() => {
    const request = new AbortController();
    setChanges(null);
    setAnswers(null);
    setError("");
    getVersionChanges(id, request.signal)
      .then(async (found) => {
        setChanges(found);
        if (found.previousDocumentId && found.ready) {
          setAnswers(await findAffectedAnswers(found.previousDocumentId, changedSentences(found), request.signal));
        }
      })
      .catch((loadError: unknown) => {
        if (!request.signal.aborted) setError(loadError instanceof Error ? loadError.message : "Could not compare the versions.");
      });
    return () => request.abort();
  }, [id]);

  const listed = useMemo(() => (changes ? changes.changes.filter((change) => !filter || change.kind === filter) : []), [changes, filter]);
  const affected = answers?.answers.filter((answer) => answer.usedChangedPart) ?? [];
  const others = answers?.answers.filter((answer) => !answer.usedChangedPart) ?? [];
  const hasSaved = answers?.answers.some((answer) => answer.kind === "SAVED") ?? false;

  const forget = async () => {
    if (!changes?.previousDocumentId) return;
    setForgetting(true);
    try {
      const result = await forgetSavedAnswers(changes.previousDocumentId);
      setForgotten(result.forgotten);
      setAnswers((current) => (current ? { ...current, answers: current.answers.filter((answer) => answer.kind !== "SAVED") } : current));
    } catch (forgetError) {
      setError(forgetError instanceof Error ? forgetError.message : "Could not forget the saved answers.");
    } finally {
      setForgetting(false);
    }
  };

  const counts: Array<{ kind: ChangeKind; count: number }> = changes
    ? [
        { kind: "CHANGED", count: changes.changed },
        { kind: "ADDED", count: changes.added },
        { kind: "REMOVED", count: changes.removed }
      ]
    : [];

  return (
    <div className="page-stack check-page changes-page">
      <Link className="back-link" to="/documents">
        <ArrowLeft size={15} aria-hidden="true" /> Documents
      </Link>
      <PageHeader
        title="What changed"
        description={
          changes?.previousVersionNumber
            ? `${changes.fileName}: version ${changes.versionNumber} (${day(changes.uploadedAt)}) compared with version ${changes.previousVersionNumber} (${day(changes.previousUploadedAt)}).`
            : "Compares a version of a document with the one before it."
        }
      />

      {error ? (
        <div className="error-box" role="alert">
          {error}
        </div>
      ) : null}

      {!changes && !error ? (
        <p className="check-empty">
          <CiteMark size={16} thinking title="Comparing" /> Comparing the versions…
        </p>
      ) : null}

      {changes ? (
        <>
          <section className="changes-summary glass-panel" aria-label="Summary">
            <p className="changes-summary-line">{changes.summary}</p>
            {changes.ready && changes.previousDocumentId ? (
              <div className="check-summary">
                {counts.map(({ kind, count }) => {
                  const Icon = kindIcons[kind];
                  const active = filter === kind;
                  return (
                    <button
                      type="button"
                      key={kind}
                      className={`check-count-chip change-${kind.toLowerCase()}${active ? " active" : ""}`}
                      aria-pressed={active}
                      disabled={!count}
                      onClick={() => setFilter(active ? null : kind)}
                    >
                      <Icon size={15} aria-hidden="true" />
                      <strong>{count}</strong> {kindLabels[kind].toLowerCase()}
                    </button>
                  );
                })}
                <span className="check-count">{changes.unchanged} unchanged</span>
              </div>
            ) : null}
            {changes.limited ? <p className="conflict-limited">Only the first part of a long document was compared.</p> : null}
          </section>

          {answers ? (
            <section className="affected-section" aria-label="Answers this affects">
              <div className="affected-title">
                <h2>Answers this affects</h2>
                {hasSaved ? (
                  <button type="button" className="secondary-button compact" disabled={forgetting} onClick={() => void forget()}>
                    {forgetting ? "Forgetting" : "Forget saved answers"}
                  </button>
                ) : null}
              </div>
              {forgotten != null ? (
                <p className="affected-note">
                  {forgotten === 1 ? "1 saved answer was" : `${forgotten} saved answers were`} forgotten, so asking again gives a fresh answer from version {changes.versionNumber}.
                </p>
              ) : null}
              {affected.length ? (
                <>
                  <p className="affected-note">
                    {affected.length === 1 ? "1 answer used a part that changed." : `${affected.length} answers used a part that changed.`} Ask these again to get an answer from the new version.
                  </p>
                  <ul className="affected-list">
                    {affected.map((answer) => (
                      <AnswerCard key={`${answer.kind}-${answer.messageId ?? answer.question}-${answer.answeredAt}`} answer={answer} />
                    ))}
                  </ul>
                </>
              ) : (
                <p className="affected-note">No answer you saved or got in a chat used a part that changed.</p>
              )}
              {others.length ? (
                <details className="affected-others">
                  <summary>
                    {others.length === 1 ? "1 other answer" : `${others.length} other answers`} used version {changes.previousVersionNumber}, but not the parts that changed
                  </summary>
                  <ul className="affected-list">
                    {others.map((answer) => (
                      <AnswerCard key={`${answer.kind}-${answer.messageId ?? answer.question}-${answer.answeredAt}`} answer={answer} />
                    ))}
                  </ul>
                </details>
              ) : null}
            </section>
          ) : null}

          {listed.length ? (
            <ol className="change-list" aria-label="Changes">
              {listed.map((change, index) => {
                const Icon = kindIcons[change.kind];
                return (
                  <li key={`${change.kind}-${change.before?.chunkId ?? ""}-${change.after?.chunkId ?? ""}-${index}`} className={`change-card change-${change.kind.toLowerCase()}`}>
                    <div className="claim-head">
                      <span className={`change-kind change-${change.kind.toLowerCase()}`}>
                        <Icon size={14} aria-hidden="true" />
                        {kindLabels[change.kind]}
                      </span>
                      {change.reason ? <span className="claim-reason">{change.reason}</span> : null}
                    </div>
                    <div className={change.kind === "CHANGED" ? "conflict-sides" : undefined}>
                      {change.before ? (
                        <div className="change-side before">
                          {change.kind === "CHANGED" ? <span className="conflict-side-label">Version {changes.previousVersionNumber}</span> : null}
                          <blockquote className="conflict-quote">
                            <MarkedText text={change.before.sentence} marks={change.before.marks} />
                          </blockquote>
                          <button type="button" className="claim-source-link" onClick={() => setOpened(citationOf(change.before!, changes.previousDocumentId!, changes.fileName))}>
                            <FileText size={14} aria-hidden="true" />
                            Open in version {changes.previousVersionNumber}
                            {change.before.pageNumber == null ? "" : ` · page ${change.before.pageNumber}`}
                          </button>
                        </div>
                      ) : null}
                      {change.after ? (
                        <div className="change-side after">
                          {change.kind === "CHANGED" ? <span className="conflict-side-label">Version {changes.versionNumber}</span> : null}
                          <blockquote className="conflict-quote">
                            <MarkedText text={change.after.sentence} marks={change.after.marks} />
                          </blockquote>
                          <button type="button" className="claim-source-link" onClick={() => setOpened(citationOf(change.after!, changes.documentId, changes.fileName))}>
                            <FileText size={14} aria-hidden="true" />
                            Open in version {changes.versionNumber}
                            {change.after.pageNumber == null ? "" : ` · page ${change.after.pageNumber}`}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : null}
        </>
      ) : null}

      {opened ? <SourceViewer citation={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  );
}
