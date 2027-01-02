import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkedText } from "./MarkedText";

describe("MarkedText", () => {
  it("marks whole words only, in any case", () => {
    const { container } = render(<MarkedText text="Rate and rates; RATE." marks={["rate"]} />);
    expect([...container.querySelectorAll("mark")].map((mark) => mark.textContent)).toEqual(["Rate", "RATE"]);
    expect(container.textContent).toBe("Rate and rates; RATE.");
  });

  it("treats marks as plain text, not patterns", () => {
    const { container } = render(<MarkedText text="costs (USD) rose" marks={["(USD)"]} />);
    expect(container.querySelector("mark")?.textContent).toBe("(USD)");
  });

  it("shows the text as it is with no marks", () => {
    const { container } = render(<MarkedText text="plain" marks={[]} />);
    expect(container.querySelector("mark")).toBeNull();
    expect(container.textContent).toBe("plain");
  });
});
