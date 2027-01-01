import type { ReactNode } from "react";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  useDocumentTitle(title);

  return (
    <header className="page-header">
      <div className="page-heading">
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}
