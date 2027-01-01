import { Eye, EyeOff, RefreshCw } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { CiteMark } from "../components/brand/CiteMark";
import { CitedAnswer } from "../components/chat/CitedAnswer";
import { GroundingBadge } from "../components/chat/GroundingBadge";
import { ScopeSelector } from "../components/chat/ScopeSelector";
import { SourceCitations } from "../components/chat/SourceCitations";
import { SourceViewer } from "../components/chat/SourceViewer";
import { PageHeader } from "../components/ui/PageHeader";
import { useServerList } from "../lib/changes";
import { type Citation, fileNameOf, groupCitations } from "../lib/citations";
import { listCollections } from "../lib/collectionsApi";
import { listDocuments } from "../lib/documentsApi";
import type { SearchScope } from "../lib/types";
import { checkWatches, listWatches, markWatchSeen, stopWatching, watchQuestion, type WatchedQuestion } from "../lib/watchesApi";
import { EmptyState } from "../components/ui/EmptyState";

const MAX_QUESTION = 2000;

function dateOf(value: string) {
  return new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** Files the new answer draws on that the one before did not. */
function newFiles(watch: WatchedQuestion) {
  const before = new Set((watch.previousSources ?? []).map(fileNameOf));
  return [...new Set((watch.sources ?? []).map(fileNameOf))].filter((name) => !before.has(name));
}

function Answer({ content, sources, onOpen }: { content: string; sources?: WatchedQuestion["sources"]; onOpen: (citation: Citation) => void }) {
  const citations = useMemo(() => groupCitations(sources ?? []), [sources]);
  return (
    <>
      <div className="watch-answer">
        <CitedAnswer content={content} citations={citations} onOpen={onOpen} />
      </div>
      {citations.length ? <SourceCitations citations={citations} onOpen={onOpen} /> : null}
    </>
  );
}

function WatchCard({ watch, onOpen }: { watch: WatchedQuestion; onOpen: (citation: Citation) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "That did not work.");
      setBusy(false);
    }
  };
  const shownBefore = Boolean(watch.changedAt && watch.previousAnswer);
  const added = shownBefore ? newFiles(watch) : [];

  return (
    <li className={`watch-card${watch.changed ? " changed" : ""}`}>
      <div className="watch-head">
        <h2 className="watch-question" dir="auto">
          {watch.question}
        </h2>
        {watch.changed ? <span className="watch-badge">Changed</span> : null}
      </div>
      <p className="watch-meta">
        {watch.changedAt ? `Answer changed ${dateOf(watch.changedAt)}` : `Watching since ${dateOf(watch.createdAt)}`}
        {watch.checkedAt ? ` · Checked ${dateOf(watch.checkedAt)}` : ""}
        {watch.mode === "SPECIFIC" ? ` · ${watch.documentIds?.length ?? 0} ${watch.documentIds?.length === 1 ? "document" : "documents"}` : " · All documents"}
      </p>

      {shownBefore ? (
        <div className="conflict-sides watch-sides">
          <div className="conflict-side">
            <div className="conflict-side-head">
              <span className="conflict-side-label">Before</span>
            </div>
            <Answer content={watch.previousAnswer ?? ""} sources={watch.previousSources} onOpen={onOpen} />
          </div>
          <div className="conflict-side newer">
            <div className="conflict-side-head">
              <span className="conflict-side-label">Now</span>
              {added.length ? <span className="watch-new-files">New source: {added.join(", ")}</span> : null}
            </div>
            <Answer content={watch.answer} sources={watch.sources} onOpen={onOpen} />
            {watch.grounding ? <GroundingBadge grounding={watch.grounding} /> : null}
          </div>
        </div>
      ) : (
        <div className="watch-now">
          <Answer content={watch.answer} sources={watch.sources} onOpen={onOpen} />
          {watch.grounding ? <GroundingBadge grounding={watch.grounding} /> : null}
        </div>
      )}

      {error ? (
        <div className="error-box" role="alert">
          {error}
        </div>
      ) : null}
      <div className="watch-actions">
        {watch.changed ? (
          <button type="button" className="secondary-button compact" disabled={busy} onClick={() => void act(() => markWatchSeen(watch.id))}>
            <Eye size={15} aria-hidden="true" />
            Mark as seen
          </button>
        ) : null}
        <button type="button" className="secondary-button compact" disabled={busy} onClick={() => void act(() => stopWatching(watch.id))}>
          <EyeOff size={15} aria-hidden="true" />
          Stop watching
        </button>
      </div>
    </li>
  );
}

/** Questions someone keeps an eye on. Each is asked again when the documents change, and a changed answer is shown next to the old one. */
export function WatchesPage() {
  const { items: watches, error: loadError } = useServerList("watches", listWatches);
  const documents = useServerList("documents", listDocuments).items;
  const collections = useServerList("collections", listCollections).items;
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState<SearchScope>({ mode: "ALL_DOCUMENTS", documentIds: [], collectionId: "" });
  const [adding, setAdding] = useState(false);
  const [checking, setChecking] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [opened, setOpened] = useState<Citation | null>(null);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const words = question.trim();
    if (!words || adding) return;
    if (scope.mode === "SPECIFIC" && !scope.documentIds.length) {
      setError("Pick at least one document, or watch all of them.");
      return;
    }
    if (scope.mode === "COLLECTION" && !scope.collectionId) {
      setError("Pick a collection, or watch all documents.");
      return;
    }
    setAdding(true);
    setError("");
    setNote("");
    try {
      const ids = scope.mode === "COLLECTION" ? collections.find((item) => item.id === scope.collectionId)?.documentIds ?? [] : scope.documentIds;
      await watchQuestion(words, scope.mode === "ALL_DOCUMENTS" ? "ALL_DOCUMENTS" : "SPECIFIC", scope.mode === "ALL_DOCUMENTS" ? [] : ids);
      setQuestion("");
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Could not watch this question.");
    } finally {
      setAdding(false);
    }
  };

  const checkNow = async () => {
    setChecking(true);
    setError("");
    setNote("");
    try {
      const result = await checkWatches(true);
      const asked = `Checked ${result.checked} ${result.checked === 1 ? "question" : "questions"}.`;
      setNote(result.changed ? `${asked} ${result.changed} ${result.changed === 1 ? "answer has" : "answers have"} changed since you last looked.` : `${asked} No answers have changed.`);
    } catch (checkError) {
      setError(checkError instanceof Error ? checkError.message : "Could not check the questions.");
    } finally {
      setChecking(false);
    }
  };

  const changed = watches.filter((watch) => watch.changed).length;

  return (
    <div className="page-stack check-page watches-page">
      <PageHeader
        title="Watched"
        description="Questions you want to keep an eye on. When a new upload changes an answer, it shows here next to the answer before."
        actions={
          watches.length ? (
            <button type="button" className="secondary-button compact" disabled={checking} onClick={() => void checkNow()}>
              {checking ? <CiteMark size={15} thinking title="Checking" /> : <RefreshCw size={15} aria-hidden="true" />}
              {checking ? "Checking" : "Check now"}
            </button>
          ) : null
        }
      />

      <form className="check-form glass-panel" onSubmit={(event) => void add(event)}>
        <label className="sr-only" htmlFor="watch-question">
          Question to watch
        </label>
        <input
          id="watch-question"
          className="watch-input"
          dir="auto"
          value={question}
          maxLength={MAX_QUESTION}
          placeholder="Type a question to keep an eye on"
          onChange={(event) => setQuestion(event.target.value)}
        />
        <div className="check-toolbar">
          <div className="scope-down">
            <ScopeSelector scope={scope} documents={documents} collections={collections} onChange={setScope} documentsOnly />
          </div>
          <button type="submit" className="primary-action" disabled={adding || !question.trim()}>
            {adding ? <CiteMark size={16} thinking title="Finding the answer" /> : <Eye size={16} aria-hidden="true" />}
            {adding ? "Finding the answer" : "Watch"}
          </button>
        </div>
      </form>

      {error || loadError ? (
        <div className="error-box" role="alert">
          {error || loadError}
        </div>
      ) : null}
      {note ? (
        <p className="conflict-summary" role="status">
          {note}
        </p>
      ) : null}

      {watches.length ? (
        <section className="check-results" aria-label="Watched questions">
          {changed ? (
            <p className="conflict-summary">
              <strong>
                {changed} {changed === 1 ? "answer" : "answers"} changed
              </strong>{" "}
              since you last looked, shown first.
            </p>
          ) : null}
          <ol className="conflict-list">
            {watches.map((watch) => (
              <WatchCard key={watch.id} watch={watch} onOpen={setOpened} />
            ))}
          </ol>
        </section>
      ) : (
        <EmptyState
          icon={<Eye size={18} />}
          title="No watched questions yet"
          hint="Watch a question above, or tap the eye under any answer in a chat. This page shows when a new upload changes its answer."
        />
      )}

      {opened ? <SourceViewer citation={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  );
}
