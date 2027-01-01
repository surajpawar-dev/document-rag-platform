import { ArrowUp, Square } from "lucide-react";
import { type FormEvent, type KeyboardEvent, type ReactNode, forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { VoiceControls, VoiceError } from "./VoiceInput";
import { useVoiceInput } from "../../hooks/useVoiceInput";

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
  // What was in the box before speaking, so spoken words are added to it and cancel restores it.
  const before = useRef("");

  const onHeard = useCallback((text: string) => {
    const typed = before.current.trimEnd();
    setQuestion(typed && text ? `${typed} ${text}` : typed || text);
  }, []);
  const voice = useVoiceInput({ onText: onHeard });
  const listening = voice.state !== "idle";

  const startSpeaking = () => {
    before.current = question;
    void voice.start();
  };
  const cancelSpeaking = () => {
    voice.cancel();
    setQuestion(before.current);
    box.current?.focus();
  };
  const doneSpeaking = () => {
    voice.stop();
    // The words stay in the box to be checked or changed before sending.
    window.setTimeout(() => {
      const element = box.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
    }, 0);
  };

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
    if (!trimmed || disabled || isStreaming || listening) return;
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
    <form className={listening ? "composer listening" : "composer"} onSubmit={submit}>
      <textarea
        dir="auto"
        ref={box}
        rows={1}
        value={question}
        disabled={disabled}
        placeholder={listening ? "Listening…" : placeholder}
        readOnly={listening}
        aria-label="Your question"
        autoFocus={autoFocus}
        onChange={(event) => setQuestion(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="composer-bar">
        {listening ? null : <div className="composer-tools">{tools}</div>}
        {voice.available ? <VoiceControls voice={voice} disabled={disabled} onStart={startSpeaking} onDone={doneSpeaking} onCancel={cancelSpeaking} /> : null}
        {listening ? null : isStreaming ? (
          <button type="button" className="send-button stop" onClick={onStop} aria-label="Stop answering" title="Stop answering">
            <Square size={14} fill="currentColor" aria-hidden="true" />
          </button>
        ) : (
          <button type="submit" className="send-button" disabled={!canSend} aria-label="Send question" title="Send question">
            <ArrowUp size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      {voice.error ? <VoiceError message={voice.error} onClose={voice.clearError} /> : null}
    </form>
  );
});
