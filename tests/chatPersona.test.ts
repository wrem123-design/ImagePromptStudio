import { describe, expect, it } from "vitest";

import {
  DEFAULT_CHAT_SYSTEM_PROMPT,
  MAX_CHAT_SYSTEM_PROMPT_LENGTH,
  normalizeChatSystemPrompt,
} from "../src/shared/chatPersona";

describe("chat persona settings", () => {
  it("provides HELENA as the default free-chat character", () => {
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain("HELENA");
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain("Subculture koakuma");
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain("Character Profile: Helena");
  });

  it("restores the default for empty values and trims custom prompts", () => {
    expect(normalizeChatSystemPrompt("   ")).toBe(DEFAULT_CHAT_SYSTEM_PROMPT);
    expect(normalizeChatSystemPrompt("  You are my custom persona.  ")).toBe(
      "You are my custom persona.",
    );
  });

  it("limits saved persona prompts to the supported size", () => {
    expect(
      normalizeChatSystemPrompt("a".repeat(MAX_CHAT_SYSTEM_PROMPT_LENGTH + 1)),
    ).toHaveLength(MAX_CHAT_SYSTEM_PROMPT_LENGTH);
  });
});
