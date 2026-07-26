import { describe, expect, it } from "vitest";

import {
  deriveOpenAiModelsUrl,
  extractAnthropicText,
  extractGeminiText,
  extractOpenAiText,
  googleGenerationConfig,
  normalizeModelList,
  vertexApiHost,
} from "../src/main/providers/parsers";

describe("provider helpers", () => {
  it("derives a models endpoint from a chat completions URL", () => {
    expect(
      deriveOpenAiModelsUrl("https://openrouter.ai/api/v1/chat/completions"),
    ).toBe("https://openrouter.ai/api/v1/models");
  });

  it("uses the correct Vertex host for global and regional locations", () => {
    expect(vertexApiHost("global")).toBe("aiplatform.googleapis.com");
    expect(vertexApiHost("us-central1")).toBe(
      "us-central1-aiplatform.googleapis.com",
    );
  });

  it("omits deprecated sampling parameters for the latest Gemini models", () => {
    expect(googleGenerationConfig("gemini-3.6-flash", 0.7, 4096)).toEqual({
      maxOutputTokens: 4096,
    });
    expect(googleGenerationConfig("gemini-3.5-flash-lite", 0.7, 4096)).toEqual({
      maxOutputTokens: 4096,
    });
    expect(googleGenerationConfig("gemini-2.5-flash", 0.7, 4096)).toEqual({
      temperature: 0.7,
      maxOutputTokens: 4096,
    });
  });

  it("normalizes and sorts heterogeneous model responses", () => {
    expect(
      normalizeModelList({
        data: [
          { id: "z-model" },
          { name: "models/a-model" },
          { id: "z-model" },
        ],
      }),
    ).toEqual(["a-model", "z-model"]);
  });

  it("extracts OpenAI-compatible text content", () => {
    expect(
      extractOpenAiText({
        choices: [{ message: { content: "cinematic portrait" } }],
      }),
    ).toBe("cinematic portrait");
  });

  it("extracts Anthropic text blocks", () => {
    expect(
      extractAnthropicText({
        content: [
          { type: "thinking", thinking: "hidden" },
          { type: "text", text: "natural light portrait" },
        ],
      }),
    ).toBe("natural light portrait");
  });

  it("extracts Gemini candidate parts", () => {
    expect(
      extractGeminiText({
        candidates: [
          { content: { parts: [{ text: "wide establishing shot" }] } },
        ],
      }),
    ).toBe("wide establishing shot");
  });

  it("reports Gemini safety blocks instead of a generic empty response", () => {
    expect(() =>
      extractGeminiText({
        promptFeedback: {
          blockReason: "SAFETY",
          blockReasonMessage: "The request was blocked.",
        },
      }),
    ).toThrow("안전 필터");
    expect(() =>
      extractGeminiText({
        candidates: [{ finishReason: "SAFETY", safetyRatings: [] }],
      }),
    ).toThrow("SAFETY");
  });
});
