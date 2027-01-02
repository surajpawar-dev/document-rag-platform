import { vi } from "vitest";

type Answer = { status?: number; body?: unknown };
type Route = { method: string; path: string; answers: Answer[] };

/**
 * A stand-in for fetch that answers by method and path, in order, and records every call.
 * The last answer for a route repeats once the others are used.
 */
export function mockFetch() {
  const routes: Route[] = [];
  const calls: Array<{ method: string; path: string; body?: unknown; auth?: string | null }> = [];

  const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();
    const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path, body, auth: new Headers(init?.headers).get("Authorization") });
    const route = routes.find((candidate) => candidate.method === method && candidate.path === path);
    if (!route) {
      return new Response(JSON.stringify({ detail: `No stub for ${method} ${path}` }), { status: 500 });
    }
    const answer = route.answers.length > 1 ? route.answers.shift()! : route.answers[0];
    const status = answer.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(answer.body ?? {}), {
      status,
      headers: { "Content-Type": "application/json" }
    });
  });

  vi.stubGlobal("fetch", fetchStub);
  return {
    calls,
    on(method: string, path: string, ...answers: Answer[]) {
      routes.push({ method, path, answers });
      return this;
    }
  };
}

export const tokens = (overrides: Record<string, unknown> = {}) => ({
  accessToken: "access",
  tokenType: "Bearer",
  expiresIn: 900,
  refreshToken: "refresh",
  user: { id: "u1", email: "asha@example.com", roles: ["USER"], emailVerified: true, twoStepEnabled: false, hasPassword: true },
  ...overrides
});
