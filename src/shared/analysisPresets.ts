import type { AnalysisPreset, RuleSlot } from "./types";

export const MAX_ANALYSIS_PRESETS = 30;
export const MAX_ANALYSIS_PRESET_TITLE_LENGTH = 80;
export const MAX_ANALYSIS_GUIDE_LENGTH = 100_000;
export const MAX_RESPONSE_PREFIX_LENGTH = 200;

export const DEFAULT_ANALYSIS_PRESET: AnalysisPreset = {
  id: "default-visual-analysis",
  title: "기본 이미지 분석",
  responsePrefix: "",
  guide: [
    "# 목표",
    "첨부된 이미지를 관찰해 이미지 생성 모델에서 바로 사용할 수 있는 영어 프롬프트를 작성합니다.",
    "",
    "# 분석 순서",
    "1. 피사체 수와 정체성 단서, 외형, 의상, 표정",
    "2. 동작과 자세, 피사체 사이의 관계",
    "3. 카메라 위치, 렌즈 인상, 구도와 프레이밍",
    "4. 장소와 배경, 전경·중경·후경의 배치",
    "5. 광원, 명암, 색상 팔레트와 분위기",
    "6. 사진·회화·3D 등 매체와 표면 질감, 마감",
    "",
    "# 작성 규칙",
    "이미지에서 확인되는 정보만 사용하고 이름, 보이지 않는 신체, 배경 이야기, 브랜드와 화면 밖 사물을 지어내지 않습니다.",
    "불확실한 세부는 단정하지 말고 중립적인 시각 언어로 표현합니다.",
    "분석 과정이나 설명은 제외하고 구체적이며 쉼표 중심인 영어 프롬프트만 출력합니다.",
    "이번 요청의 추가 지시가 있으면 이 가이드를 유지한 채 해당 지시를 마지막 우선순위로 적용합니다.",
  ].join("\n"),
};

interface AnalysisPresetStateInput {
  presets: AnalysisPreset[] | undefined;
  activePresetId: string | undefined;
  legacyRules: RuleSlot[];
}

interface AnalysisPresetState {
  presets: AnalysisPreset[];
  activePresetId: string;
}

export function createAnalysisPreset(title = "새 분석 가이드"): AnalysisPreset {
  return {
    id: crypto.randomUUID(),
    title: title.trim() || "새 분석 가이드",
    guide: "",
    responsePrefix: "",
  };
}

/** Strip control characters and clamp length. Empty is allowed. */
export function normalizeResponsePrefix(value: unknown): string {
  if (typeof value !== "string") {
    return "";
  }
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, MAX_RESPONSE_PREFIX_LENGTH);
}

export function validateResponsePrefix(value: string | undefined): void {
  if (value === undefined || value === "") {
    return;
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
    throw new Error("응답 시작 문구에 제어 문자를 넣을 수 없습니다.");
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_RESPONSE_PREFIX_LENGTH) {
    throw new Error(
      `응답 시작 문구는 ${MAX_RESPONSE_PREFIX_LENGTH}자 이하여야 합니다.`,
    );
  }
}

export function validateAnalysisPresets(presets: AnalysisPreset[]): void {
  if (presets.length === 0) {
    throw new Error("분석 가이드 프리셋은 최소 하나 필요합니다.");
  }
  if (presets.length > MAX_ANALYSIS_PRESETS) {
    throw new Error(`분석 가이드 프리셋은 최대 ${MAX_ANALYSIS_PRESETS}개까지 저장할 수 있습니다.`);
  }

  const ids = new Set<string>();
  for (const preset of presets) {
    if (!preset.id.trim() || ids.has(preset.id)) {
      throw new Error("분석 가이드 프리셋 식별자가 올바르지 않습니다.");
    }
    ids.add(preset.id);
    if (!preset.title.trim()) {
      throw new Error("모든 분석 가이드에는 제목이 필요합니다.");
    }
    if (preset.title.trim().length > MAX_ANALYSIS_PRESET_TITLE_LENGTH) {
      throw new Error(
        `분석 가이드 제목은 ${MAX_ANALYSIS_PRESET_TITLE_LENGTH}자 이하여야 합니다.`,
      );
    }
    if (!preset.guide.trim()) {
      throw new Error("모든 분석 가이드에는 지시문이 필요합니다.");
    }
    if (preset.guide.length > MAX_ANALYSIS_GUIDE_LENGTH) {
      throw new Error(
        `분석 가이드 지시문은 ${MAX_ANALYSIS_GUIDE_LENGTH.toLocaleString("en-US")}자 이하여야 합니다.`,
      );
    }
    validateResponsePrefix(preset.responsePrefix);
  }
}

export function normalizeAnalysisPresetState(
  input: AnalysisPresetStateInput,
): AnalysisPresetState {
  const presets = (input.presets ?? [])
    .filter(
      (preset) =>
        typeof preset.id === "string" &&
        typeof preset.title === "string" &&
        typeof preset.guide === "string",
    )
    .map((preset) => ({
      id: preset.id,
      title: preset.title,
      guide: preset.guide,
      responsePrefix: normalizeResponsePrefix(preset.responsePrefix),
    }));

  if (presets.length === 0) {
    const migratedGuide = input.legacyRules
      .filter((rule) => rule.enabled && rule.content.trim().length > 0)
      .map(
        (rule) =>
          `## ${rule.title.trim() || "규칙"}\n${rule.content.trim()}`,
      )
      .join("\n\n");
    presets.push(
      migratedGuide
        ? {
            id: "migrated-visual-analysis",
            title: "가져온 분석 가이드",
            guide: migratedGuide,
            responsePrefix: "",
          }
        : {
            ...DEFAULT_ANALYSIS_PRESET,
            responsePrefix: DEFAULT_ANALYSIS_PRESET.responsePrefix ?? "",
          },
    );
  }

  const activePresetId = presets.some(
    (preset) => preset.id === input.activePresetId,
  )
    ? (input.activePresetId as string)
    : (presets[0]?.id ?? DEFAULT_ANALYSIS_PRESET.id);

  return { presets, activePresetId };
}
