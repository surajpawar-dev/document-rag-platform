import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { FeedbackRating } from "../../lib/types";

const MAX_COMMENT = 1000;

interface AnswerFeedbackProps {
  rating?: FeedbackRating;
  /** Saves a rating, or takes it back when given null. */
  onRate: (rating: FeedbackRating | null, comment?: string) => Promise<void>;
}

export function AnswerFeedback({ rating, onRate }: AnswerFeedbackProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [askWhy, setAskWhy] = useState(false);
  const [comment, setComment] = useState("");
  const [thanked, setThanked] = useState(false);

  const save = async (next: FeedbackRating | null, note?: string) => {
    setBusy(true);
    setError("");
    try {
      await onRate(next, note);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Your rating was not saved.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const choose = async (choice: FeedbackRating) => {
    const next = rating === choice ? null : choice;
    setThanked(false);
    const ok = await save(next);
    setAskWhy(ok && next === "DOWN");
    if (ok && next === "UP") setThanked(true);
  };

  const sendComment = async (event: FormEvent) => {
    event.preventDefault();
    const note = comment.trim();
    if (!note) return;
    if (await save("DOWN", note)) {
      setAskWhy(false);
      setComment("");
      setThanked(true);
    }
  };

  return (
    <div className="answer-feedback">
      <div className="answer-feedback-buttons">
        <button
          type="button"
          className={`icon-button${rating === "UP" ? " active" : ""}`}
          aria-label="Good answer"
          title="Good answer"
          aria-pressed={rating === "UP"}
          disabled={busy}
          onClick={() => void choose("UP")}
        >
          <ThumbsUp size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`icon-button${rating === "DOWN" ? " active" : ""}`}
          aria-label="Bad answer"
          title="Bad answer"
          aria-pressed={rating === "DOWN"}
          disabled={busy}
          onClick={() => void choose("DOWN")}
        >
          <ThumbsDown size={15} aria-hidden="true" />
        </button>
        {thanked ? <span className="answer-feedback-note">Thanks for the feedback.</span> : null}
      </div>
      {askWhy ? (
        <form className="answer-feedback-form" onSubmit={(event) => void sendComment(event)}>
          <input
            type="text"
            value={comment}
            maxLength={MAX_COMMENT}
            placeholder="What was wrong with this answer? (optional)"
            aria-label="What was wrong with this answer"
            onChange={(event) => setComment(event.target.value)}
          />
          <button type="submit" className="secondary-button" disabled={busy || !comment.trim()}>
            Send
          </button>
        </form>
      ) : null}
      {error ? <div className="error-box">{error}</div> : null}
    </div>
  );
}
