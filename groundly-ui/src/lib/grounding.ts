import type { Grounding } from "./types";

const LABELS: Record<string, string> = {
  STRONG: "Backed by your documents",
  PARTIAL: "Partly backed",
  WEAK: "Weakly backed",
  NOT_FOUND: "Not in your documents"
};

/** A short label and detail for a grounding score; nothing for an answer that wasn't checked. */
export function groundingSummary(grounding: Grounding | undefined) {
  if (!grounding || !LABELS[grounding.level]) return undefined;
  if (grounding.level === "NOT_FOUND") {
    return { label: LABELS.NOT_FOUND, detail: "Nothing was made up" };
  }
  const { supportedSentences: backed, checkedSentences: checked } = grounding;
  return { label: LABELS[grounding.level], detail: `${backed} of ${checked} ${checked === 1 ? "sentence" : "sentences"} found in the sources` };
}

/** One line for an exported chat, such as "Backed by your documents (86/100)". */
export function groundingLine(grounding: Grounding | undefined) {
  const summary = groundingSummary(grounding);
  if (!summary || !grounding) return undefined;
  return grounding.level === "NOT_FOUND" ? summary.label : `${summary.label} (${grounding.score}/100, ${summary.detail})`;
}
