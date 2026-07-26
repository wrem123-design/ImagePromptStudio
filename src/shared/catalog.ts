import type { ProviderKind, ThemePreset, UiScale } from "./types";

export interface ProviderDefault {
  baseUrl: string;
  model: string;
}

export interface ThemePresetOption {
  id: ThemePreset;
  label: string;
  description: string;
  color: string;
}

export interface UiScaleOption {
  value: UiScale;
  label: string;
}

export const UI_SCALE_OPTIONS: UiScaleOption[] = [
  { value: 100, label: "100%" },
  { value: 125, label: "125%" },
  { value: 150, label: "150%" },
  { value: 175, label: "175%" },
  { value: 200, label: "200%" },
];

export function normalizeUiScale(value: unknown): UiScale {
  const allowed = UI_SCALE_OPTIONS.map((option) => option.value);
  return allowed.includes(value as UiScale) ? (value as UiScale) : 100;
}

export const PROVIDER_DEFAULTS: Record<ProviderKind, ProviderDefault> = {
  "openai-compatible": {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4.1-mini",
  },
  anthropic: {
    baseUrl: "https://api.anthropic.com",
    model: "claude-sonnet-4-5",
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-3.6-flash",
  },
  vertex: {
    baseUrl: "https://aiplatform.googleapis.com",
    model: "gemini-3.6-flash",
  },
  cerebras: {
    baseUrl: "https://api.cerebras.ai/v1",
    model: "gemma-4-31b",
  },
};

export const MODEL_SUGGESTIONS: Record<ProviderKind, string[]> = {
  "openai-compatible": [],
  anthropic: [],
  gemini: [
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
  ],
  vertex: [
    "gemini-3.6-flash",
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
  ],
  cerebras: ["gemma-4-31b"],
};

export const THEME_PRESETS: ThemePresetOption[] = [
  {
    id: "darkroom",
    label: "암실 라임",
    description: "검은 작업대와 선명한 라임",
    color: "#d7ff43",
  },
  {
    id: "ivory",
    label: "아이보리 오렌지",
    description: "밝은 종이와 따뜻한 오렌지",
    color: "#ed5b18",
  },
  {
    id: "cobalt",
    label: "코발트 블루",
    description: "짙은 네이비와 전기 블루",
    color: "#67a8ff",
  },
  {
    id: "ember",
    label: "엠버 레드",
    description: "갈색 암부와 붉은 주황",
    color: "#ff7548",
  },
];

export function mergeModelSuggestions(
  curated: string[],
  fetched: string[],
  current: string,
): string[] {
  return [
    ...new Set(
      [...curated, ...fetched, current]
        .map((model) => model.trim())
        .filter((model) => model.length > 0),
    ),
  ];
}
