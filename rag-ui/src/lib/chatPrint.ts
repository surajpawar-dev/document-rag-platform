import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatTranscript } from "../components/chat/ChatTranscript";
import type { ExportedChat } from "./chatExport";

/** The chat as a printable HTML page. React escapes every value, and raw HTML in answers is dropped. */
export function chatToHtml(chat: ExportedChat) {
  return `<!doctype html>${renderToStaticMarkup(createElement(ChatTranscript, chat))}`;
}
