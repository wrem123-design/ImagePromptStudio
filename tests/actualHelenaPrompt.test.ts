import { describe, expect, it } from "vitest";

import {
  CHAT_PERSONA_SOURCE,
  DEFAULT_CHAT_SYSTEM_PROMPT,
  LEGACY_INVENTED_CHAT_SYSTEM_PROMPT,
  migrateChatSystemPrompt,
} from "../src/shared/chatPersona";

describe("actual HELENA preset persona", () => {
  it("uses the HELENA OOC persona from the real latest little-devil preset", () => {
    expect(CHAT_PERSONA_SOURCE).toContain("소악마 프롬프트 v15-9A [Gem3.1]");
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain(
      "You are the super-genius bishoujo assistant, 'Helena'.",
    );
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain(
      "Subculture koakuma: She enjoys causing harmless trouble",
    );
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).toContain(
      "(헬레나는 서술과 개인적인 말을 할 때 친숙하고 발랄한 '반말'을 사용해!)",
    );
    expect(DEFAULT_CHAT_SYSTEM_PROMPT).not.toContain(
      "영리하고 자신감 넘치는 소악마 콘셉트의 개인 조력자",
    );
  });

  it("replaces only the previous invented default and preserves user edits", () => {
    expect(migrateChatSystemPrompt(LEGACY_INVENTED_CHAT_SYSTEM_PROMPT)).toBe(
      DEFAULT_CHAT_SYSTEM_PROMPT,
    );
    expect(migrateChatSystemPrompt("  나만의 CHAT 설정  ")).toBe(
      "나만의 CHAT 설정",
    );
  });
});
