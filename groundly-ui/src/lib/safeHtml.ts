/**
 * Turns an uploaded web page into a copy that is safe to show inside a sandboxed frame: no scripts,
 * no frames or plug-ins, no event handlers, no script links, and nothing fetched from elsewhere.
 */

const REMOVED = "script, noscript, iframe, frame, frameset, object, embed, applet, link, meta, base, portal";
const URL_ATTRIBUTES = ["href", "src", "xlink:href", "action", "formaction", "poster", "background", "srcset"];

/** Nothing outside the page loads, so opening it can't tell anyone it was read. */
const POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";

function safeUrl(value: string) {
  const url = value.trim().toLowerCase();
  return url.startsWith("#") || url.startsWith("data:image/");
}

/** The page as a full document string for a frame's srcdoc, with the given extra styles added. */
export function safeHtmlDocument(html: string, extraStyles = "") {
  const page = new DOMParser().parseFromString(html, "text/html");
  page.querySelectorAll(REMOVED).forEach((element) => element.remove());
  page.querySelectorAll("*").forEach((element) => {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      if (name.startsWith("on")) {
        element.removeAttribute(attribute.name);
      } else if (URL_ATTRIBUTES.includes(name) && !safeUrl(attribute.value)) {
        element.removeAttribute(attribute.name);
      } else if (name === "style" && /url\s*\(|expression\s*\(/i.test(attribute.value)) {
        element.removeAttribute(attribute.name);
      }
    }
  });
  page.querySelectorAll("style").forEach((style) => {
    if (/@import|url\s*\(/i.test(style.textContent ?? "")) style.remove();
  });
  const policy = page.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = POLICY;
  page.head.prepend(policy);
  if (extraStyles) {
    const style = page.createElement("style");
    style.textContent = extraStyles;
    page.head.appendChild(style);
  }
  return `<!DOCTYPE html>${page.documentElement.outerHTML}`;
}
