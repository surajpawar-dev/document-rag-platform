interface FileSkeletonProps {
  pdf: boolean;
  label?: string;
}

/**
 * The shape of the file while it's on its way: the bar and a blank page where it will be drawn, so
 * nothing moves when the file itself arrives.
 */
export function FileSkeleton({ pdf, label = "Opening the file..." }: FileSkeletonProps) {
  return (
    <div className={`original-file${pdf ? " is-pdf" : ""}`}>
      <div className="original-bar" role="status" aria-live="polite">
        <span>{label}</span>
      </div>
      <div className={`original-page${pdf ? " is-pdf" : ""}`} aria-busy="true">
        {pdf ? <div className="pdf-sheet is-empty" /> : null}
      </div>
    </div>
  );
}
