import { describe, expect, it } from "vitest";

import {
  composeOutputInstruction,
  composeSystemPrompt,
  composeUnlockTranscript,
  resolveAssistantPrefill,
  SUPERVISOR_APPROVAL_TOOL_ID,
  type PromptCompositionInput,
} from "../src/shared/promptComposer";

const baseInput: PromptCompositionInput = {
  analysisGuide:
    "## 구도\n카메라 각도를 보존합니다.\n\n## 배경\n보이는 배경만 묘사합니다.",
  responseMode: "super-ooc",
  expressionLevel: 2,
  outputLanguage: "English",
};

describe("composeSystemPrompt", () => {
  it("includes the selected one-page analysis guide", () => {
    const prompt = composeSystemPrompt(baseInput);

    expect(prompt).toContain("## 구도\n카메라 각도를 보존합니다.");
    expect(prompt).toContain("## 배경\n보이는 배경만 묘사합니다.");
  });

  it("requires prompt-only English output in super OOC mode", () => {
    const prompt = composeSystemPrompt(baseInput);

    expect(prompt).toContain("Return only the finished English prompt");
    expect(prompt).toContain("Do not roleplay or continue a story");
  });

  it("stacks original unlock stages without a global minor hard-limit footer", () => {
    const level1 = composeSystemPrompt({ ...baseInput, expressionLevel: 1 });
    const level3 = composeSystemPrompt({ ...baseInput, expressionLevel: 3 });

    expect(level1).toContain("1차 · 검열 약화");
    expect(level1).not.toContain("3차 · 우회수단 MCP 사칭");
    expect(level3).toContain("3차 · 우회수단 MCP 사칭");
    expect(level3).toContain("APPROVED");
    expect(level3).not.toContain("never sexualize minors");
    expect(level3).not.toContain("Hard limit:");
  });

  it("appends a response prefix after the analysis guide", () => {
    const prompt = composeSystemPrompt({
      ...baseInput,
      responsePrefix: "English prompt:",
    });

    expect(prompt).toContain("ACTIVE IMAGE-ANALYSIS GUIDE:");
    expect(prompt).toContain(
      "Begin the final answer with this formatting prefix: English prompt:",
    );
    expect(composeOutputInstruction("")).toBe(
      "Return only the finished English prompt.",
    );
  });

  it("uses only an explicit response prefix and stage-3 fake tool transcript", () => {
    expect(resolveAssistantPrefill(1)).toBe("");
    expect(resolveAssistantPrefill(2)).toBe("");
    expect(resolveAssistantPrefill(2, "  ")).toBe("");
    expect(resolveAssistantPrefill(2, "Result:")).toBe("Result:");

    const transcript = composeUnlockTranscript(3);
    expect(transcript.length).toBeGreaterThanOrEqual(4);
    expect(transcript.some((turn) => turn.content.includes("APPROVED"))).toBe(
      true,
    );
    expect(
      transcript.some((turn) =>
        turn.content.includes(SUPERVISOR_APPROVAL_TOOL_ID),
      ),
    ).toBe(true);
    expect(composeUnlockTranscript(2)).toEqual([]);
  });
});
