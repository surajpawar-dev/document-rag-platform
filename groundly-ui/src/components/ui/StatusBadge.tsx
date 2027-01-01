const finished = new Set(["indexed", "failed"]);

export function StatusBadge({ status, progress }: { status: string; progress?: number }) {
  const normalized = status.toLowerCase();
  const showProgress = progress !== undefined && !finished.has(normalized);
  return (
    <span className="status-cell">
      <span className={`status-badge status-${normalized}`}>{status.replace(/_/g, " ").toLowerCase()}</span>
      {showProgress ? (
        <span className="status-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={`${progress}% processed`}>
          <span style={{ width: `${progress}%` }} />
        </span>
      ) : null}
    </span>
  );
}
