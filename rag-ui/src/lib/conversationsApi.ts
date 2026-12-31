import { apiConfig } from "./config";
import { requestJson } from "./http";
import type { ChatSession, ConversationSummary, Page, SourceChunk } from "./types";

const conversationsUrl = `${apiConfig.queryBase}/api/v1/conversations`;

interface SavedMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourceChunk[];
  createdAt: string;
}

interface ConversationDetail extends ConversationSummary {
  messages: SavedMessage[];
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const page = await requestJson<Page<ConversationSummary>>(`${conversationsUrl}?page=0&size=50`);
  return page.content;
}

export function createConversation(title?: string) {
  return requestJson<ConversationSummary>(conversationsUrl, { method: "POST", body: JSON.stringify(title ? { title } : {}) });
}

export async function getConversation(id: string): Promise<ChatSession> {
  const detail = await requestJson<ConversationDetail>(`${conversationsUrl}/${id}`);
  return {
    ...detail,
    messages: detail.messages.map((message) => ({ ...message, sources: message.sources ?? [] }))
  };
}

export function renameConversation(id: string, title: string) {
  return requestJson<ConversationSummary>(`${conversationsUrl}/${id}`, { method: "PATCH", body: JSON.stringify({ title }) });
}

export function deleteConversation(id: string) {
  return requestJson<void>(`${conversationsUrl}/${id}`, { method: "DELETE" });
}
