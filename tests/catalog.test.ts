import { describe, expect, it } from "vitest";

import {
  MODEL_SUGGESTIONS,
  PROVIDER_DEFAULTS,
  THEME_PRESETS,
  UI_SCALE_OPTIONS,
  mergeModelSuggestions,
  normalizeUiScale,
} from "../src/shared/catalog";

describe("provider and theme catalog", () => {
  it("uses Gemini 3.6 Flash as the default and offers both requested GA models", () => {
    expect(PROVIDER_DEFAULTS.gemini.model).toBe("gemini-3.6-flash");
    expect(MODEL_SUGGESTIONS.gemini).toEqual(
      expect.arrayContaining([
        "gemini-3.6-flash",
        "gemini-3.5-flash-lite",
      ]),
    );
  });

  it("defines Cerebras Cloud with its public multimodal model", () => {
    expect(PROVIDER_DEFAULTS.cerebras).toEqual({
      baseUrl: "https://api.cerebras.ai/v1",
      model: "gemma-4-31b",
    });
    expect(MODEL_SUGGESTIONS.cerebras).toContain("gemma-4-31b");
  });

  it("merges live model results with curated choices while preserving custom IDs", () => {
    expect(
      mergeModelSuggestions(
        ["gemini-3.6-flash", "gemini-3.5-flash-lite"],
        ["gemini-3.7-flash", "gemini-3.6-flash"],
        "my-custom-model",
      ),
    ).toEqual([
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.7-flash",
      "my-custom-model",
    ]);
  });

  it("provides exactly four named theme presets", () => {
    expect(THEME_PRESETS.map((theme) => theme.id)).toEqual([
      "darkroom",
      "ivory",
      "cobalt",
      "ember",
    ]);
  });

  it("offers 100% plus four larger UI scale steps", () => {
    expect(UI_SCALE_OPTIONS.map((option) => option.value)).toEqual([
      100, 125, 150, 175, 200,
    ]);
    expect(normalizeUiScale(150)).toBe(150);
    expect(normalizeUiScale(undefined)).toBe(100);
    expect(normalizeUiScale(999)).toBe(100);
  });
});
