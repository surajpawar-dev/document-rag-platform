import { Bot, UserRound } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage as ChatMessageType, FeedbackRating } from "../../lib/types";
import { AnswerFeedback } from "./AnswerFeedback";
import { SourceCitations } from "./SourceCitations";

interface ChatMessageProps {
  message: ChatMessageType;
  /** Given for a saved answer that can be rated. */
  onRate?: (rating: FeedbackRating | null, comment?: string) => Promise<void>;
}

export function ChatMessage({ message, onRate }: ChatMessageProps) {
  const canRate = Boolean(onRate) && message.role === "assistant" && !message.isStreaming && !message.error && Boolean(message.content);
  return (
    <article className={`chat-message ${message.role}`}>
      <div className="message-avatar">{message.role === "user" ? <UserRound size={18} /> : <Bot size={18} />}</div>
      <div className="message-body">
        <div className="message-meta">{message.role === "user" ? "You" : "Assistant"}</div>
        {message.error ? <div className="error-box">{message.error}</div> : null}
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content || (message.isStreaming ? "Thinking..." : "")}</ReactMarkdown>
        {message.isStreaming ? <span className="streaming-cursor" /> : null}
        {message.sources?.length ? <SourceCitations sources={message.sources} /> : null}
        {canRate && onRate ? <AnswerFeedback rating={message.feedback} onRate={onRate} /> : null}
      </div>
    </article>
  );
}
