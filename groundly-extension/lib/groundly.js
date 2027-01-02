// Talks to a Groundly server: trades a personal API key for a short-lived token, asks a question
// and reads the streamed answer. Plain browser JavaScript, shared by the popup and the options page,
// and loaded by the tests in Node.

/** The server rejects longer questions. */
export const MAX_QUESTION_LENGTH = 2000;

/** Asked when someone selects text and asks nothing of their own. */
export const DEFAULT_QUESTION = "What do my documents say about this?";

/** Every personal API key starts with this. */
export const API_KEY_PREFIX = "gly_";

/** A token is renewed this long before it runs out, so a question never starts with a stale one. */
const TOKEN_MARGIN_MS = 60_000;

const KEY_TOKEN_PATH = "/auth-api/api/v1/auth/api-keys/token";
const QUERY_PATH = "/query-api/api/v1/query/stream";
const SOURCES_PER_ANSWER = 8;

const GROUNDING_LABELS = {
  STRONG: "Backed by your documents",
  PARTIAL: "Partly backed",
  WEAK: "Weakly backed",
  NOT_FOUND: "Not in your documents"
};

/** An error with a message that can be shown as it is. */
export class GroundlyError extends Error {
  constructor(message, { signInAgain = false } = {}) {
    super(message);
    this.name = "GroundlyError";
    this.signInAgain = signInAgain;
  }
}

/**
 * The server's address as typed, reduced to its origin, such as "https://groundly.example.com".
 * Only https is accepted, except on this computer.
 */
export function normaliseServer(address) {
  const typed = String(address ?? "").trim();
  if (!typed) throw new GroundlyError("Enter the address you open Groundly at.");
  // With no scheme typed, a server on this computer is reached over http and any other over https.
  const scheme = /^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(typed) ? "http" : "https";
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `${scheme}://${typed}`);
  } catch {
    throw new GroundlyError("That doesn't look like a web address.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new GroundlyError("Use an https address. Plain http works only for localhost.");
  }
  return url.origin;
}

/** A personal API key as made on Groundly's Settings page. */
export function normaliseApiKey(key) {
  const trimmed = String(key ?? "").trim();
  if (!trimmed.startsWith(API_KEY_PREFIX) || trimmed.length < 20 || /\s/.test(trimmed)) {
    throw new GroundlyError("Paste the whole API key from Groundly's Settings page.");
  }
  return trimmed;
}

/**
 * The question sent to the server: the words typed, then the selected text and the page it came
 * from. The selection is shortened, never the typed words, to keep within the server's limit.
 */
export function buildQuestion({ question, selection, pageTitle, pageUrl }) {
  const asked = String(question ?? "").trim();
  const selected = String(selection ?? "").replace(/\s+/g, " ").trim();
  if (!selected) {
    if (!asked) throw new GroundlyError("Type a question, or select some text on the page first.");
    return asked.slice(0, MAX_QUESTION_LENGTH);
  }
  const head = asked || DEFAULT_QUESTION;
  const where = String(pageTitle ?? "").trim() || hostOf(pageUrl) || "a web page";
  const frame = `${head}\n\nThe text I selected on "${where}":\n"`;
  const room = MAX_QUESTION_LENGTH - frame.length - 1;
  if (room < 40) return head.slice(0, MAX_QUESTION_LENGTH);
  const quoted = selected.length > room ? `${selected.slice(0, room - 1).trimEnd()}…` : selected;
  return `${frame}${quoted}"`;
}

function hostOf(address) {
  try {
    return new URL(address).hostname;
  } catch {
    return "";
  }
}

/** True while a saved token can still be used. */
export function tokenIsFresh(session, now = Date.now()) {
  return Boolean(session?.accessToken) && typeof session.expiresAt === "number" && session.expiresAt - TOKEN_MARGIN_MS > now;
}

/** Trades the API key for an access token, as the server's key sign-in does. */
export async function exchangeApiKey(server, apiKey, fetchImpl = fetch, now = Date.now()) {
  let response;
  try {
    response = await fetchImpl(`${server}${KEY_TOKEN_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ apiKey })
    });
  } catch {
    throw new GroundlyError(`Couldn't reach ${new URL(server).host}. Check the address and your connection.`);
  }
  if (response.status === 401 || response.status === 400) {
    throw new GroundlyError("Groundly didn't accept that API key. It may have been revoked.", { signInAgain: true });
  }
  if (response.status === 403) {
    throw new GroundlyError(
      "The server turned the extension away. Ask whoever runs Groundly to allow this extension's origin.",
      { signInAgain: true }
    );
  }
  if (response.status === 429) throw new GroundlyError("Too many sign-ins just now. Try again in a minute.");
  if (!response.ok) throw new GroundlyError(`Groundly couldn't sign you in (status ${response.status}).`);
  const body = await response.json();
  if (!body?.accessToken) throw new GroundlyError("Groundly sent back an answer the extension doesn't understand.");
  return {
    accessToken: body.accessToken,
    expiresAt: now + Math.max(0, Number(body.expiresIn) || 0) * 1000,
    email: body.user?.email ?? ""
  };
}

/** The body of a question about everything the person has uploaded. */
export function queryBody(question) {
  return { question, mode: "ALL_DOCUMENTS", includeSources: true, topK: SOURCES_PER_ANSWER, documentIds: [] };
}

/**
 * Asks a question and passes each part of the answer on as it arrives: onToken with each piece of
 * text, onSources with the passages, and the grounding when the answer ends.
 */
export async function ask(server, accessToken, question, { onToken, onSources, signal, fetchImpl = fetch } = {}) {
  let response;
  try {
    response = await fetchImpl(`${server}${QUERY_PATH}`, {
      method: "POST",
      signal,
      headers: {
        Accept: "text/event-stream",
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify(queryBody(question))
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new GroundlyError(`Couldn't reach ${new URL(server).host}. Check your connection.`);
  }
  if (response.status === 401) throw new GroundlyError("Your sign-in ended.", { signInAgain: true });
  if (response.status === 429) throw new GroundlyError("You've reached today's question limit.");
  if (!response.ok || !response.body) throw new GroundlyError(await problemMessage(response));

  let grounding;
  await readEventStream(response.body, (frame) => {
    if (frame.data === "[DONE]") return;
    let event;
    try {
      event = JSON.parse(frame.data);
    } catch {
      return;
    }
    if (event.type === "token" && event.content) onToken?.(event.content);
    else if (event.type === "sources" && Array.isArray(event.sources)) onSources?.(event.sources);
    else if (event.type === "done" && event.grounding) grounding = event.grounding;
  });
  return { grounding };
}

async function problemMessage(response) {
  try {
    const problem = await response.json();
    if (typeof problem?.detail === "string" && problem.detail) return problem.detail;
  } catch {
    // Not a problem document; the status says enough.
  }
  return `Groundly couldn't answer (status ${response.status}).`;
}

/** Reads a server-sent event stream, passing on each message that carries data. */
export async function readEventStream(body, onFrame) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done }).replace(/\r\n/g, "\n");
    const frames = buffer.split("\n\n");
    buffer = done ? "" : frames.pop() ?? "";
    for (const frame of frames) {
      const parsed = parseFrame(frame);
      if (parsed) onFrame(parsed);
    }
    if (done) return;
  }
}

export function parseFrame(frame) {
  let event;
  const data = [];
  for (const line of frame.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  return data.length ? { event, data: data.join("\n") } : null;
}

/**
 * The answer's sources as numbered citations: one per page of a file, or per passage of a file
 * without pages, in the numbers the answer cites them by.
 */
export function citationsOf(sources) {
  const byPlace = new Map();
  const groups = new Map();
  for (const source of sources ?? []) {
    const page = typeof source.metadata?.pageNumber === "number" ? source.metadata.pageNumber : undefined;
    const place = page === undefined ? `${source.documentId}/part/${source.chunkId}` : `${source.documentId}/page/${page}`;
    let number = source.metadata?.citation;
    if (typeof number !== "number") {
      number = byPlace.get(place) ?? byPlace.size + 1;
      byPlace.set(place, number);
    }
    if (!groups.has(number)) {
      groups.set(number, { number, fileName: fileNameOf(source), page, passage: String(source.content ?? "") });
    }
  }
  return [...groups.values()].sort((left, right) => left.number - right.number);
}

function fileNameOf(source) {
  const path = source.metadata?.source;
  if (typeof path === "string" && path.trim()) return path.slice(path.lastIndexOf("/") + 1);
  return `Document ${String(source.documentId ?? "").slice(0, 8)}`;
}

/** A short line for how well the documents back the answer; null when it wasn't checked. */
export function groundingLine(grounding) {
  if (!grounding || !GROUNDING_LABELS[grounding.level]) return null;
  if (grounding.level === "NOT_FOUND") return { level: grounding.level, label: GROUNDING_LABELS.NOT_FOUND, detail: "Nothing was made up" };
  const checked = grounding.checkedSentences ?? 0;
  return {
    level: grounding.level,
    label: GROUNDING_LABELS[grounding.level],
    score: grounding.score,
    detail: `${grounding.supportedSentences ?? 0} of ${checked} ${checked === 1 ? "sentence" : "sentences"} found in the sources`
  };
}

/** The answer text in pieces: plain text and the citation numbers it marks, like "[2]" or "[1, 3]". */
export function splitCitations(text) {
  const parts = [];
  const pattern = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
  let last = 0;
  for (const match of String(text).matchAll(pattern)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ citations: match[1].split(",").map((number) => Number(number.trim())) });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
