import { ArrowUp, Square } from "lucide-react";
import { type FormEvent, type KeyboardEvent, type ReactNode, forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

/** The tallest the box grows before it scrolls, in pixels. */
const MAX_HEIGHT = 220;

export interface ChatComposerHandle {
  focus: () => void;
}

interface ChatComposerProps {
  disabled?: boolean;
  isStreaming: boolean;
  onSubmit: (question: string) => void;
  onStop: () => void;
  /** Shown at the bottom left of the box, such as the menu that picks what to search. */
  tools?: ReactNode;
  autoFocus?: boolean;
  placeholder?: string;
}

export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(function ChatComposer(
  { disabled, isStreaming, onSubmit, onStop, tools, autoFocus, placeholder = "Ask anything" },
  ref
) {
  const [question, setQuestion] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus() }), []);

  // Grows with the question, up to a limit, so a long question stays readable.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, MAX_HEIGHT)}px`;
  }, [question]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || disabled || isStreaming) return;
    onSubmit(trimmed);
    setQuestion("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends; Shift+Enter starts a new line. Enter while a word is being composed finishes it.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  const canSend = Boolean(question.trim()) && !disabled;
  return (
    <form className="composer" onSubmit={submit}>
      <textarea
        dir="auto"
        ref={box}
        rows={1}
        value={question}
        disabled={disabled}
        placeholder={placeholder}
        aria-label="Your question"
        autoFocus={autoFocus}
        onChange={(event) => setQuestion(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="composer-bar">
        <div className="composer-tools">{tools}</div>
        {isStreaming ? (
          <button type="button" className="send-button stop" onClick={onStop} aria-label="Stop answering" title="Stop answering">
            <Square size={14} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button type="submit" className="send-button" disabled={!canSend} aria-label="Send question" title="Send question">
            <ArrowUp size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </form>
  );
});
