import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockFetch, tokens } from "../test/fetchMock";
import { clearSession, completeTwoStep, currentUser, login, register } from "./auth";

const AUTH = "/auth-api/api/v1/auth";

describe("signing in", () => {
  beforeEach(() => {
    localStorage.clear();
    clearSession();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("finishes at once when no code is needed", async () => {
    mockFetch().on("POST", `${AUTH}/login`, { body: tokens() });

    const result = await login("asha@example.com", "secret-pass");

    expect(result).toEqual({ user: expect.objectContaining({ email: "asha@example.com" }) });
    expect(currentUser()?.email).toBe("asha@example.com");
  });

  it("waits for a code, and keeps no session until the code is right", async () => {
    const api = mockFetch()
      .on("POST", `${AUTH}/login`, { body: { twoStep: { challenge: "ch-1", expiresIn: 300 } } })
      .on("POST", `${AUTH}/login/two-step`, { status: 400, body: { code: "TWO_STEP_CODE_WRONG", detail: "That code is wrong" } }, { body: tokens() });

    const result = await login("asha@example.com", "secret-pass");
    expect(result).toEqual({ twoStep: { challenge: "ch-1", expiresIn: 300 } });
    expect(currentUser()).toBeNull();

    await expect(completeTwoStep("ch-1", "111111")).rejects.toThrow("That code is wrong");
    expect(currentUser()).toBeNull();

    await completeTwoStep("ch-1", " 123 456 ");
    expect(currentUser()?.email).toBe("asha@example.com");
    expect(api.calls[api.calls.length - 1]?.body).toEqual({ challenge: "ch-1", code: "123 456" });
  });

  it("asks a new person to confirm their email when the server requires it", async () => {
    mockFetch()
      .on("POST", `${AUTH}/register`, { body: { id: "u1", email: "asha@example.com", roles: ["USER"] } })
      .on("POST", `${AUTH}/login`, { status: 403, body: { code: "EMAIL_NOT_VERIFIED", detail: "Confirm your email first" } });

    await expect(register("asha@example.com", "secret-pass")).resolves.toEqual({ checkEmail: true });
    expect(currentUser()).toBeNull();
  });
});
