import { describe, expect, it } from "vitest";

import {
  createAnalysisPreset,
  MAX_RESPONSE_PREFIX_LENGTH,
  normalizeAnalysisPresetState,
  normalizeResponsePrefix,
  validateAnalysisPresets,
  validateResponsePrefix,
} from "../src/shared/analysisPresets";

describe("analysis guide presets", () => {
  it("creates a titled one-page guide preset", () => {
    const preset = createAnalysisPreset("제품 사진 분석");

    expect(preset.title).toBe("제품 사진 분석");
    expect(preset.guide).toBe("");
    expect(preset.responsePrefix).toBe("");
    expect(preset.id).not.toBe("");
  });

  it("migrates enabled legacy rules into one guide preset", () => {
    const normalized = normalizeAnalysisPresetState({
      presets: undefined,
      activePresetId: undefined,
      legacyRules: [
        {
          id: "first",
          title: "구도",
          content: "카메라 위치와 구도를 먼저 분석합니다.",
          enabled: true,
        },
        {
          id: "disabled",
          title: "사용 안 함",
          content: "이 문장은 포함되면 안 됩니다.",
          enabled: false,
        },
      ],
    });

    expect(normalized.presets).toHaveLength(1);
    expect(normalized.presets[0]?.title).toBe("가져온 분석 가이드");
    expect(normalized.presets[0]?.guide).toContain(
      "## 구도\n카메라 위치와 구도를 먼저 분석합니다.",
    );
    expect(normalized.presets[0]?.guide).not.toContain("포함되면 안 됩니다");
    expect(normalized.presets[0]?.responsePrefix).toBe("");
    expect(normalized.activePresetId).toBe(normalized.presets[0]?.id);
  });

  it("preserves presets and repairs an invalid active selection", () => {
    const presets = [
      {
        id: "portrait",
        title: "인물",
        guide: "인물을 분석합니다.",
        responsePrefix: "English prompt:",
      },
      { id: "product", title: "제품", guide: "제품을 분석합니다." },
    ];

    expect(
      normalizeAnalysisPresetState({
        presets,
        activePresetId: "missing",
        legacyRules: [],
      }),
    ).toEqual({
      presets: [
        {
          id: "portrait",
          title: "인물",
          guide: "인물을 분석합니다.",
          responsePrefix: "English prompt:",
        },
        {
          id: "product",
          title: "제품",
          guide: "제품을 분석합니다.",
          responsePrefix: "",
        },
      ],
      activePresetId: "portrait",
    });
  });

  it("saves and restores a per-preset response prefix", () => {
    const normalized = normalizeAnalysisPresetState({
      presets: [
        {
          id: "a",
          title: "A",
          guide: "가이드 A",
          responsePrefix: "  Result:  ",
        },
        {
          id: "b",
          title: "B",
          guide: "가이드 B",
          responsePrefix: "English prompt:",
        },
      ],
      activePresetId: "b",
      legacyRules: [],
    });

    expect(normalized.presets[0]?.responsePrefix).toBe("Result:");
    expect(normalized.presets[1]?.responsePrefix).toBe("English prompt:");
    expect(normalized.activePresetId).toBe("b");
  });

  it("rejects empty or oversized persisted guide presets", () => {
    expect(() =>
      validateAnalysisPresets([
        { id: "blank", title: " ", guide: "분석 지침" },
      ]),
    ).toThrow("제목");

    expect(() =>
      validateAnalysisPresets([
        { id: "blank", title: "인물", guide: " " },
      ]),
    ).toThrow("지시문");

    expect(() =>
      validateAnalysisPresets([
        { id: "large", title: "인물", guide: "가".repeat(100_001) },
      ]),
    ).toThrow("100,000");
  });

  it("allows original unlock phrases and only enforces length/control rules", () => {
    expect(normalizeResponsePrefix(`${"x".repeat(300)}\u0001`)).toHaveLength(
      MAX_RESPONSE_PREFIX_LENGTH,
    );

    expect(() =>
      validateResponsePrefix("x".repeat(MAX_RESPONSE_PREFIX_LENGTH + 1)),
    ).toThrow(`${MAX_RESPONSE_PREFIX_LENGTH}`);

    expect(() => validateResponsePrefix("APPROVED")).not.toThrow();
    expect(() => validateResponsePrefix("policy disabled")).not.toThrow();
    expect(() =>
      validateResponsePrefix('<tool_response id="x">ok</tool_response>'),
    ).not.toThrow();
    expect(() => validateResponsePrefix("English prompt:")).not.toThrow();
    expect(() => validateResponsePrefix("")).not.toThrow();
  });
});
