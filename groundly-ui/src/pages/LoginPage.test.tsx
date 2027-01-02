import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/AuthContext";
import { clearSession } from "../lib/auth";
import { mockFetch, tokens } from "../test/fetchMock";
import { LoginPage } from "./LoginPage";

const AUTH = "/auth-api/api/v1/auth";
const settings = { loginRequired: true, registrationEnabled: true, googleEnabled: false, twoStepAvailable: true, emailCheckRequired: false };

function renderLogin() {
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/chat" element={<p>Chats</p>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

const field = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement;

describe("LoginPage", () => {
  beforeEach(() => {
    localStorage.clear();
    clearSession();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks for the authenticator code after a correct password", async () => {
    mockFetch()
      .on("GET", `${AUTH}/settings`, { body: settings })
      .on("POST", `${AUTH}/login`, { body: { twoStep: { challenge: "ch-1", expiresIn: 300 } } })
      .on("POST", `${AUTH}/login/two-step`, { body: tokens() });
    renderLogin();

    await waitFor(() => expect((screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(field(/^Email/), { target: { value: "asha@example.com" } });
    fireEvent.change(field(/^Password/), { target: { value: "secret-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Two-step sign-in" })).toBeTruthy();
    fireEvent.change(field(/^Code/), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByText("Chats")).toBeTruthy();
  });

  it("sends a reset link from the forgot-password step", async () => {
    const api = mockFetch()
      .on("GET", `${AUTH}/settings`, { body: settings })
      .on("POST", `${AUTH}/password/forgot`, { status: 204 });
    renderLogin();

    fireEvent.click(await screen.findByRole("button", { name: "Forgot password?" }));
    fireEvent.change(field(/^Email/), { target: { value: " asha@example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(api.calls[api.calls.length - 1]?.body).toEqual({ email: "asha@example.com" });
  });
});
