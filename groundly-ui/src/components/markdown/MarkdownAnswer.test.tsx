import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownAnswer } from "./MarkdownAnswer";

describe("MarkdownAnswer", () => {
  it("draws headings, lists and tables", () => {
    const { container } = render(<MarkdownAnswer content={"## Plan\n\n- one\n- two\n\n| a | b |\n| - | - |\n| 1 | 2 |"} />);
    expect(screen.getByRole("heading", { level: 2, name: "Plan" })).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container.querySelector(".table-scroll table")).not.toBeNull();
  });

  it("opens links in a new tab without passing the page on", () => {
    render(<MarkdownAnswer content="See [the guide](https://example.com/guide)." />);
    const link = screen.getByRole("link", { name: "the guide" });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("draws inline code and code blocks differently", () => {
    const { container } = render(<MarkdownAnswer content={"Run `npm test`.\n\n```bash\nnpm ci\n```"} />);
    expect(container.querySelector("code.inline-code")?.textContent).toBe("npm test");
    expect(container.textContent).toContain("npm ci");
  });

  it("marks an answer still arriving", () => {
    const { container } = render(<MarkdownAnswer content="Partial" streaming />);
    expect(container.querySelector(".prose.is-streaming")).not.toBeNull();
  });
});
