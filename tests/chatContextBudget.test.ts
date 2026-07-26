import { describe, expect, it } from "vitest";

import {
  createChatSession,
  DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET,
  estimateChatMessagesTokens,
  isChatSession,
  MAX_CHAT_CONTEXT_MESSAGES,
  MAX_CHAT_CONTEXT_TOKEN_BUDGET,
  normalizeChatContextTokenBudget,
  selectChatContext,
} from "../src/shared/chat";
import type { ChatMessage } from "../src/shared/types";

const NOW = "2026-07-25T12:00:00.000Z";

function message(
  id: string,
  role: ChatMessage["role"],
  content: string,
): ChatMessage {
  return { id, role, content, createdAt: NOW };
}

describe("per-session CHAT context budget", () => {
  it("creates new sessions with a 16K approximate-token budget", () => {
    expect(createChatSession("session-a", NOW).contextTokenBudget).toBe(
      DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET,
    );
    expect(DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET).toBe(16_000);
  });

  it("migrates missing values and clamps custom budgets", () => {
    expect(normalizeChatContextTokenBudget(undefined)).toBe(16_000);
    expect(normalizeChatContextTokenBudget(-10)).toBe(0);
    expect(normalizeChatContextTokenBudget(12_400.6)).toBe(12_401);
    expect(
      normalizeChatContextTokenBudget(MAX_CHAT_CONTEXT_TOKEN_BUDGET + 1),
    ).toBe(MAX_CHAT_CONTEXT_TOKEN_BUDGET);
  });

  it("uses zero to send only the current user message", () => {
    const messages = [
      message("u1", "user", "첫 질문"),
      message("a1", "assistant", "첫 답변"),
      message("u2", "user", "현재 질문"),
    ];

    expect(selectChatContext(messages, 0).map(({ id }) => id)).toEqual(["u2"]);
  });

  it("keeps only recent complete user-assistant turns within the budget", () => {
    const recentPair = [
      message("u2", "user", "최근 질문"),
      message("a2", "assistant", "최근 답변"),
    ];
    const messages = [
      message("u1", "user", "오래된 질문"),
      message("a1", "assistant", "오래된 답변"),
      ...recentPair,
      message("u3", "user", "현재 질문"),
    ];
    const budget = estimateChatMessagesTokens(recentPair);

    expect(selectChatContext(messages, budget).map(({ id }) => id)).toEqual([
      "u2",
      "a2",
      "u3",
    ]);
  });

  it("keeps sessions isolated and retains the 79-message safety cap", () => {
    const sessionA = Array.from({ length: 101 }, (_, index) =>
      message(
        `a-${index}`,
        index % 2 === 0 ? "user" : "assistant",
        `A 세션 ${index}`,
      ),
    );
    const sessionB = [
      message("b-user", "user", "B 세션만의 비밀"),
      message("b-assistant", "assistant", "B 세션 답변"),
      message("b-current", "user", "B 현재 질문"),
    ];

    const selected = selectChatContext(
      sessionA,
      MAX_CHAT_CONTEXT_TOKEN_BUDGET,
    );
    expect(selected).toHaveLength(MAX_CHAT_CONTEXT_MESSAGES);
    expect(selected[0]?.role).toBe("user");
    expect(selected.at(-1)?.id).toBe("a-100");
    expect(selected.some(({ content }) => content.includes("B 세션"))).toBe(
      false,
    );
    expect(selectChatContext(sessionB, 0).map(({ id }) => id)).toEqual([
      "b-current",
    ]);
  });

  it("accepts legacy sessions but rejects invalid stored budgets", () => {
    const legacy = {
      id: "legacy",
      title: "이전 세션",
      createdAt: NOW,
      updatedAt: NOW,
      messages: [],
    };

    expect(isChatSession(legacy)).toBe(true);
    expect(
      isChatSession({
        ...legacy,
        contextTokenBudget: MAX_CHAT_CONTEXT_TOKEN_BUDGET + 1,
      }),
    ).toBe(false);
  });
});
