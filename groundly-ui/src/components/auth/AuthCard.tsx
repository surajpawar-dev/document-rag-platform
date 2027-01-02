import type { FormEvent, ReactNode } from "react";
import { CiteMark } from "../brand/CiteMark";
import { markSizeFor } from "../brand/brandSize";
import { Wordmark } from "../brand/Wordmark";

/** Height of the name's capitals on the sign-in card; the mark is sized to match. */
const BRAND_CAPS = 17;

interface AuthCardProps {
  title: string;
  description?: ReactNode;
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}

/** The centred card, with the mark and name, that every sign-in page uses. */
export function AuthCard({ title, description, onSubmit, children }: AuthCardProps) {
  const body = (
    <>
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <CiteMark size={markSizeFor(BRAND_CAPS)} />
        </span>
        <span className="brand-name">
          <Wordmark capHeight={BRAND_CAPS} />
        </span>
      </div>
      <div className="auth-title">
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {children}
    </>
  );
  return (
    <div className="auth-page">
      {onSubmit ? (
        <form className="auth-card glass-panel" onSubmit={onSubmit}>
          {body}
        </form>
      ) : (
        <div className="auth-card glass-panel">{body}</div>
      )}
    </div>
  );
}
