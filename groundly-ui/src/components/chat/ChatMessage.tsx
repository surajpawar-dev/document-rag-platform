import { Eye, History } from "lucide-react";
import { Link } from "react-router-dom";
import { CiteMark } from "../brand/CiteMark";
import { memo, useMemo, useState } from "react";
import { type Citation, groupCitations } from "../../lib/citations";
import type { ChatMessage as ChatMessageType, FeedbackRating } from "../../lib/types";
import { CopyButton } from "../ui/CopyButton";
import { AnswerFeedback } from "./AnswerFeedback";
import { CitedAnswer } from "./CitedAnswer";
import { GroundingBadge } from "./GroundingBadge";
import { SourceCitations } from "./SourceCitations";
import { SourceViewer } from "./SourceViewer";

interface ChatMessageProps {
  message: ChatMessageType;
  /** Given for a saved answer that can be rated. */
  onRate?: (messageId: string, rating: FeedbackRating | null, comment?: string) => Promise<void>;
  /** Given for a saved answer to a repeat question, to answer it afresh. */
  onAskAgain?: (messageId: string) => void;
  /** Given for a finished answer from the documents, to watch its question for answers that change. */
  onWatch?: (messageId: string) => Promise<void>;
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

type WatchState = { kind: "idle" } | { kind: "busy" } | { kind: "watching" } | { kind: "failed"; message: string };

/** Watches the question behind an answer, then says where a changed answer will show. */
function WatchButton({ onWatch }: { onWatch: () => Promise<void> }) {
  const [state, setState] = useState<WatchState>({ kind: "idle" });
  const watching = state.kind === "watching";
  const watch = async () => {
    setState({ kind: "busy" });
    try {
      await onWatch();
      setState({ kind: "watching" });
    } catch (error) {
      setState({ kind: "failed", message: error instanceof Error ? error.message : "Could not watch this question." });
    }
  };
  return (
    <>
      <button
        type="button"
        className={`icon-button${watching ? " active" : ""}`}
        title={watching ? "Watching this question" : "Watch this question"}
        aria-label={watching ? "Watching this question" : "Watch this question"}
        disabled={state.kind === "busy" || watching}
        onClick={() => void watch()}
      >
        <Eye size={15} aria-hidden="true" />
      </button>
      {watching ? (
        <span className="message-action-note" role="status">
          Watching. If a new upload changes this answer, it shows in <Link to="/watched">Watched</Link>.
        </span>
      ) : null}
      {state.kind === "failed" ? (
        <span className="message-action-note error" role="alert">
          {state.message}
        </span>
      ) : null}
    </>
  );
}

function AssistantMessage({ message, onRate, onAskAgain, onWatch }: ChatMessageProps) {
  const [opened, setOpened] = useState<Citation | null>(null);
  const citations = useMemo(() => groupCitations(message.sources ?? []), [message.sources]);
  const finished = !message.isStreaming && Boolean(message.content) && !message.error;
  return (
    <article className="message assistant">
      <div className="message-avatar" aria-hidden="true">
        <CiteMark size={28} thinking={Boolean(message.isStreaming && !message.content)} />
      </div>
      <div className="message-content">
        {message.error ? <div className="error-box">{message.error}</div> : null}
        {message.isStreaming && !message.content ? <Thinking /> : null}
        {message.content ? <CitedAnswer content={message.content} citations={citations} onOpen={setOpened} streaming={message.isStreaming} /> : null}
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
            {onWatch ? <WatchButton onWatch={() => onWatch(message.id)} /> : null}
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
