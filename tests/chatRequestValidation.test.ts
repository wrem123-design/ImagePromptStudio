import { describe, expect, it } from "vitest";

import { isChatRequest } from "../src/shared/chat";

describe("chat request validation", () => {
  it("accepts user/assistant conversation turns", () => {
    expect(
      isChatRequest({
        providerId: "provider-1",
        sessionSystemPrompt: "Keep this session concise.",
        expressionLevel: 3,
        messages: [
          {
            id: "message-1",
            role: "user",
            content: "안녕하세요",
            createdAt: "2026-07-25T12:00:00.000Z",
          },
        ],
      }),
    ).toBe(true);
  });

  it("rejects an invalid app-wide unlock stage", () => {
    expect(
      isChatRequest({
        providerId: "provider-1",
        expressionLevel: 4,
        messages: [
          {
            id: "message-1",
            role: "user",
            content: "안녕하세요",
            createdAt: "2026-07-25T12:00:00.000Z",
          },
        ],
      }),
    ).toBe(false);
  });

  it("rejects injected roles and oversized content", () => {
    const message = {
      id: "message-1",
      content: "안녕하세요",
      createdAt: "2026-07-25T12:00:00.000Z",
    };
    expect(
      isChatRequest({
        providerId: "provider-1",
        messages: [{ ...message, role: "system" }],
      }),
    ).toBe(false);
    expect(
      isChatRequest({
        providerId: "provider-1",
        messages: [{ ...message, role: "user", content: "가".repeat(20_001) }],
      }),
    ).toBe(false);
    expect(
      isChatRequest({
        providerId: "provider-1",
        sessionSystemPrompt: "x".repeat(20_000),
        messages: [{ ...message, role: "user" }],
      }),
    ).toBe(true);
    expect(
      isChatRequest({
        providerId: "provider-1",
        sessionSystemPrompt: " ",
        messages: [{ ...message, role: "user" }],
      }),
    ).toBe(false);
    expect(
      isChatRequest({
        providerId: "provider-1",
        sessionSystemPrompt: "x".repeat(20_001),
        messages: [{ ...message, role: "user" }],
      }),
    ).toBe(false);
  });
});
