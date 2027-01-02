import { describe, expect, it } from "vitest";
import { safeHtmlDocument } from "./safeHtml";

function parse(html: string) {
  return new DOMParser().parseFromString(safeHtmlDocument(html), "text/html");
}

describe("safeHtmlDocument", () => {
  it("removes scripts, frames and event handlers", () => {
    const page = parse('<p onclick="steal()">Hi</p><script>steal()</script><iframe src="https://x.test"></iframe>');
    expect(page.querySelector("script")).toBeNull();
    expect(page.querySelector("iframe")).toBeNull();
    expect(page.querySelector("p")?.getAttribute("onclick")).toBeNull();
    expect(page.querySelector("p")?.textContent).toBe("Hi");
  });

  it("keeps in-page links and embedded pictures but drops outside ones", () => {
    const page = parse(
      '<a href="#part-2">jump</a><a href="javascript:alert(1)">bad</a><img src="data:image/png;base64,AAAA"><img src="https://tracker.test/p.gif">'
    );
    const links = page.querySelectorAll("a");
    expect(links[0].getAttribute("href")).toBe("#part-2");
    expect(links[1].getAttribute("href")).toBeNull();
    const images = page.querySelectorAll("img");
    expect(images[0].getAttribute("src")).toMatch(/^data:image\/png/);
    expect(images[1].getAttribute("src")).toBeNull();
  });

  it("drops styles that load from elsewhere", () => {
    const page = parse('<style>@import "https://x.test/a.css";</style><div style="background: url(https://x.test/b.png)">x</div>');
    expect(page.querySelector("style:not(:empty)")?.textContent ?? "").not.toContain("@import");
    expect(page.querySelector("div")?.getAttribute("style")).toBeNull();
  });

  it("adds a policy that blocks every outside request", () => {
    const policy = parse("<p>x</p>").querySelector('meta[http-equiv="Content-Security-Policy"]');
    expect(policy?.getAttribute("content")).toContain("default-src 'none'");
  });
});
