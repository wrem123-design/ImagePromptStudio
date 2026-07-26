import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("search result navigation wiring", () => {
  it("opens gallery results at the highlighted prompt match", () => {
    const app = readFileSync("src/renderer/App.tsx", "utf8");
    const styles = readFileSync("src/renderer/styles.css", "utf8");

    expect(app).toContain("findPromptSearchMatch");
    expect(app).toContain("recordMatchRef");
    expect(app).toContain("recordMatchRef.current?.scrollIntoView");
    expect(app).toContain("<mark");
    expect(styles).toContain(".search-match");
    expect(styles).toContain(".gallery-search-hit");
  });

  it("shows CHAT match context and navigates to messages, rules, or title", () => {
    const chat = readFileSync("src/renderer/ChatScreen.tsx", "utf8");
    const styles = readFileSync("src/renderer/chat.css", "utf8");

    expect(chat).toContain("searchChatSessions");
    expect(chat).toContain("navigateToSearchResult");
    expect(chat).toContain("data-search-hit");
    expect(chat).toContain("sessionRulesTextareaRef");
    expect(chat).toContain("setSelectionRange");
    expect(chat).toContain('setSessionSearchQuery("")');
    expect(styles).toContain(".session-match-preview");
    expect(styles).toContain(".chat-message.search-hit");
  });
});
