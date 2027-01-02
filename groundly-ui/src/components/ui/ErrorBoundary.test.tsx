import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

function Broken(): never {
  throw new Error("drawing failed");
}

describe("ErrorBoundary", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the page when nothing fails", () => {
    render(
      <ErrorBoundary>
        <p>Chats</p>
      </ErrorBoundary>
    );
    expect(screen.getByText("Chats")).toBeTruthy();
  });

  it("shows a way back instead of a blank screen", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>
    );
    expect(screen.getByRole("alert").textContent).toContain("Something went wrong on this page");
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
  });
});
