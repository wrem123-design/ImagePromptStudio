import { describe, expect, it } from "vitest";

import {
  createChatSession,
  deriveChatTitle,
  touchChatSession,
} from "../src/shared/chat";
import type { ChatMessage } from "../src/shared/types";

const NOW = "2026-07-25T12:00:00.000Z";

describe("chat sessions", () => {
  it("creates an empty session with a stable timestamp", () => {
    expect(createChatSession("session-1", NOW)).toEqual({
      id: "session-1",
      title: "새 대화",
      createdAt: NOW,
      updatedAt: NOW,
      contextTokenBudget: 16_000,
      messages: [],
    });
  });

  it("derives a compact title from the first user message", () => {
    expect(
      deriveChatTitle(
        "   이미지 프롬프트를 위한 멋진 조명 구성을   추천해 주세요. 추가 설명도 부탁합니다.   ",
      ),
    ).toBe("이미지 프롬프트를 위한 멋진 조명 구성을 추천해 주세요. 추가…");
  });

  it("updates the session title only while it is still new", () => {
    const userMessage: ChatMessage = {
      id: "message-1",
      role: "user",
      content: "첫 질문입니다",
      createdAt: NOW,
    };
    const created = createChatSession("session-1", NOW);
    expect(touchChatSession(created, [userMessage], NOW).title).toBe(
      "첫 질문입니다",
    );
    expect(
      touchChatSession(
        { ...created, title: "직접 정한 제목" },
        [userMessage],
        NOW,
      ).title,
    ).toBe("직접 정한 제목");
  });
});
