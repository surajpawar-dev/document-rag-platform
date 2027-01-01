import { apiConfig } from "./config";
import { requestJson } from "./http";

export type ClaimVerdict = "SUPPORTED" | "CONTRADICTED" | "NOT_FOUND" | "NOT_CHECKED";

/** The passage a verdict rests on. */
export interface ClaimSource {
  documentId: string;
  chunkId: string;
  chunkOrder: number;
  fileName: string;
  page?: number;
  /** The sentence of the passage closest to the claim. */
  quote: string;
  passage: string;
}

export interface ClaimResult {
  index: number;
  text: string;
  verdict: ClaimVerdict;
  reason: string;
  source?: ClaimSource;
}

export interface ClaimCheck {
  claims: ClaimResult[];
  supported: number;
  contradicted: number;
  notFound: number;
  notChecked: number;
}

/** The longest text one check takes, the same limit the server sets. */
export const MAX_CLAIM_TEXT = 6000;

/** Checks each sentence of the text against the documents; every document when none are given. */
export function checkClaims(text: string, documentIds: string[], signal?: AbortSignal) {
  return requestJson<ClaimCheck>(`${apiConfig.queryBase}/api/v1/claims/check`, {
    method: "POST",
    body: JSON.stringify({ text, documentIds }),
    signal
  });
}

export const verdictLabels: Record<ClaimVerdict, string> = {
  SUPPORTED: "Supported",
  CONTRADICTED: "Contradicted",
  NOT_FOUND: "Not found",
  NOT_CHECKED: "Not checked"
};

/** A plain-text report of the check, to paste into an email or a review. */
export function claimReport(check: ClaimCheck) {
  const lines = [
    `Claim check: ${check.supported} supported, ${check.contradicted} contradicted, ${check.notFound} not found.`,
    ""
  ];
  for (const claim of check.claims) {
    if (claim.verdict === "NOT_CHECKED") continue;
    lines.push(`${verdictLabels[claim.verdict]}: ${claim.text}`);
    lines.push(`  ${claim.reason}`);
    if (claim.source) {
      const where = claim.source.page == null ? claim.source.fileName : `${claim.source.fileName}, page ${claim.source.page}`;
      lines.push(`  Source (${where}): "${claim.source.quote}"`);
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}
