import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_QUESTION,
  GroundlyError,
  MAX_QUESTION_LENGTH,
  ask,
  buildQuestion,
  citationsOf,
  exchangeApiKey,
  groundingLine,
  normaliseApiKey,
  normaliseServer,
  parseFrame,
  queryBody,
  readEventStream,
  splitCitations,
  tokenIsFresh
} from "../lib/groundly.js";

const KEY = "gly_abcdefghijklmnopqrstuvwxyz012345";
const SERVER = "https://groundly.example.com";

function streamOf(...chunks) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    }
  });
}

function reply(status, body, headers = {}) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
}

describe("server address", () => {
  it("keeps only the origin and adds https when it is left out", () => {
    assert.equal(normaliseServer(" groundly.example.com/chat?x=1 "), SERVER);
    assert.equal(normaliseServer("https://groundly.example.com:8443/"), "https://groundly.example.com:8443");
  });

  it("allows plain http only on this computer", () => {
    assert.equal(normaliseServer("http://localhost:3000"), "http://localhost:3000");
    assert.equal(normaliseServer("localhost:3000"), "http://localhost:3000");
    assert.equal(normaliseServer("127.0.0.1:8080/chat"), "http://127.0.0.1:8080");
    assert.equal(normaliseServer("localhost.example.com"), "https://localhost.example.com");
    assert.throws(() => normaliseServer("http://groundly.example.com"), GroundlyError);
    assert.throws(() => normaliseServer("ftp://groundly.example.com"), GroundlyError);
    assert.throws(() => normaliseServer(""), /Enter the address/);
  });

});

describe("API key", () => {
  it("accepts a whole key and trims it", () => {
    assert.equal(normaliseApiKey(`  ${KEY}\n`), KEY);
  });

  it("turns away a part of a key or something else", () => {
    assert.throws(() => normaliseApiKey("gly_short"), GroundlyError);
    assert.throws(() => normaliseApiKey("sk-abcdefghijklmnopqrstuvwxyz"), GroundlyError);
    assert.throws(() => normaliseApiKey(`${KEY} extra`), GroundlyError);
  });
});

describe("question", () => {
  it("sends a typed question as it is", () => {
    assert.equal(buildQuestion({ question: "  How many leave days?  " }), "How many leave days?");
  });

  it("asks about the selection with the default question", () => {
    const text = buildQuestion({ selection: "Refunds  within\n30 days.", pageTitle: "Pricing", pageUrl: "https://shop.example/p" });
    assert.equal(text, `${DEFAULT_QUESTION}\n\nThe text I selected on "Pricing":\n"Refunds within 30 days."`);
  });

  it("names the site when the page has no title", () => {
    assert.match(buildQuestion({ question: "Is this right?", selection: "x", pageUrl: "https://news.example.org/a" }), /on "news\.example\.org"/);
  });

  it("shortens a long selection, never the typed words, to fit the server's limit", () => {
    const text = buildQuestion({ question: "Does our policy agree?", selection: "word ".repeat(1000), pageTitle: "Blog" });
    assert.ok(text.length <= MAX_QUESTION_LENGTH, `length ${text.length}`);
    assert.ok(text.startsWith("Does our policy agree?\n\n"));
    assert.ok(text.endsWith('…"'));
  });

  it("needs a question or a selection", () => {
    assert.throws(() => buildQuestion({ question: " ", selection: "" }), /Type a question/);
  });

  it("asks about all documents with sources", () => {
    assert.deepEqual(queryBody("Q"), { question: "Q", mode: "ALL_DOCUMENTS", includeSources: true, topK: 8, documentIds: [] });
  });
});

describe("sign-in with the key", () => {
  it("trades the key for a token and notes when it ends", async () => {
    let seen;
    const fetchImpl = async (url, init) => {
      seen = { url, init };
      return reply(200, { accessToken: "t1", tokenType: "Bearer", expiresIn: 900, user: { email: "suraj@example.com" } });
    };
    const session = await exchangeApiKey(SERVER, KEY, fetchImpl, 1_000);
    assert.equal(seen.url, `${SERVER}/auth-api/api/v1/auth/api-keys/token`);
    assert.deepEqual(JSON.parse(seen.init.body), { apiKey: KEY });
    assert.deepEqual(session, { accessToken: "t1", expiresAt: 901_000, email: "suraj@example.com" });
  });

  it("explains a revoked key, a blocked origin and a server it can't reach", async () => {
    await assert.rejects(exchangeApiKey(SERVER, KEY, async () => reply(401, "")), (error) => error.signInAgain && /didn't accept/.test(error.message));
    await assert.rejects(exchangeApiKey(SERVER, KEY, async () => reply(403, "Invalid CORS request")), /allow this extension/);
    await assert.rejects(exchangeApiKey(SERVER, KEY, async () => { throw new TypeError("Failed to fetch"); }), /Couldn't reach groundly\.example\.com/);
  });

  it("treats a token as stale a minute before it ends", () => {
    assert.equal(tokenIsFresh({ accessToken: "t", expiresAt: 200_000 }, 100_000), true);
    assert.equal(tokenIsFresh({ accessToken: "t", expiresAt: 150_000 }, 100_000), false);
    assert.equal(tokenIsFresh(null), false);
  });
});

describe("streamed answer", () => {
  it("reads messages split across chunks and Windows line ends", async () => {
    const frames = [];
    await readEventStream(streamOf("event: token\r\ndata: {\"a\":", "1}\r\n\r\n: keep-alive\n\nevent: done\ndata: x\n\n"), (frame) => frames.push(frame));
    assert.deepEqual(frames, [{ event: "token", data: '{"a":1}' }, { event: "done", data: "x" }]);
  });

  it("reads a last message that has no blank line after it", async () => {
    const frames = [];
    await readEventStream(streamOf("data: end"), (frame) => frames.push(frame));
    assert.deepEqual(frames, [{ event: undefined, data: "end" }]);
  });

  it("keeps spaces inside the data", () => {
    assert.deepEqual(parseFrame("data:  two spaces"), { event: undefined, data: " two spaces" });
  });

  it("passes on words and sources, and returns the grounding", async () => {
    const body = [
      'event:token\ndata:{"type":"token","content":"Twenty-four "}\n\n',
      'event:sources\ndata:{"type":"sources","sources":[{"documentId":"d1","chunkId":"c1","content":"24 days","score":0.9,"metadata":{"source":"u/handbook.pdf","pageNumber":9,"citation":1}}]}\n\n',
      'event:token\ndata:{"type":"token","content":"days [1]."}\n\n',
      'event:done\ndata:{"type":"done","grounding":{"score":92,"level":"STRONG","supportedSentences":1,"checkedSentences":1,"unsupported":[]}}\n\n'
    ];
    let request;
    const fetchImpl = async (url, init) => {
      request = { url, init };
      return new Response(streamOf(...body), { status: 200, headers: { "Content-Type": "text/event-stream" } });
    };
    let text = "";
    let sources = [];
    const { grounding } = await ask(SERVER, "tok", "How many days?", {
      fetchImpl,
      onToken: (piece) => (text += piece),
      onSources: (list) => (sources = list)
    });
    assert.equal(request.url, `${SERVER}/query-api/api/v1/query/stream`);
    assert.equal(request.init.headers.Authorization, "Bearer tok");
    assert.equal(text, "Twenty-four days [1].");
    assert.equal(sources.length, 1);
    assert.equal(grounding.score, 92);
  });

  it("asks to sign in again when the token has ended, and shows the server's own problem", async () => {
    await assert.rejects(ask(SERVER, "old", "Q", { fetchImpl: async () => reply(401, "") }), (error) => error.signInAgain === true);
    await assert.rejects(ask(SERVER, "t", "Q", { fetchImpl: async () => reply(400, { detail: "Question is too long." }) }), /Question is too long\./);
    await assert.rejects(ask(SERVER, "t", "Q", { fetchImpl: async () => reply(500, "oops") }), /status 500/);
  });
});

describe("citations", () => {
  it("groups passages by the number the answer cites them by", () => {
    const sources = [
      { documentId: "d1", chunkId: "a", content: "first", metadata: { source: "id/handbook.pdf", pageNumber: 4, citation: 2 } },
      { documentId: "d2", chunkId: "b", content: "second", metadata: { source: "id/policy.docx", citation: 1 } },
      { documentId: "d1", chunkId: "c", content: "third", metadata: { source: "id/handbook.pdf", pageNumber: 4, citation: 2 } }
    ];
    assert.deepEqual(citationsOf(sources), [
      { number: 1, fileName: "policy.docx", page: undefined, passage: "second" },
      { number: 2, fileName: "handbook.pdf", page: 4, passage: "first" }
    ]);
  });

  it("numbers older sources by page when they carry no number", () => {
    const sources = [
      { documentId: "d1", chunkId: "a", content: "x", metadata: { pageNumber: 1 } },
      { documentId: "d1", chunkId: "b", content: "y", metadata: { pageNumber: 1 } },
      { documentId: "d1", chunkId: "c", content: "z", metadata: { pageNumber: 2 } }
    ];
    assert.deepEqual(citationsOf(sources).map((c) => [c.number, c.page, c.fileName]), [
      [1, 1, "Document d1"],
      [2, 2, "Document d1"]
    ]);
  });

  it("finds single and grouped citation marks", () => {
    assert.deepEqual(splitCitations("A [1] and B [2, 3]."), [
      { text: "A " },
      { citations: [1] },
      { text: " and B " },
      { citations: [2, 3] },
      { text: "." }
    ]);
    assert.deepEqual(splitCitations("No marks [here]."), [{ text: "No marks [here]." }]);
  });
});

describe("grounding line", () => {
  it("describes each level", () => {
    assert.deepEqual(groundingLine({ score: 86, level: "STRONG", supportedSentences: 6, checkedSentences: 7 }), {
      level: "STRONG",
      label: "Backed by your documents",
      score: 86,
      detail: "6 of 7 sentences found in the sources"
    });
    assert.equal(groundingLine({ level: "NOT_FOUND" }).detail, "Nothing was made up");
    assert.equal(groundingLine({ level: "NOT_CHECKED" }), null);
    assert.equal(groundingLine(undefined), null);
  });
});
