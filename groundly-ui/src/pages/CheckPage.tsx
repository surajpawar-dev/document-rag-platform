import { CircleCheck, CircleHelp, CircleMinus, CircleX, FileText, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CiteMark } from "../components/brand/CiteMark";
import { ScopeSelector } from "../components/chat/ScopeSelector";
import { SourceViewer } from "../components/chat/SourceViewer";
import { CopyButton } from "../components/ui/CopyButton";
import { PageHeader } from "../components/ui/PageHeader";
import { useServerList } from "../lib/changes";
import type { Citation } from "../lib/citations";
import { checkClaims, claimReport, MAX_CLAIM_TEXT, verdictLabels, type ClaimCheck, type ClaimResult, type ClaimSource, type ClaimVerdict } from "../lib/claimsApi";
import { listCollections } from "../lib/collectionsApi";
import { listDocuments } from "../lib/documentsApi";
import type { SearchScope } from "../lib/types";

const verdictIcons: Record<ClaimVerdict, typeof CircleCheck> = {
  SUPPORTED: CircleCheck,
  CONTRADICTED: CircleX,
  NOT_FOUND: CircleHelp,
  NOT_CHECKED: CircleMinus
};

/** The order results are listed in when the filter shows everything: problems first. */
const shownFirst: ClaimVerdict[] = ["CONTRADICTED", "NOT_FOUND", "SUPPORTED"];

const example =
  "Hi team, a quick summary of the travel rules. Employees can work remotely five days a week. Remote work needs a manager's approval. Expenses are paid every month.";

function verdictClass(verdict: ClaimVerdict) {
  return verdict.toLowerCase().replace("_", "-");
}

function citationOf(source: ClaimSource): Citation {
  return {
    number: 0,
    documentId: source.documentId,
    fileName: source.fileName,
    page: source.page ?? undefined,
    bestScore: 0,
    passages: [{ documentId: source.documentId, chunkId: source.chunkId, chunkOrder: source.chunkOrder, content: source.passage, score: 0 }]
  };
}

/** Paste a paragraph, report or email and see which sentences the documents back. */
export function CheckPage() {
  const [text, setText] = useState("");
  const [scope, setScope] = useState<SearchScope>({ mode: "ALL_DOCUMENTS", documentIds: [], collectionId: "" });
  const [check, setCheck] = useState<ClaimCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<ClaimVerdict | null>(null);
  const [opened, setOpened] = useState<Citation | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  const documents = useServerList("documents", listDocuments).items;
  const collections = useServerList("collections", listCollections).items;

  useEffect(() => () => controller.current?.abort(), []);

  const documentIds = scope.mode === "COLLECTION" ? collections.find((item) => item.id === scope.collectionId)?.documentIds ?? [] : scope.mode === "SPECIFIC" ? scope.documentIds : [];

  const scopeProblem = () => {
    if (scope.mode === "SPECIFIC" && !scope.documentIds.length) return "Pick at least one document to check against.";
    if (scope.mode === "COLLECTION" && !scope.collectionId) return "Pick a collection to check against.";
    return "";
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = scopeProblem();
    if (problem) {
      setError(problem);
      return;
    }
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setChecking(true);
    setError("");
    setFilter(null);
    setFocused(null);
    try {
      setCheck(await checkClaims(text.trim(), documentIds, request.signal));
    } catch (checkError) {
      if (request.signal.aborted) return;
      setError(checkError instanceof Error ? checkError.message : "Could not check the text.");
    } finally {
      if (controller.current === request) setChecking(false);
    }
  };

  const listed = useMemo(() => {
    if (!check) return [];
    const checked = check.claims.filter((claim) => claim.verdict !== "NOT_CHECKED");
    if (filter) return checked.filter((claim) => claim.verdict === filter);
    return [...checked].sort((a, b) => shownFirst.indexOf(a.verdict) - shownFirst.indexOf(b.verdict) || a.index - b.index);
  }, [check, filter]);

  const goTo = (claim: ClaimResult) => {
    setFocused(claim.index);
    if (filter && filter !== claim.verdict) setFilter(null);
    window.requestAnimationFrame(() => document.getElementById(`claim-${claim.index}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const counts: Array<{ verdict: ClaimVerdict; count: number }> = check
    ? [
        { verdict: "CONTRADICTED", count: check.contradicted },
        { verdict: "NOT_FOUND", count: check.notFound },
        { verdict: "SUPPORTED", count: check.supported }
      ]
    : [];

  return (
    <div className="page-stack check-page">
      <PageHeader title="Check claims" description="Paste a paragraph, report or email. Each sentence is checked against your documents and marked supported, contradicted or not found, with its source." />

      <form className="check-form glass-panel" onSubmit={(event) => void submit(event)}>
        <label className="sr-only" htmlFor="claim-text">
          Text to check
        </label>
        <textarea
          id="claim-text"
          className="check-input"
          value={text}
          maxLength={MAX_CLAIM_TEXT}
          rows={7}
          placeholder="Paste a paragraph, report or email"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && text.trim() && !checking) void submit(event);
          }}
        />
        <div className="check-toolbar">
          <div className="scope-down">
            <ScopeSelector scope={scope} documents={documents} collections={collections} onChange={setScope} documentsOnly />
          </div>
          <span className="check-count">
            {text.length.toLocaleString()} / {MAX_CLAIM_TEXT.toLocaleString()}
          </span>
          {!text ? (
            <button type="button" className="secondary-button compact" onClick={() => setText(example)}>
              Try an example
            </button>
          ) : (
            <button
              type="button"
              className="secondary-button compact"
              onClick={() => {
                setText("");
                setCheck(null);
                setError("");
              }}
            >
              Clear
            </button>
          )}
          <button type="submit" className="primary-action" disabled={!text.trim() || checking}>
            {checking ? <CiteMark size={16} thinking title="Checking" /> : <ShieldCheck size={16} aria-hidden="true" />}
            {checking ? "Checking" : "Check claims"}
          </button>
        </div>
      </form>

      {error ? (
        <div className="error-box" role="alert">
          {error}
        </div>
      ) : null}

      {check ? (
        <section className="check-results" aria-live="polite" aria-label="Check results">
          <div className="check-summary">
            {counts.map(({ verdict, count }) => {
              const Icon = verdictIcons[verdict];
              const active = filter === verdict;
              return (
                <button
                  type="button"
                  key={verdict}
                  className={`check-count-chip ${verdictClass(verdict)}${active ? " active" : ""}`}
                  aria-pressed={active}
                  disabled={!count}
                  onClick={() => setFilter(active ? null : verdict)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <strong>{count}</strong> {verdictLabels[verdict].toLowerCase()}
                </button>
              );
            })}
            <CopyButton text={claimReport(check)} label="Copy report" shownLabel="Copy report" showText className="secondary-button compact check-copy" />
          </div>

          <p className="check-marked glass-panel">
            {check.claims.map((claim) => (
              <span key={claim.index}>
                {claim.verdict === "NOT_CHECKED" ? (
                  claim.text
                ) : (
                  <button type="button" className={`claim-mark ${verdictClass(claim.verdict)}${focused === claim.index ? " focused" : ""}`} title={`${verdictLabels[claim.verdict]}: ${claim.reason}`} onClick={() => goTo(claim)}>
                    {claim.text}
                  </button>
                )}{" "}
              </span>
            ))}
          </p>

          {listed.length ? (
            <ol className="claim-list">
              {listed.map((claim) => {
                const Icon = verdictIcons[claim.verdict];
                return (
                  <li key={claim.index} id={`claim-${claim.index}`} className={`claim-card ${verdictClass(claim.verdict)}${focused === claim.index ? " focused" : ""}`}>
                    <div className="claim-head">
                      <span className={`claim-verdict ${verdictClass(claim.verdict)}`}>
                        <Icon size={15} aria-hidden="true" />
                        {verdictLabels[claim.verdict]}
                      </span>
                      <span className="claim-reason">{claim.reason}</span>
                    </div>
                    <p className="claim-text">{claim.text}</p>
                    {claim.source ? (
                      <div className="claim-source">
                        <blockquote>{claim.source.quote}</blockquote>
                        <button type="button" className="claim-source-link" onClick={() => setOpened(citationOf(claim.source!))}>
                          <FileText size={14} aria-hidden="true" />
                          {claim.source.fileName}
                          {claim.source.page == null ? "" : ` · page ${claim.source.page}`}
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="check-empty">There were no sentences long enough to check.</p>
          )}
        </section>
      ) : null}

      {opened ? <SourceViewer citation={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  );
}
