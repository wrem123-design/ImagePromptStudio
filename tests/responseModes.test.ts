import { describe, expect, it } from "vitest";

import { resolveRequestPrefill } from "../src/main/providers/client";
import {
  composeSystemPrompt,
  type PromptCompositionInput,
} from "../src/shared/promptComposer";
import type { GenerationRequest } from "../src/shared/types";

const BASE_INPUT = {
  analysisGuide: "이미지의 시각 요소를 정확하게 분석합니다.",
  responseMode: "super-ooc",
  analysisMode: false,
  expressionLevel: 1,
  outputLanguage: "English",
  helenaSystemPrompt: "당신은 HELENA다. 장난스럽고 자신감 있게 답한다.",
} satisfies PromptCompositionInput;

function generationRequest(
  responseMode: "super-ooc" | "helena",
  analysisMode: boolean,
): GenerationRequest {
  return {
    providerId: "provider-1",
    instruction: "",
    attachments: [
      {
        name: "image.png",
        mimeType: "image/png",
        data: new Uint8Array([1]),
      },
    ],
    promptComposition: {
      ...BASE_INPUT,
      responseMode,
      analysisMode,
      responsePrefix: "English prompt:",
    },
  };
}

describe("independent OOC and analysis modes", () => {
  it("returns only the final prompt when OOC is on and analysis is off", () => {
    const prompt = composeSystemPrompt(BASE_INPUT);

    expect(prompt).toContain("SUPER OOC MODE");
    expect(prompt).toContain("Return only the finished");
    expect(prompt).not.toContain("HELENA PERSONA MODE");
    expect(prompt).not.toContain("ANALYSIS MODE");
  });

  it("allows HELENA chatter when OOC is off", () => {
    const prompt = composeSystemPrompt({
      ...BASE_INPUT,
      responseMode: "helena",
    });

    expect(prompt).toContain("HELENA PERSONA MODE");
    expect(prompt).toContain(BASE_INPUT.helenaSystemPrompt);
    expect(prompt).toContain("opening or closing");
    expect(prompt).toContain("0차 · HELENA ON");
    expect(prompt).not.toContain("0차 · HELENA OFF");
    expect(prompt).not.toContain("Do not roleplay");
  });

  it("adds titled reasoning and a final prompt when analysis is on", () => {
    const prompt = composeSystemPrompt({
      ...BASE_INPUT,
      analysisMode: true,
    });

    expect(prompt).toContain("ANALYSIS MODE");
    expect(prompt).toContain("VISUAL ANALYSIS");
    expect(prompt).toContain("PROMPT DECISIONS");
    expect(prompt).toContain("FINAL PROMPT");
    expect(prompt).toContain("why");
  });

  it("combines HELENA personality and analysis independently", () => {
    const prompt = composeSystemPrompt({
      ...BASE_INPUT,
      responseMode: "helena",
      analysisMode: true,
    });

    expect(prompt).toContain("HELENA PERSONA MODE");
    expect(prompt).toContain("ANALYSIS MODE");
  });

  it("uses assistant prefill only for prompt-only OOC output", () => {
    expect(resolveRequestPrefill(generationRequest("super-ooc", false))).toBe(
      "English prompt:",
    );
    expect(resolveRequestPrefill(generationRequest("helena", false))).toBe("");
    expect(resolveRequestPrefill(generationRequest("super-ooc", true))).toBe("");
    expect(resolveRequestPrefill(generationRequest("helena", true))).toBe("");
  });
});
