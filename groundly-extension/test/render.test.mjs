import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderAnswer } from "../lib/render.js";

// A small stand-in for the page, enough to see what the renderer builds.
class Node {
  constructor(document, tag, text) {
    this.ownerDocument = document;
    this.tagName = tag;
    this.text = text;
    this.children = [];
    this.className = "";
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  replaceChildren() {
    this.children = [];
  }
  set textContent(value) {
    this.children = [new Node(this.ownerDocument, "#text", String(value))];
  }
  get textContent() {
    return this.tagName === "#text" ? this.text : this.children.map((child) => child.textContent).join("");
  }
}
class Document {
  createElement(tag) {
    return new Node(this, tag);
  }
  createTextNode(text) {
    return new Node(this, "#text", text);
  }
}

function render(text) {
  const target = new Document().createElement("div");
  const cited = [];
  renderAnswer(target, text, (number) => cited.push(number));
  return { target, cited };
}

function shape(node) {
  if (node.tagName === "#text") return node.text;
  const inner = node.children.map(shape);
  return { [node.className ? `${node.tagName}.${node.className}` : node.tagName]: inner.length === 1 ? inner[0] : inner };
}

describe("answer rendering", () => {
  it("draws paragraphs, lists, bold and code", () => {
    const { target } = render("Intro with **bold** and `code`.\n\n- one\n- two\n\n1. first\n2. second");
    assert.deepEqual(target.children.map(shape), [
      { p: ["Intro with ", { strong: "bold" }, " and ", { code: "code" }, "."] },
      { ul: [{ li: "one" }, { li: "two" }] },
      { ol: [{ li: "first" }, { li: "second" }] }
    ]);
  });

  it("keeps the word before a mark and the full stop after it with the mark", () => {
    const { target, cited } = render("Paid with your salary [1]. Limits differ [2, 3], so ask.");
    assert.deepEqual(shape(target.children[0]), {
      p: [
        "Paid with your ",
        { "span.cite-group": ["salary ", { "sup.cite": "1" }, "."] },
        " Limits ",
        { "span.cite-group": ["differ ", { "sup.cite": "2" }, { "sup.cite": "3" }, ","] },
        " so ask."
      ]
    });
    assert.deepEqual(cited, [1, 2, 3]);
  });

  it("leaves bold text whole when a mark follows it", () => {
    const { target } = render("It is **30 days** [2].");
    assert.deepEqual(shape(target.children[0]), {
      p: ["It is ", { strong: "30 days" }, " ", { "span.cite-group": [{ "sup.cite": "2" }, "."] }]
    });
  });

  it("shows markup in an answer as text, never as page elements", () => {
    const { target } = render('<img src=x onerror="alert(1)"> [1]');
    assert.equal(target.textContent, '<img src=x onerror="alert(1)"> 1');
    assert.equal(JSON.stringify(shape(target)).includes('"img'), false);
  });
});
