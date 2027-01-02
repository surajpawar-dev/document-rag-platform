import { describe, expect, it } from "vitest";
import { readProblem } from "./problem";

function response(status: number, body: string, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers });
}

describe("readProblem", () => {
  it("reads a problem body", async () => {
    const problem = await readProblem(
      response(400, JSON.stringify({ title: "Bad Request", detail: "Pick a file first.", code: "NO_FILE", correlationId: "abc" })),
      "fallback"
    );
    expect(problem).toEqual({ status: 400, code: "NO_FILE", message: "Pick a file first.", correlationId: "abc" });
  });

  it("reads the older error shape", async () => {
    const problem = await readProblem(response(409, JSON.stringify({ error: "DUPLICATE", message: "Already uploaded." })), "fallback");
    expect(problem.code).toBe("DUPLICATE");
    expect(problem.message).toBe("Already uploaded.");
  });

  it("uses a plain message for a known status without a body", async () => {
    const problem = await readProblem(response(429, "busy", { "X-Correlation-Id": "xyz" }), "fallback");
    expect(problem.message).toBe("Too many attempts. Please wait a moment and try again.");
    expect(problem.correlationId).toBe("xyz");
  });

  it("falls back to the caller's message", async () => {
    expect((await readProblem(response(500, ""), "Could not save.")).message).toBe("Could not save.");
  });
});
