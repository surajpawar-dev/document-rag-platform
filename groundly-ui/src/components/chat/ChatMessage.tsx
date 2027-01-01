import { History } from "lucide-react";
import { CiteMark } from "../brand/CiteMark";
import { memo, useMemo, useState } from "react";
import type { Components } from "react-markdown";
import { type Citation, citationOfLink, groupCitations, linkCitations } from "../../lib/citations";
import type { ChatMessage as ChatMessageType, FeedbackRating } from "../../lib/types";
import { MarkdownAnswer } from "../markdown/MarkdownAnswer";
import { CopyButton } from "../ui/CopyButton";
import { AnswerFeedback } from "./AnswerFeedback";
import { GroundingBadge } from "./GroundingBadge";
import { SourceCitations } from "./SourceCitations";
import { SourceViewer } from "./SourceViewer";

interface ChatMessageProps {
  message: ChatMessageType;
  /** Given for a saved answer that can be rated. */
  onRate?: (messageId: string, rating: FeedbackRating | null, comment?: string) => Promise<void>;
  /** Given for a saved answer to a repeat question, to answer it afresh. */
  onAskAgain?: (messageId: string) => void;
}

function savedTime(savedAt: string) {
  const when = new Date(savedAt);
  const sameDay = when.toDateString() === new Date().toDateString();
  return sameDay ? when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : when.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

/** Shown until the first words of the answer arrive. On phones, where there is no avatar, the mark plays here. */
function Thinking() {
  return (
    <div className="thinking" role="status">
      <CiteMark size={22} thinking className="thinking-mark" />
      <span className="thinking-label">Finding the answer</span>
    </div>
  );
}

function UserMessage({ message }: { message: ChatMessageType }) {
  return (
    <article className="message user">
      <div className="message-content">
        <div className="user-bubble" dir="auto">{message.content}</div>
        <div className="message-actions">
          <CopyButton text={message.content} label="Copy question" />
        </div>
      </div>
    </article>
  );
}

function AssistantMessage({ message, onRate, onAskAgain }: ChatMessageProps) {
  const [opened, setOpened] = useState<Citation | null>(null);
  const citations = useMemo(() => groupCitations(message.sources ?? []), [message.sources]);
  const linked = useMemo(
    () => (citations.length ? linkCitations(message.content, new Set(citations.map((citation) => citation.number))) : message.content),
    [citations, message.content]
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

  const finished = !message.isStreaming && Boolean(message.content) && !message.error;
  return (
    <article className="message assistant">
      <div className="message-avatar" aria-hidden="true">
        <CiteMark size={28} thinking={Boolean(message.isStreaming && !message.content)} />
      </div>
      <div className="message-content">
        {message.error ? <div className="error-box">{message.error}</div> : null}
        {message.isStreaming && !message.content ? <Thinking /> : null}
        {message.content ? <MarkdownAnswer content={linked} components={components} streaming={message.isStreaming} /> : null}
        {message.savedAt && !message.isStreaming ? (
          <div className="saved-answer-note">
            <History size={14} aria-hidden="true" />
            <span>Same answer as at {savedTime(message.savedAt)}, so no new search was needed.</span>
            {onAskAgain ? (
              <button type="button" className="link-button" onClick={() => onAskAgain(message.id)}>
                Ask again
              </button>
            ) : null}
          </div>
        ) : null}
        {message.grounding && !message.isStreaming ? <GroundingBadge grounding={message.grounding} /> : null}
        {citations.length && !message.isStreaming ? <SourceCitations citations={citations} onOpen={setOpened} /> : null}
        {finished ? (
          <div className="message-actions">
            <CopyButton text={message.content} label="Copy answer" />
            {onRate ? <AnswerFeedback rating={message.feedback} onRate={(rating, comment) => onRate(message.id, rating, comment)} /> : null}
          </div>
        ) : null}
      </div>
      {opened ? <SourceViewer citation={opened} onClose={() => setOpened(null)} /> : null}
    </article>
  );
}

/** One message of the chat. Kept from redrawing while a later answer streams in. */
export const ChatMessage = memo(function ChatMessage(props: ChatMessageProps) {
  return props.message.role === "user" ? <UserMessage message={props.message} /> : <AssistantMessage {...props} />;
});
