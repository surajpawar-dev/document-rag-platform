/**
 * The services answer errors with an RFC 7807 problem body:
 * { type, title, status, detail, code, correlationId }.
 * Older answers used { error, message }, so both are read.
 */
export interface Problem {
  status: number;
  code?: string;
  message: string;
  correlationId?: string;
}

type ProblemBody = {
  title?: string;
  detail?: string;
  code?: string;
  correlationId?: string;
  message?: string;
  error?: string;
};

const STATUS_MESSAGES: Record<number, string> = {
  401: "Please sign in again.",
  403: "You do not have access to this.",
  404: "Not found.",
  413: "The file is too large.",
  429: "Too many attempts. Please wait a moment and try again.",
  503: "The service is busy right now. Please try again shortly."
};

export async function readProblem(response: Response, fallback: string): Promise<Problem> {
  let body: ProblemBody = {};
  try {
    body = (await response.json()) as ProblemBody;
  } catch {
    // Not JSON: use the status message
  }
  return {
    status: response.status,
    code: body.code ?? body.error,
    message:
      body.detail ?? body.message ?? STATUS_MESSAGES[response.status] ?? body.title ?? fallback,
    correlationId: body.correlationId ?? response.headers.get("X-Correlation-Id") ?? undefined
  };
}
