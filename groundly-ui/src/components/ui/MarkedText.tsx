import { Fragment } from "react";

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Text with some of its words highlighted, matched as whole words. */
export function MarkedText({ text, marks, className }: { text: string; marks: string[]; className?: string }) {
  if (!marks.length) return <>{text}</>;
  const pattern = new RegExp(`(?<![\\p{L}\\d])(${marks.map(escapeRegExp).join("|")})(?![\\p{L}\\d])`, "giu");
  return (
    <>
      {text.split(pattern).map((part, index) =>
        index % 2 ? (
          <mark key={index} className={className}>
            {part}
          </mark>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        )
      )}
    </>
  );
}
