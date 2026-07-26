import { describe, expect, it } from "vitest";

import { createChatSession, isChatSession } from "../src/shared/chat";

describe("stored chat validation", () => {
  it("accepts complete sessions and rejects malformed stored data", () => {
    const session = createChatSession("session-1", "2026-07-25T12:00:00.000Z");
    expect(isChatSession(session)).toBe(true);
    expect(
      isChatSession({
        ...session,
        messages: [
          {
            id: "assistant-with-context",
            role: "assistant",
            content: "답변",
            createdAt: "2026-07-25T12:00:01.000Z",
            requestContext: {
              attachmentCount: 2,
              sessionRuleCharacters: 120,
            },
          },
        ],
      }),
    ).toBe(true);
    expect(
      isChatSession({
        ...session,
        messages: [
          {
            id: "assistant-with-invalid-context",
            role: "assistant",
            content: "답변",
            createdAt: "2026-07-25T12:00:01.000Z",
            requestContext: {
              attachmentCount: 5,
              sessionRuleCharacters: -1,
            },
          },
        ],
      }),
    ).toBe(false);
    expect(
      isChatSession({
        ...session,
        systemPrompt: "Rules for this session only.",
      }),
    ).toBe(true);
    expect(
      isChatSession({ ...session, systemPrompt: "x".repeat(20_000) }),
    ).toBe(true);
    expect(isChatSession({ ...session, systemPrompt: 42 })).toBe(false);
    expect(
      isChatSession({ ...session, systemPrompt: "x".repeat(20_001) }),
    ).toBe(false);
    expect(isChatSession({ ...session, messages: [{ role: "user" }] })).toBe(
      false,
    );
    expect(isChatSession(null)).toBe(false);
  });
});
