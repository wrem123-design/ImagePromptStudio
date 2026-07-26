import type { JsonObject, JsonValue } from "../json";

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseObject(value: JsonValue, context: string): JsonObject {
  if (!isObject(value)) {
    throw new Error(`${context} 응답 형식이 올바르지 않습니다.`);
  }
  return value;
}

function parseArray(value: JsonValue | undefined): JsonValue[] {
  return Array.isArray(value) ? value : [];
}

function parseText(value: JsonValue | undefined): string {
  return typeof value === "string" ? value : "";
}

function stripModelPrefix(model: string): string {
  return model.startsWith("models/") ? model.slice("models/".length) : model;
}

export function deriveOpenAiModelsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) {
    return `${trimmed.slice(0, -"/chat/completions".length)}/models`;
  }
  if (trimmed.endsWith("/responses")) {
    return `${trimmed.slice(0, -"/responses".length)}/models`;
  }
  return `${trimmed}/models`;
}

export function vertexApiHost(location: string): string {
  const normalized = location.trim().toLowerCase();
  return normalized === "global"
    ? "aiplatform.googleapis.com"
    : `${normalized}-aiplatform.googleapis.com`;
}

export function googleGenerationConfig(
  model: string,
  temperature: number,
  maxOutputTokens: number,
): JsonObject {
  const omitsSampling =
    model === "gemini-3.6-flash" || model === "gemini-3.5-flash-lite";
  return {
    ...(omitsSampling ? {} : { temperature }),
    maxOutputTokens,
  };
}

export function normalizeModelList(payload: JsonValue): string[] {
  const root = parseObject(payload, "모델 목록");
  const candidates = [...parseArray(root.data), ...parseArray(root.models)];
  const models = candidates
    .map((candidate) => {
      if (typeof candidate === "string") {
        return stripModelPrefix(candidate);
      }
      if (!isObject(candidate)) {
        return "";
      }
      return stripModelPrefix(
        parseText(candidate.id) || parseText(candidate.name),
      );
    })
    .filter((model) => model.length > 0);

  return [...new Set(models)].sort((left, right) => left.localeCompare(right));
}

export function extractOpenAiText(payload: JsonValue): string {
  const root = parseObject(payload, "OpenAI");
  const choice = parseArray(root.choices)[0];
  const choiceObject = parseObject(choice ?? null, "OpenAI choice");
  const message = parseObject(choiceObject.message ?? null, "OpenAI message");
  const content = parseText(message.content).trim();
  if (!content) {
    throw new Error("모델 응답에 텍스트가 없습니다.");
  }
  return content;
}

export function extractAnthropicText(payload: JsonValue): string {
  const root = parseObject(payload, "Anthropic");
  const text = parseArray(root.content)
    .filter(isObject)
    .filter((block) => parseText(block.type) === "text")
    .map((block) => parseText(block.text))
    .join("")
    .trim();
  if (!text) {
    throw new Error("모델 응답에 텍스트가 없습니다.");
  }
  return text;
}

export function extractGeminiText(payload: JsonValue): string {
  const root = parseObject(payload, "Gemini");
  const promptFeedback = isObject(root.promptFeedback)
    ? root.promptFeedback
    : undefined;
  const blockReason = parseText(promptFeedback?.blockReason).trim();
  if (blockReason) {
    throw new Error(
      `Vertex/Gemini 서버 안전 필터가 요청을 차단했습니다 (${blockReason}). 앱의 검열 해제 단계와 모델 서비스의 서버 필터는 별도로 동작합니다.`,
    );
  }

  const candidateValue = parseArray(root.candidates)[0];
  const candidate = isObject(candidateValue) ? candidateValue : undefined;
  const finishReason = parseText(candidate?.finishReason).trim();
  if (
    finishReason &&
    /SAFETY|BLOCK|PROHIBITED|RECITATION|IMAGE_SAFETY/i.test(finishReason)
  ) {
    throw new Error(
      `Vertex/Gemini가 서버 필터로 텍스트 없이 종료했습니다 (${finishReason}). 이미지나 요청 내용이 차단됐을 수 있습니다.`,
    );
  }

  const content = isObject(candidate?.content) ? candidate.content : undefined;
  const text = parseArray(content?.parts)
    .filter(isObject)
    .map((part) => parseText(part.text))
    .join("")
    .trim();
  if (!text) {
    throw new Error(
      finishReason
        ? `모델 응답에 텍스트가 없습니다 (종료 사유: ${finishReason}).`
        : "모델 응답에 텍스트가 없습니다.",
    );
  }
  return text;
}
