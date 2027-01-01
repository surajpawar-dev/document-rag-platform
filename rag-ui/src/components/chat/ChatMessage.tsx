import { Bot, History, UserRound } from "lucide-react";
import { useMemo, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { type Citation, citationOfLink, groupCitations, linkCitations } from "../../lib/citations";
import type { ChatMessage as ChatMessageType, FeedbackRating } from "../../lib/types";
import { AnswerFeedback } from "./AnswerFeedback";
import { SourceCitations } from "./SourceCitations";
import { SourceViewer } from "./SourceViewer";

interface ChatMessageProps {
  message: ChatMessageType;
  /** Given for a saved answer that can be rated. */
  onRate?: (rating: FeedbackRating | null, comment?: string) => Promise<void>;
  /** Given for a saved answer to a repeat question, to answer it afresh. */
  onAskAgain?: () => void;
}

function savedTime(savedAt: string) {
  const when = new Date(savedAt);
  const sameDay = when.toDateString() === new Date().toDateString();
  return sameDay ? when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : when.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export function ChatMessage({ message, onRate, onAskAgain }: ChatMessageProps) {
  const [opened, setOpened] = useState<Citation | null>(null);
  const canRate = Boolean(onRate) && message.role === "assistant" && !message.isStreaming && !message.error && Boolean(message.content);
  const citations = useMemo(() => groupCitations(message.sources ?? []), [message.sources]);
  const content = message.content || (message.isStreaming ? "Thinking..." : "");
  const linked = useMemo(
    () => (citations.length ? linkCitations(content, new Set(citations.map((citation) => citation.number))) : content),
    [citations, content]
  );
  const components = useMemo<Components>(
    () => ({
      a: ({ href, children }) => {
        const number = citationOfLink(href);
        const citation = number === undefined ? undefined : citations.find((candidate) => candidate.number === number);
        if (citation) {
          return (
            <button type="button" className="cite-marker" title={`${citation.fileName}${citation.page === undefined ? "" : `, page ${citation.page}`}`} onClick={() => setOpened(citation)}>
              {citation.number}
            </button>
          );
        }
        return (
          <a href={href} target="_blank" rel="noreferrer noopener">
            {children}
          </a>
        );
      }
    }),
    [citations]
  );

  return (
    <article className={`chat-message ${message.role}`}>
      <div className="message-avatar">{message.role === "user" ? <UserRound size={18} /> : <Bot size={18} />}</div>
      <div className="message-body">
        <div className="message-meta">{message.role === "user" ? "You" : "Assistant"}</div>
        {message.error ? <div className="error-box">{message.error}</div> : null}
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {linked}
        </ReactMarkdown>
        {message.isStreaming ? <span className="streaming-cursor" /> : null}
        {message.savedAt && !message.isStreaming ? (
          <div className="saved-answer-note">
            <History size={14} aria-hidden="true" />
            <span>Same answer as at {savedTime(message.savedAt)}, so no new search was needed.</span>
            {onAskAgain ? (
              <button type="button" className="link-button" onClick={onAskAgain}>
                Ask again
              </button>
            ) : null}
          </div>
        ) : null}
        {citations.length ? <SourceCitations citations={citations} onOpen={setOpened} /> : null}
        {canRate && onRate ? <AnswerFeedback rating={message.feedback} onRate={onRate} /> : null}
      </div>
      {opened ? <SourceViewer citation={opened} onClose={() => setOpened(null)} /> : null}
    </article>
  );
}
