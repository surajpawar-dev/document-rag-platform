import { apiConfig } from "./config";
import { ApiError, requestJson } from "./http";
import type { ConversationSummary, Grounding, SourceChunk } from "./types";

/** Who can open a share link. */
export type ShareAudience = "ANYONE" | "SIGNED_IN";

/** A chat's share link, as its owner sees it. */
export interface ShareLink {
  token: string;
  conversationId: string;
  title: string;
  audience: ShareAudience;
  /** Messages the link shows. */
  sharedMessages: number;
  /** Messages the chat has now. More than sharedMessages means the link can be updated. */
  chatMessages: number;
  createdAt: string;
  updatedAt: string;
}

export interface SharedMessage {
  role: "user" | "assistant";
  content: string;
  sources: SourceChunk[] | null;
  createdAt: string;
  grounding?: Grounding;
}

/** What someone who opens a share link sees. */
export interface SharedChat {
  title: string;
  audience: ShareAudience;
  sharedAt: string;
  messages: SharedMessage[];
}

const base = apiConfig.queryBase;
const chatShareUrl = (conversationId: string) => `${base}/api/v1/conversations/${conversationId}/share`;
const sharesUrl = `${base}/api/v1/shares`;
const sharedUrl = (token: string) => `${base}/api/v1/shared/${encodeURIComponent(token)}`;

/** The page address someone opens to see a shared chat. */
export function shareLinkUrl(token: string) {
  return new URL(`/share/${token}`, window.location.origin).toString();
}

/** Makes the chat's link, or updates it to show the chat as it is now. The link stays the same. */
export function shareChat(conversationId: string, audience: ShareAudience) {
  return requestJson<ShareLink>(chatShareUrl(conversationId), { method: "POST", body: JSON.stringify({ audience }) });
}

/** The chat's link, or null when it has none. */
export async function getChatShare(conversationId: string): Promise<ShareLink | null> {
  try {
    return await requestJson<ShareLink>(chatShareUrl(conversationId));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function listShares() {
  return requestJson<ShareLink[]>(sharesUrl);
}

export function changeShareAudience(token: string, audience: ShareAudience) {
  return requestJson<ShareLink>(`${sharesUrl}/${encodeURIComponent(token)}`, { method: "PATCH", body: JSON.stringify({ audience }) });
}

export function removeShare(token: string) {
  return requestJson<void>(`${sharesUrl}/${encodeURIComponent(token)}`, { method: "DELETE" });
}

export function openSharedChat(token: string, signal?: AbortSignal) {
  return requestJson<SharedChat>(sharedUrl(token), { signal });
}

/** Copies a shared chat into the signed-in person's own chats. */
export function continueSharedChat(token: string) {
  return requestJson<ConversationSummary>(`${sharedUrl(token)}/continue`, { method: "POST" });
}
