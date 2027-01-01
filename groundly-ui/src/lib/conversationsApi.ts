import { apiConfig } from "./config";
import { requestJson } from "./http";
import type { ChatSession, ConversationSearchHit, ConversationSummary, FeedbackRating, Grounding, Page, SearchMode, SourceChunk } from "./types";

const conversationsUrl = `${apiConfig.queryBase}/api/v1/conversations`;

interface SavedMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourceChunk[];
  createdAt: string;
  feedback?: FeedbackRating;
  grounding?: Grounding;
}

interface SavedScope {
  mode: SearchMode;
  documentIds: string[];
  collectionId: string | null;
}

interface ConversationDetail extends ConversationSummary {
  messages: SavedMessage[];
  scope: SavedScope | null;
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const page = await requestJson<Page<ConversationSummary>>(`${conversationsUrl}?page=0&size=50`);
  return page.content;
}

/** Chats whose title or messages contain the words, newest activity first. */
export function searchConversations(words: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ q: words, limit: "20" });
  return requestJson<ConversationSearchHit[]>(`${conversationsUrl}/search?${query}`, { signal });
}

export function createConversation(title?: string) {
  return requestJson<ConversationSummary>(conversationsUrl, { method: "POST", body: JSON.stringify(title ? { title } : {}) });
}

export async function getConversation(id: string): Promise<ChatSession> {
  const detail = await requestJson<ConversationDetail>(`${conversationsUrl}/${id}`);
  const { scope, ...rest } = detail;
  return {
    ...rest,
    messages: detail.messages.map((message) => ({ ...message, sources: message.sources ?? [], saved: true })),
    scope: scope ? { mode: scope.mode, documentIds: scope.documentIds ?? [], collectionId: scope.collectionId ?? "" } : undefined
  };
}

export function renameConversation(id: string, title: string) {
  return requestJson<ConversationSummary>(`${conversationsUrl}/${id}`, { method: "PATCH", body: JSON.stringify({ title }) });
}

export function deleteConversation(id: string) {
  return requestJson<void>(`${conversationsUrl}/${id}`, { method: "DELETE" });
}

function feedbackUrl(conversationId: string, messageId: string) {
  return `${conversationsUrl}/${conversationId}/messages/${messageId}/feedback`;
}

export function rateAnswer(conversationId: string, messageId: string, rating: FeedbackRating, comment?: string) {
  return requestJson<unknown>(feedbackUrl(conversationId, messageId), {
    method: "PUT",
    body: JSON.stringify(comment ? { rating, comment } : { rating })
  });
}

export function clearRating(conversationId: string, messageId: string) {
  return requestJson<void>(feedbackUrl(conversationId, messageId), { method: "DELETE" });
}
