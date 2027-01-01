import { Search, X } from "lucide-react";
import { forwardRef, Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { withoutCitationMarks } from "../../lib/citations";
import { searchConversations } from "../../lib/conversationsApi";
import type { ConversationSearchHit } from "../../lib/types";

/** Waits this long after the last key before searching, so each word isn't a request. */
const TYPING_PAUSE_MS = 250;
/** Fewer letters than this match too much to be useful. */
const MIN_LETTERS = 2;

interface ChatSearchProps {
  words: string;
  onWordsChange: (words: string) => void;
}

/** The search box above the chat list. */
export const ChatSearchBox = forwardRef<HTMLInputElement, ChatSearchProps>(function ChatSearchBox({ words, onWordsChange }, ref) {
  return (
    <div className="chat-search" role="search">
      <Search size={15} aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        value={words}
        placeholder="Search chats"
        aria-label="Search chats"
        onChange={(event) => onWordsChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onWordsChange("");
        }}
      />
      {words ? (
        <button type="button" className="chat-search-clear" aria-label="Clear search" onClick={() => onWordsChange("")}>
          <X size={14} />
        </button>
      ) : (
        <kbd className="chat-search-key" aria-hidden="true">
          {navigator.platform.toLowerCase().includes("mac") ? "⌘K" : "Ctrl K"}
        </kbd>
      )}
    </div>
  );
});

type SearchState =
  | { status: "searching" }
  | { status: "done"; hits: ConversationSearchHit[] }
  | { status: "failed"; message: string };

/** Results for the words in the search box, in place of the recent chats. */
export function ChatSearchResults({ words, openChat }: { words: string; openChat: string | null }) {
  const trimmed = words.trim().replace(/\s+/g, " ");
  const [state, setState] = useState<SearchState>({ status: "searching" });

  useEffect(() => {
    if (trimmed.length < MIN_LETTERS) return;
    const controller = new AbortController();
    setState({ status: "searching" });
    const timer = window.setTimeout(() => {
      searchConversations(trimmed, controller.signal)
        .then((hits) => setState({ status: "done", hits }))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setState({ status: "failed", message: error instanceof Error ? error.message : "Search failed." });
        });
    }, TYPING_PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  if (trimmed.length < MIN_LETTERS) {
    return <p className="history-empty">Type at least {MIN_LETTERS} letters.</p>;
  }
  if (state.status === "searching") {
    return (
      <div className="skeleton-stack search-loading" aria-label="Searching">
        <span className="skeleton" />
        <span className="skeleton" />
        <span className="skeleton" />
      </div>
    );
  }
  if (state.status === "failed") {
    return <p className="history-empty error-text">{state.message}</p>;
  }
  if (!state.hits.length) {
    return <p className="history-empty">No chats mention “{trimmed}”.</p>;
  }
  return (
    <section className="history-group" aria-live="polite">
      <h2 className="section-label">
        {state.hits.length} {state.hits.length === 1 ? "chat" : "chats"}
      </h2>
      {state.hits.map((hit) => (
        <Link
          key={hit.id}
          to={`/chat?session=${hit.id}`}
          className={`search-hit${openChat === hit.id ? " active" : ""}`}
          aria-current={openChat === hit.id ? "page" : undefined}
        >
          <span className="search-hit-title">
            <Highlight text={hit.title || "Untitled chat"} words={trimmed} />
          </span>
          {hit.snippet ? (
            <span className="search-hit-snippet">
              {hit.role === "user" ? "You: " : ""}
              <Highlight text={withoutCitationMarks(hit.snippet)} words={trimmed} />
            </span>
          ) : null}
        </Link>
      ))}
    </section>
  );
}

/** Marks each place the words appear, ignoring case. */
function Highlight({ text, words }: { text: string; words: string }) {
  const lower = text.toLowerCase();
  const needle = words.toLowerCase();
  const parts: { text: string; match: boolean }[] = [];
  let from = 0;
  for (let at = lower.indexOf(needle); at >= 0 && needle; at = lower.indexOf(needle, from)) {
    if (at > from) parts.push({ text: text.slice(from, at), match: false });
    parts.push({ text: text.slice(at, at + needle.length), match: true });
    from = at + needle.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from), match: false });
  return (
    <>
      {parts.map((part, index) => (part.match ? <mark key={index}>{part.text}</mark> : <Fragment key={index}>{part.text}</Fragment>))}
    </>
  );
}
