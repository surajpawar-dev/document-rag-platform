import { describe, expect, it } from "vitest";
import { groupChatsByDay } from "./chatGroups";

const now = new Date(2027, 0, 2, 15, 0);
function chat(id: string, updatedAt: Date) {
  return { id, title: id, createdAt: updatedAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

describe("groupChatsByDay", () => {
  it("puts chats under the day a reader looks for them, newest first", () => {
    const groups = groupChatsByDay(
      [
        chat("old", new Date(2026, 9, 1)),
        chat("today-early", new Date(2027, 0, 2, 8)),
        chat("yesterday", new Date(2027, 0, 1, 20)),
        chat("today-late", new Date(2027, 0, 2, 14)),
        chat("last-week", new Date(2026, 11, 28)),
        chat("last-month", new Date(2026, 11, 10))
      ],
      now
    );
    expect(groups.map((group) => [group.label, group.chats.map((item) => item.id)])).toEqual([
      ["Today", ["today-late", "today-early"]],
      ["Yesterday", ["yesterday"]],
      ["Previous 7 days", ["last-week"]],
      ["Previous 30 days", ["last-month"]],
      ["Older", ["old"]]
    ]);
  });

  it("gives no groups for no chats", () => {
    expect(groupChatsByDay([], now)).toEqual([]);
  });
});
