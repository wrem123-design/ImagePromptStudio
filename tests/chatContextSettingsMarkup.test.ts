import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("CHAT context budget settings UI", () => {
  it("shows an approximate-token control scoped to the active session", () => {
    const source = readFileSync("src/renderer/ChatScreen.tsx", "utf8");

    expect(source).toContain("현재 세션의 이전 대화 참고량");
    expect(source).toContain("contextTokenBudgetDraft");
    expect(source).toContain("selectChatContext(");
    expect(source).toContain("expressionLevel");
    expect(source).toContain("\uC138\uC158 \uADDC\uCE59");
    expect(source).toContain("sessionSystemPrompt: pending.systemPrompt");
    expect(source).toContain("sessionSearchQuery");
    expect(source).toContain("getRuntimeInfo");
    expect(source).toContain("runtimeWarning");
    expect(source).toContain("requestContext");
    expect(source).toContain("\uC694\uCCAD\uC5D0 \uD3EC\uD568");
    expect(source).toContain(
      "\uC804\uCCB4 \uC138\uC158 \uB0B4\uC6A9 \uAC80\uC0C9",
    );
    expect(source).toContain("\uC81C\uBAA9 \uC218\uC815");
    expect(source).toContain("앱 전체 검열 해제");
    expect(source).toContain("0이면 이전 대화를 참고하지 않습니다");
    expect(source).not.toContain(
      "pending.messages.slice(-MAX_CHAT_CONTEXT_MESSAGES)",
    );
  });

  it("passes the global unlock stage from App into CHAT", () => {
    const source = readFileSync("src/renderer/App.tsx", "utf8");

    expect(source).toContain("expressionLevel={settings.expressionLevel}");
  });
});
