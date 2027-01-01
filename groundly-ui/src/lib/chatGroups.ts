import type { ConversationSummary } from "./types";

export interface ChatGroup {
  label: string;
  chats: ConversationSummary[];
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(when: Date) {
  return new Date(when.getFullYear(), when.getMonth(), when.getDate()).getTime();
}

function labelFor(updatedAt: string, today: number) {
  const day = startOfDay(new Date(updatedAt));
  if (day >= today) return "Today";
  if (day >= today - DAY_MS) return "Yesterday";
  if (day >= today - 7 * DAY_MS) return "Previous 7 days";
  if (day >= today - 30 * DAY_MS) return "Previous 30 days";
  return "Older";
}

/** Puts chats under Today, Yesterday and so on, newest first, the way a reader looks for them. */
export function groupChatsByDay(chats: ConversationSummary[], now = new Date()): ChatGroup[] {
  const today = startOfDay(now);
  const sorted = [...chats].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const groups: ChatGroup[] = [];
  for (const chat of sorted) {
    const label = labelFor(chat.updatedAt, today);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.chats.push(chat);
    else groups.push({ label, chats: [chat] });
  }
  return groups;
}
