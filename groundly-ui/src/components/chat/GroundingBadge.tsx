import { AlertTriangle, ChevronDown, SearchX, ShieldCheck } from "lucide-react";
import { useId, useState } from "react";
import { groundingSummary } from "../../lib/grounding";
import type { Grounding } from "../../lib/types";

const ICONS = {
  STRONG: ShieldCheck,
  PARTIAL: AlertTriangle,
  WEAK: AlertTriangle,
  NOT_FOUND: SearchX
} as const;

/**
 * How well the documents back an answer: a meter with the score, and the sentences they do not
 * back, which open on a tap. A weak answer gets a plain warning to treat it as a guess.
 */
export function GroundingBadge({ grounding }: { grounding: Grounding }) {
  const [open, setOpen] = useState(grounding.level === "WEAK");
  const listId = useId();
  const summary = groundingSummary(grounding);
  if (!summary) return null;
  const Icon = ICONS[grounding.level as keyof typeof ICONS] ?? ShieldCheck;
  const unsupported = grounding.unsupported ?? [];
  const level = grounding.level.toLowerCase().replace("_", "-");

  return (
    <div className={`grounding grounding-${level}`}>
      <div className="grounding-row">
        <Icon size={15} aria-hidden="true" className="grounding-icon" />
        <span className="grounding-label">{summary.label}</span>
        {grounding.score !== undefined && grounding.level !== "NOT_FOUND" ? (
          <span className="grounding-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={grounding.score} aria-label="Grounding score">
            <span className="grounding-meter-fill" style={{ width: `${grounding.score}%` }} />
          </span>
        ) : null}
        {grounding.level !== "NOT_FOUND" ? <span className="grounding-score">{grounding.score}</span> : null}
        <span className="grounding-detail">{summary.detail}</span>
        {unsupported.length ? (
          <button type="button" className="grounding-toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((shown) => !shown)}>
            {open ? "Hide" : "What isn't backed"}
            <ChevronDown size={14} aria-hidden="true" className={open ? "flipped" : undefined} />
          </button>
        ) : null}
      </div>
      {grounding.level === "WEAK" ? <p className="grounding-warning">Most of this isn't in your documents, so treat it as a guess.</p> : null}
      {open && unsupported.length ? (
        <ul id={listId} className="grounding-unsupported">
          {unsupported.map((sentence) => (
            <li key={sentence} dir="auto">
              {sentence}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
