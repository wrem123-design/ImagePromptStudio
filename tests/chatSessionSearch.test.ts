import { describe, expect, it } from "vitest";

import { filterChatSessions, searchChatSessions } from "../src/shared/chat";
import type { ChatSession } from "../src/shared/types";

const NOW = "2026-07-25T12:00:00.000Z";

const SESSIONS: ChatSession[] = [
  {
    id: "lighting",
    title: "Portrait lighting",
    createdAt: NOW,
    updatedAt: NOW,
    systemPrompt: "Add a lens recommendation at the end.",
    messages: [
      {
        id: "lighting-user",
        role: "user",
        content: "Analyze this backlit photo",
        createdAt: NOW,
      },
    ],
  },
  {
    id: "outfit",
    title: "Outfit ideas",
    createdAt: NOW,
    updatedAt: NOW,
    messages: [
      {
        id: "outfit-user",
        role: "user",
        content: "Describe the blue dress material",
        createdAt: NOW,
      },
    ],
  },
];

describe("CHAT session archive search", () => {
  it("searches every session title, message, and session rule", () => {
    expect(
      filterChatSessions(SESSIONS, "lighting").map(({ id }) => id),
    ).toEqual(["lighting"]);
    expect(
      filterChatSessions(SESSIONS, "blue dress").map(({ id }) => id),
    ).toEqual(["outfit"]);
    expect(
      filterChatSessions(SESSIONS, "lens recommendation").map(({ id }) => id),
    ).toEqual(["lighting"]);
  });

  it("is case-insensitive and returns all sessions for a blank query", () => {
    expect(
      filterChatSessions(SESSIONS, "  PORTRAIT  ").map(({ id }) => id),
    ).toEqual(["lighting"]);
    expect(filterChatSessions(SESSIONS, " ")).toEqual(SESSIONS);
  });

  it("identifies the exact title, message, or rule target to navigate to", () => {
    expect(searchChatSessions(SESSIONS, "portrait")[0]?.match).toMatchObject({
      kind: "title",
      start: 0,
      matched: "Portrait",
    });
    expect(searchChatSessions(SESSIONS, "blue dress")[0]?.match).toMatchObject({
      kind: "message",
      messageId: "outfit-user",
      role: "user",
      matched: "blue dress",
    });
    expect(
      searchChatSessions(SESSIONS, "lens recommendation")[0]?.match,
    ).toMatchObject({
      kind: "rule",
      matched: "lens recommendation",
    });
  });
});
