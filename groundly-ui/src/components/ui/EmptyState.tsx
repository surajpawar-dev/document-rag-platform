import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  /** One line on what to do first. */
  hint: string;
  /** A page to go to for that first step, when it is on another page. */
  action?: { label: string; to: string };
  className?: string;
}

/** What an empty page shows: what would be here, and the first step to fill it. */
export function EmptyState({ icon, title, hint, action, className }: EmptyStateProps) {
  return (
    <div className={`empty-state${className ? ` ${className}` : ""}`}>
      <span className="empty-state-icon" aria-hidden="true">
        {icon}
      </span>
      <strong className="empty-state-title">{title}</strong>
      <p className="empty-state-hint">{hint}</p>
      {action ? (
        <Link className="secondary-button compact" to={action.to}>
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}
