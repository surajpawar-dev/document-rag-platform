import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { copyText } from "../../lib/clipboard";

/** How long the button shows that the copy worked. */
const CONFIRM_MS = 1600;

interface CopyButtonProps {
  text: string;
  /** What is copied, for the tooltip and screen readers. */
  label?: string;
  /** Shows the word next to the icon, as the code block header does. */
  showText?: boolean;
  /** The words shown beside the icon with showText; short by default, like a code block's Copy. */
  shownLabel?: string;
  className?: string;
}

export function CopyButton({ text, label = "Copy", showText = false, shownLabel = "Copy", className = "icon-button" }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const name = copied ? "Copied" : label;
  return (
    <button
      type="button"
      className={`${className}${copied ? " copied" : ""}`}
      title={showText ? undefined : name}
      aria-label={name}
      onClick={() => void copyText(text).then(setCopied)}
    >
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
      {showText ? <span>{copied ? "Copied" : shownLabel}</span> : null}
    </button>
  );
}
