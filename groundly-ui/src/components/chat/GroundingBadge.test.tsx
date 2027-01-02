import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GroundingBadge } from "./GroundingBadge";

describe("GroundingBadge", () => {
  it("shows the score on a meter", () => {
    render(<GroundingBadge grounding={{ level: "STRONG", score: 92, supportedSentences: 5, checkedSentences: 5 }} />);
    expect(screen.getByText("Backed by your documents")).toBeTruthy();
    expect(screen.getByRole("meter", { name: "Grounding score" }).getAttribute("aria-valuenow")).toBe("92");
  });

  it("opens and closes the sentences the documents don't back", () => {
    render(
      <GroundingBadge
        grounding={{ level: "PARTIAL", score: 60, supportedSentences: 2, checkedSentences: 3, unsupported: ["The moon is cheese."] }}
      />
    );
    expect(screen.queryByText("The moon is cheese.")).toBeNull();
    const toggle = screen.getByRole("button", { name: /What isn't backed/ });
    fireEvent.click(toggle);
    expect(screen.getByText("The moon is cheese.")).toBeTruthy();
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(toggle);
    expect(screen.queryByText("The moon is cheese.")).toBeNull();
  });

  it("warns on a weak answer and starts with the list open", () => {
    render(<GroundingBadge grounding={{ level: "WEAK", score: 20, supportedSentences: 1, checkedSentences: 5, unsupported: ["Guess."] }} />);
    expect(screen.getByText(/treat it as a guess/)).toBeTruthy();
    expect(screen.getByText("Guess.")).toBeTruthy();
  });

  it("shows no meter when the documents have no answer", () => {
    render(<GroundingBadge grounding={{ level: "NOT_FOUND", supportedSentences: 0, checkedSentences: 0 }} />);
    expect(screen.getByText("Not in your documents")).toBeTruthy();
    expect(screen.queryByRole("meter")).toBeNull();
  });
});
