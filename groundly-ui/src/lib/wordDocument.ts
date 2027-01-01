/**
 * Draws a Word (.docx) file as plain page elements, so a cited passage can be marked in it.
 * Only the text and its simple shape come across: headings, paragraphs, bold, italic, underline,
 * lists and tables. Pictures, colours and page layout are left out.
 */

const WORD_NAMESPACE = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const DOCUMENT_PART = "word/document.xml";
const MAX_ENTRIES = 1_000;
const MAX_PART_BYTES = 64 * 1024 * 1024;

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
const STORED = 0;
const DEFLATED = 8;

export class WordDocumentError extends Error {}

async function inflate(bytes: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads one named part out of a zip file, using its central directory. */
async function zipPart(buffer: ArrayBuffer, name: string) {
  const view = new DataView(buffer);
  let end = -1;
  for (let at = buffer.byteLength - 22; at >= Math.max(0, buffer.byteLength - 22 - 0xffff); at -= 1) {
    if (view.getUint32(at, true) === END_OF_DIRECTORY) {
      end = at;
      break;
    }
  }
  if (end < 0) throw new WordDocumentError("This isn't a Word file.");
  const entries = view.getUint16(end + 10, true);
  if (entries > MAX_ENTRIES) throw new WordDocumentError("This Word file has too many parts.");
  let at = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  for (let entry = 0; entry < entries; entry += 1) {
    if (at + 46 > buffer.byteLength || view.getUint32(at, true) !== DIRECTORY_ENTRY) break;
    const method = view.getUint16(at + 10, true);
    const compressedSize = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    const localOffset = view.getUint32(at + 42, true);
    const entryName = decoder.decode(new Uint8Array(buffer, at + 46, nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    if (entryName !== name) continue;
    if (size > MAX_PART_BYTES || compressedSize > MAX_PART_BYTES) throw new WordDocumentError("This Word file is too large to show.");
    if (view.getUint32(localOffset, true) !== LOCAL_HEADER) break;
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    const data = new Uint8Array(buffer, dataStart, compressedSize);
    if (method === STORED) return data;
    if (method === DEFLATED) return inflate(data);
    throw new WordDocumentError("This Word file is packed in a way the page can't open.");
  }
  throw new WordDocumentError("This isn't a Word file.");
}

function wordChildren(element: Element) {
  return Array.from(element.children).filter((child) => child.namespaceURI === WORD_NAMESPACE);
}

function wordChild(element: Element, name: string) {
  return wordChildren(element).find((child) => child.localName === name);
}

function isOn(properties: Element | undefined, name: string) {
  const flag = properties ? wordChild(properties, name) : undefined;
  if (!flag) return false;
  const value = flag.getAttributeNS(WORD_NAMESPACE, "val");
  return value === null || !["0", "false", "none", "off"].includes(value);
}

/** The heading level of a paragraph style such as "Heading2" or "Title", or 0 for body text. */
function headingLevel(paragraph: Element) {
  const properties = wordChild(paragraph, "pPr");
  const style = properties ? wordChild(properties, "pStyle")?.getAttributeNS(WORD_NAMESPACE, "val") ?? "" : "";
  if (/^title$/i.test(style)) return 1;
  const match = /^heading\s*([1-6])$/i.exec(style);
  return match ? Number(match[1]) : 0;
}

function isListItem(paragraph: Element) {
  const properties = wordChild(paragraph, "pPr");
  return Boolean(properties && wordChild(properties, "numPr"));
}

class WordRenderer {
  constructor(private readonly page: Document) {}

  private run(run: Element, into: Node) {
    const properties = wordChild(run, "rPr");
    let target: Node = into;
    for (const [flag, tag] of [["b", "strong"], ["i", "em"], ["u", "u"]] as const) {
      if (isOn(properties, flag)) {
        const wrapper = this.page.createElement(tag);
        target.appendChild(wrapper);
        target = wrapper;
      }
    }
    for (const part of wordChildren(run)) {
      if (part.localName === "t") {
        target.appendChild(this.page.createTextNode(part.textContent ?? ""));
      } else if (part.localName === "tab") {
        target.appendChild(this.page.createTextNode("\t"));
      } else if (part.localName === "br" || part.localName === "cr") {
        target.appendChild(this.page.createElement("br"));
      }
    }
  }

  /** The runs of a paragraph, also inside links, tracked insertions and content controls. */
  private inline(element: Element, into: Node) {
    for (const child of wordChildren(element)) {
      if (child.localName === "r") this.run(child, into);
      else if (child.localName === "del" || child.localName === "pPr") continue;
      else this.inline(child, into);
    }
  }

  private paragraph(paragraph: Element) {
    const level = headingLevel(paragraph);
    const element = this.page.createElement(level ? `h${Math.min(level + 1, 6)}` : isListItem(paragraph) ? "li" : "p");
    this.inline(paragraph, element);
    return element;
  }

  private table(table: Element) {
    const element = this.page.createElement("table");
    const body = this.page.createElement("tbody");
    element.appendChild(body);
    for (const row of wordChildren(table).filter((child) => child.localName === "tr")) {
      const rowElement = this.page.createElement("tr");
      for (const cell of wordChildren(row).filter((child) => child.localName === "tc")) {
        const cellElement = this.page.createElement("td");
        this.blocks(cell, cellElement);
        rowElement.appendChild(cellElement);
      }
      body.appendChild(rowElement);
    }
    return element;
  }

  /** Paragraphs and tables in order, with neighbouring list items gathered into one list. */
  blocks(container: Element, into: Node) {
    let list: HTMLElement | null = null;
    for (const child of wordChildren(container)) {
      let block: HTMLElement | null = null;
      if (child.localName === "p") block = this.paragraph(child);
      else if (child.localName === "tbl") block = this.table(child);
      else if (child.localName === "sdt") {
        const content = wordChild(child, "sdtContent");
        if (content) this.blocks(content, into);
        continue;
      }
      if (!block) continue;
      if (block.tagName === "LI") {
        if (!list) {
          list = this.page.createElement("ul");
          into.appendChild(list);
        }
        list.appendChild(block);
      } else {
        list = null;
        into.appendChild(block);
      }
    }
  }
}

/** The body of a Word file as elements of the given page, ready to be added to it. */
export async function renderWordDocument(file: Blob, page: Document = document) {
  const part = await zipPart(await file.arrayBuffer(), DOCUMENT_PART);
  const xml = new DOMParser().parseFromString(new TextDecoder().decode(part), "application/xml");
  if (xml.getElementsByTagName("parsererror").length > 0) throw new WordDocumentError("This Word file couldn't be read.");
  const body = xml.getElementsByTagNameNS(WORD_NAMESPACE, "body")[0];
  if (!body) throw new WordDocumentError("This Word file has no text to show.");
  const fragment = page.createDocumentFragment();
  new WordRenderer(page).blocks(body, fragment);
  return fragment;
}
