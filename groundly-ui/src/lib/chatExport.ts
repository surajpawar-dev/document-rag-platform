import { groupCitations, type Citation } from "./citations";
import type { ChatMessage } from "./types";
import { groundingLine } from "./grounding";

/** The longest passage excerpt kept with each source in an export. */
const EXCERPT_LENGTH = 280;

export interface ExportedChat {
  title: string;
  messages: ChatMessage[];
  exportedAt: Date;
}

/** Messages worth keeping: finished questions and answers, not answers still streaming. */
export function exportableMessages(messages: ChatMessage[]) {
  return messages.filter((message) => !message.isStreaming && (message.content.trim() || message.error));
}

export function formatWhen(value: string | Date) {
  const when = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(when.getTime()) ? "" : when.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

/** A passage shortened to one line, for showing under a source. */
export function excerpt(text: string, length = EXCERPT_LENGTH) {
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (oneLine.length <= length) return oneLine;
  const cut = oneLine.slice(0, length);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > length * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Where a source was found, such as "report.pdf, page 3". */
export function citationPlace(citation: Citation) {
  const where = citation.page === undefined ? `part ${citation.passages[0].chunkOrder + 1}` : `page ${citation.page}`;
  return `${citation.fileName}, ${where}`;
}

export function citationsOf(message: ChatMessage) {
  return message.role === "assistant" ? groupCitations(message.sources ?? []) : [];
}

/** A file name made from the chat's title and the day, such as "leave-policy-2027-01-01". */
export function exportFileName(title: string, exportedAt: Date, extension: string) {
  const slug =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "chat";
  const day = [exportedAt.getFullYear(), exportedAt.getMonth() + 1, exportedAt.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  return `${slug}-${day}.${extension}`;
}

/** The chat as Markdown: every question and answer, and each answer's numbered sources. */
export function chatToMarkdown({ title, messages, exportedAt }: ExportedChat) {
  const kept = exportableMessages(messages);
  const lines = [`# ${title}`, "", `Exported ${formatWhen(exportedAt)} · ${kept.length} messages`, ""];
  for (const message of kept) {
    const who = message.role === "user" ? "You" : "Assistant";
    const when = formatWhen(message.createdAt);
    lines.push("---", "", `**${who}**${when ? ` · ${when}` : ""}`, "");
    if (message.error && !message.content.trim()) {
      lines.push(`_${message.error}_`, "");
      continue;
    }
    lines.push(message.content.trim(), "");
    const grounding = message.role === "assistant" ? groundingLine(message.grounding) : undefined;
    if (grounding) lines.push(`_${grounding}_`, "");
    const citations = citationsOf(message);
    if (citations.length) {
      lines.push("**Sources**", "");
      for (const citation of citations) {
        const more = citation.passages.length > 1 ? `, ${citation.passages.length} passages` : "";
        lines.push(`${citation.number}. ${citationPlace(citation)} (${Math.round(citation.bestScore * 100)}% match${more})`);
        lines.push(`   > ${excerpt(citation.passages[0].content)}`);
      }
      lines.push("");
    }
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

/** Saves text as a file through the browser's download. */
export function downloadText(fileName: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Opens the print dialog for an HTML document in a hidden frame, where "Save as PDF" makes the
 * file. The frame runs no scripts, and it is removed once the dialog closes.
 */
export function printHtml(html: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-same-origin allow-modals");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.style.opacity = "0";
  frame.addEventListener(
    "load",
    () => {
      const view = frame.contentWindow;
      if (!view) return;
      view.addEventListener("afterprint", () => frame.remove(), { once: true });
      view.focus();
      view.print();
      // Some browsers never fire afterprint; the frame is tiny and goes with the next export.
      setTimeout(() => frame.isConnected && frame.remove(), 60_000);
    },
    { once: true }
  );
  frame.srcdoc = html;
  document.body.append(frame);
}
