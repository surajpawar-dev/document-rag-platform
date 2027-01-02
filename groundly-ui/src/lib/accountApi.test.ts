import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockFetch, tokens } from "../test/fetchMock";
import { deleteAccount } from "./accountApi";
import { clearSession, login } from "./auth";

const AUTH = "/auth-api/api/v1/auth";

describe("deleting an account", () => {
  beforeEach(() => {
    localStorage.clear();
    clearSession();
  });
  afterEach(() => vi.unstubAllGlobals());

  async function signIn() {
    mockFetch().on("POST", `${AUTH}/login`, { body: tokens() });
    await login("asha@example.com", "secret-pass");
  }

  it("deletes the account first, then waits for busy documents, then deletes the chats", async () => {
    await signIn();
    const api = mockFetch()
      .on("POST", `${AUTH}/refresh`, { body: tokens({ accessToken: "fresh" }) })
      .on("POST", `${AUTH}/me/delete`, { status: 204 })
      .on("DELETE", "/documents-api/me/data", { body: { stillProcessing: 1, done: false } }, { body: { stillProcessing: 0, done: true } })
      .on("DELETE", "/query-api/api/v1/me/data", { body: { chats: 3, feedback: 0, watchedQuestions: 0 } });

    const result = await deleteAccount({ password: "secret-pass", code: " 123456 " }, { pause: 0 });

    expect(result).toEqual({ everythingDeleted: true });
    expect(api.calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      `POST ${AUTH}/refresh`,
      `POST ${AUTH}/me/delete`,
      "DELETE /documents-api/me/data",
      "DELETE /documents-api/me/data",
      "DELETE /query-api/api/v1/me/data"
    ]);
    expect(api.calls[1].body).toEqual({ password: "secret-pass", code: "123456" });
    expect(api.calls.slice(1).every((call) => call.auth === "Bearer fresh")).toBe(true);
  });

  it("deletes nothing else when the password is wrong", async () => {
    await signIn();
    const api = mockFetch()
      .on("POST", `${AUTH}/refresh`, { body: tokens() })
      .on("POST", `${AUTH}/me/delete`, { status: 400, body: { code: "WRONG_PASSWORD", detail: "Your current password is wrong" } });

    await expect(deleteAccount({ password: "nope" }, { pause: 0 })).rejects.toThrow("Your current password is wrong");
    expect(api.calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("says so when documents are still being read after the last try", async () => {
    await signIn();
    mockFetch()
      .on("POST", `${AUTH}/refresh`, { body: tokens() })
      .on("POST", `${AUTH}/me/delete`, { status: 204 })
      .on("DELETE", "/documents-api/me/data", { body: { stillProcessing: 2, done: false } })
      .on("DELETE", "/query-api/api/v1/me/data", { body: {} });

    await expect(deleteAccount({ password: "secret-pass" }, { attempts: 2, pause: 0 })).resolves.toEqual({ everythingDeleted: false });
  });
});
