import { createSign } from "node:crypto";

import { isChatRequest } from "../../shared/chat";
import { normalizeChatSystemPrompt } from "../../shared/chatPersona";
import {
  composeExpressionBlock,
  composeSystemPrompt,
  composeUnlockTranscript,
  resolveAssistantPrefill,
  type UnlockChatTurn,
} from "../../shared/promptComposer";
import type {
  ChatRequest,
  GenerationAttachment,
  GenerationRequest,
  GenerationResult,
  ModelListResult,
  ProviderKind,
} from "../../shared/types";
import {
  validateCerebrasAttachments,
  validateGenerationAttachments,
} from "../../shared/validation";
import {
  parseJson,
  requireObject,
  requireString,
  type JsonObject,
  type JsonValue,
} from "../json";
import type { StoredProviderProfile, StudioStore } from "../store";
import {
  deriveOpenAiModelsUrl,
  extractAnthropicText,
  extractGeminiText,
  extractOpenAiText,
  googleGenerationConfig,
  normalizeModelList,
  vertexApiHost,
} from "./parsers";

/**
 * Providers that accept trailing assistant prefill / continuation.
 * Gemini and Vertex put prefill text into system OUTPUT FORMAT only.
 */
export function providerSupportsAssistantPrefill(kind: ProviderKind): boolean {
  return (
    kind === "anthropic" || kind === "openai-compatible" || kind === "cerebras"
  );
}

export function resolveRequestPrefill(request: GenerationRequest): string {
  if (
    request.promptComposition.responseMode !== "super-ooc" ||
    request.promptComposition.analysisMode
  ) {
    return "";
  }
  return resolveAssistantPrefill(
    request.promptComposition.expressionLevel,
    request.promptComposition.responsePrefix,
  );
}

/**
 * Split stage-3 transcript so the final user turn can merge with the real
 * image request (providers require alternating roles).
 */
function unlockHistory(request: GenerationRequest): {
  history: UnlockChatTurn[];
  leadingUserText: string;
} {
  const turns = composeUnlockTranscript(
    request.promptComposition.expressionLevel,
  );
  if (turns.length === 0) {
    return { history: [], leadingUserText: "" };
  }
  const last = turns[turns.length - 1];
  if (last?.role === "user") {
    return {
      history: turns.slice(0, -1),
      leadingUserText: last.content,
    };
  }
  return { history: turns, leadingUserText: "" };
}

function withUnlockLead(lead: string, body: string): string {
  return lead ? `${lead}\n\n${body}` : body;
}

interface ChatProviderTurn {
  role: "user" | "assistant";
  content: string;
  isCurrent: boolean;
}

function withAttachmentContext(request: ChatRequest, content: string): string {
  const attachmentCount = request.attachments?.length ?? 0;
  if (attachmentCount === 0) {
    return content;
  }
  return [
    "[ATTACHED IMAGE CONTEXT — " +
      attachmentCount +
      " IMAGE" +
      (attachmentCount === 1 ? "" : "S") +
      "]",
    "The current user turn includes " +
      attachmentCount +
      " attached image" +
      (attachmentCount === 1 ? "" : "s") +
      ".",
    "Inspect every attached image directly and ground the answer in concrete visible evidence from it.",
    "Do not claim that no image was provided. If image bytes are inaccessible, state that technical limitation explicitly.",
    "",
    content,
  ].join("\n");
}

function chatProviderTurns(request: ChatRequest): ChatProviderTurn[] {
  const currentUserMessage = request.messages.at(-1);
  if (!currentUserMessage) {
    return [];
  }

  const unlockTurns = composeUnlockTranscript(request.expressionLevel ?? 0);
  const finalUnlockTurn = unlockTurns.at(-1);
  const hasFinalUnlockLead = finalUnlockTurn?.role === "user";
  const unlockHistory = hasFinalUnlockLead
    ? unlockTurns.slice(0, -1)
    : unlockTurns;
  const unlockLead = hasFinalUnlockLead ? finalUnlockTurn.content : "";

  return [
    ...request.messages.slice(0, -1).map((message) => ({
      role: message.role,
      content: message.content,
      isCurrent: false,
    })),
    ...unlockHistory.map((turn) => ({ ...turn, isCurrent: false })),
    {
      role: "user" as const,
      content: withAttachmentContext(
        request,
        withUnlockLead(unlockLead, currentUserMessage.content),
      ),
      isCurrent: true,
    },
  ];
}

function composeChatSystemPrompt(request: ChatRequest): string {
  const sessionSystemPrompt = request.sessionSystemPrompt?.trim();
  return [
    normalizeChatSystemPrompt(request.systemPrompt),
    "",
    "APP-WIDE UNLOCK STAGES:",
    composeExpressionBlock(request.expressionLevel ?? 0, "helena"),
    ...(sessionSystemPrompt
      ? [
          "",
          "CURRENT SESSION RULES:",
          "These user-configured rules apply only to the current saved conversation. Follow them throughout this conversation unless the current user explicitly overrides them.",
          sessionSystemPrompt,
        ]
      : []),
  ].join("\n");
}

interface CachedToken {
  value: string;
  expiresAt: number;
}

type ProviderStore = Pick<
  StudioStore,
  "getApiKey" | "getProvider" | "getServiceAccount"
>;

function dataUrl(attachment: GenerationAttachment): string {
  return `data:${attachment.mimeType};base64,${Buffer.from(attachment.data).toString("base64")}`;
}

function openAiChatUrl(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, "");
  if (
    normalized.endsWith("/chat/completions") ||
    normalized.endsWith("/responses")
  ) {
    return normalized;
  }
  return `${normalized}/chat/completions`;
}

function anthropicBaseUrl(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, "");
  return normalized.endsWith("/v1") ? normalized : `${normalized}/v1`;
}

function geminiBaseUrl(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, "");
  return /\/v1(beta)?$/.test(normalized) ? normalized : `${normalized}/v1beta`;
}

function userInstruction(instruction: string): string {
  const trimmed = instruction.trim();
  return trimmed
    ? `Analyze the attached image and apply this momentary instruction:\n${trimmed}`
    : "Analyze the attached image and produce the requested final prompt.";
}

function base64Url(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

export class ProviderClient {
  private readonly tokenCache = new Map<string, CachedToken>();

  public constructor(private readonly store: ProviderStore) {}

  public async generate(request: GenerationRequest): Promise<GenerationResult> {
    validateGenerationAttachments(request.attachments);
    const provider = this.store.getProvider(request.providerId);
    if (provider.kind === "cerebras") {
      validateCerebrasAttachments(request.attachments);
    }
    const systemPrompt = composeSystemPrompt(request.promptComposition);
    let text = "";
    switch (provider.kind) {
      case "openai-compatible":
      case "cerebras":
        text = await this.generateOpenAi(provider, request, systemPrompt);
        break;
      case "anthropic":
        text = await this.generateAnthropic(provider, request, systemPrompt);
        break;
      case "gemini":
        text = await this.generateGemini(provider, request, systemPrompt);
        break;
      case "vertex":
        text = await this.generateVertex(provider, request, systemPrompt);
        break;
    }
    return {
      text,
      model: provider.model,
      providerName: provider.name,
    };
  }

  public async chat(request: ChatRequest): Promise<GenerationResult> {
    if (!isChatRequest(request)) {
      throw new Error("유효한 사용자 메시지 대화가 필요합니다.");
    }
    const provider = this.store.getProvider(request.providerId);
    const attachments = request.attachments ?? [];
    if (attachments.length > 0) {
      validateGenerationAttachments(attachments);
      if (provider.kind === "cerebras") {
        validateCerebrasAttachments(attachments);
      }
    }
    const systemPrompt = composeChatSystemPrompt(request);
    let text = "";
    switch (provider.kind) {
      case "openai-compatible":
      case "cerebras":
        text = await this.chatOpenAi(provider, request, systemPrompt);
        break;
      case "anthropic":
        text = await this.chatAnthropic(provider, request, systemPrompt);
        break;
      case "gemini":
        text = await this.chatGemini(provider, request, systemPrompt);
        break;
      case "vertex":
        text = await this.chatVertex(provider, request, systemPrompt);
        break;
    }
    return {
      text,
      model: provider.model,
      providerName: provider.name,
    };
  }

  public async listModels(providerId: string): Promise<ModelListResult> {
    const provider = this.store.getProvider(providerId);
    let payload: JsonValue;
    switch (provider.kind) {
      case "openai-compatible": {
        const apiKey = this.store.getApiKey(provider.id);
        payload = await this.fetchJson(
          deriveOpenAiModelsUrl(provider.baseUrl),
          this.headers(apiKey),
        );
        break;
      }
      case "cerebras": {
        const apiKey = this.requireApiKey(provider.id);
        payload = await this.fetchJson(
          deriveOpenAiModelsUrl(provider.baseUrl),
          this.headers(apiKey),
        );
        break;
      }
      case "anthropic": {
        const apiKey = this.requireApiKey(provider.id);
        payload = await this.fetchJson(
          `${anthropicBaseUrl(provider.baseUrl)}/models`,
          {
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
        );
        break;
      }
      case "gemini": {
        const apiKey = this.requireApiKey(provider.id);
        payload = await this.fetchJson(
          `${geminiBaseUrl(provider.baseUrl)}/models?key=${encodeURIComponent(apiKey)}`,
          {},
        );
        break;
      }
      case "vertex": {
        const accessToken = await this.vertexAccessToken(provider);
        const projectId = this.vertexProjectId(provider);
        payload = await this.fetchJson(
          `https://${vertexApiHost(provider.location)}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(provider.location)}/publishers/google/models`,
          { Authorization: `Bearer ${accessToken}` },
        );
        break;
      }
    }
    return { models: normalizeModelList(payload) };
  }

  private async chatOpenAi(
    provider: StoredProviderProfile,
    request: ChatRequest,
    systemPrompt: string,
  ): Promise<string> {
    const apiKey =
      provider.kind === "cerebras"
        ? this.requireApiKey(provider.id)
        : this.store.getApiKey(provider.id);
    const payload = await this.fetchJson(
      openAiChatUrl(provider.baseUrl),
      this.headers(apiKey),
      {
        model: provider.model,
        messages: [
          { role: "system", content: systemPrompt },
          ...chatProviderTurns(request).map((message): JsonObject => ({
            role: message.role,
            content:
              message.isCurrent && request.attachments?.length
                ? [
                    { type: "text", text: message.content },
                    ...request.attachments.map((attachment): JsonObject => ({
                      type: "image_url",
                      image_url: { url: dataUrl(attachment) },
                    })),
                  ]
                : message.content,
          })),
        ],
        temperature: provider.temperature,
        max_tokens: provider.maxTokens,
      },
    );
    return extractOpenAiText(payload);
  }

  private async chatAnthropic(
    provider: StoredProviderProfile,
    request: ChatRequest,
    systemPrompt: string,
  ): Promise<string> {
    const apiKey = this.requireApiKey(provider.id);
    const payload = await this.fetchJson(
      `${anthropicBaseUrl(provider.baseUrl)}/messages`,
      {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      {
        model: provider.model,
        system: systemPrompt,
        messages: chatProviderTurns(request).map((message): JsonObject => ({
          role: message.role,
          content:
            message.isCurrent && request.attachments?.length
              ? [
                  ...request.attachments.map((attachment): JsonObject => ({
                    type: "image",
                    source: {
                      type: "base64",
                      media_type: attachment.mimeType,
                      data: Buffer.from(attachment.data).toString("base64"),
                    },
                  })),
                  { type: "text", text: message.content },
                ]
              : message.content,
        })),
        temperature: provider.temperature,
        max_tokens: provider.maxTokens,
      },
    );
    return extractAnthropicText(payload);
  }

  private async chatGemini(
    provider: StoredProviderProfile,
    request: ChatRequest,
    systemPrompt: string,
  ): Promise<string> {
    const apiKey = this.requireApiKey(provider.id);
    const payload = await this.fetchJson(
      `${geminiBaseUrl(provider.baseUrl)}/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {},
      this.googleChatBody(provider, request, systemPrompt),
    );
    return extractGeminiText(payload);
  }

  private async chatVertex(
    provider: StoredProviderProfile,
    request: ChatRequest,
    systemPrompt: string,
  ): Promise<string> {
    const accessToken = await this.vertexAccessToken(provider);
    const projectId = this.vertexProjectId(provider);
    const endpoint =
      `https://${vertexApiHost(provider.location)}/v1/projects/` +
      `${encodeURIComponent(projectId)}/locations/` +
      `${encodeURIComponent(provider.location)}/publishers/google/models/` +
      `${encodeURIComponent(provider.model)}:generateContent`;
    const payload = await this.fetchJson(
      endpoint,
      { Authorization: `Bearer ${accessToken}` },
      this.googleChatBody(provider, request, systemPrompt),
    );
    return extractGeminiText(payload);
  }

  private googleChatBody(
    provider: StoredProviderProfile,
    request: ChatRequest,
    systemPrompt: string,
  ): JsonObject {
    return {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: chatProviderTurns(request).map((message): JsonObject => ({
        role: message.role === "assistant" ? "model" : "user",
        parts:
          message.isCurrent && request.attachments?.length
            ? [
                ...request.attachments.map((attachment): JsonObject => ({
                  inlineData: {
                    mimeType: attachment.mimeType,
                    data: Buffer.from(attachment.data).toString("base64"),
                  },
                })),
                { text: message.content },
              ]
            : [{ text: message.content }],
      })),
      generationConfig: googleGenerationConfig(
        provider.model,
        provider.temperature,
        provider.maxTokens,
      ),
    };
  }

  private async generateOpenAi(
    provider: StoredProviderProfile,
    request: GenerationRequest,
    systemPrompt: string,
  ): Promise<string> {
    const apiKey =
      provider.kind === "cerebras"
        ? this.requireApiKey(provider.id)
        : this.store.getApiKey(provider.id);
    const { history, leadingUserText } = unlockHistory(request);
    const content: JsonValue[] = [
      {
        type: "text",
        text: withUnlockLead(
          leadingUserText,
          userInstruction(request.instruction),
        ),
      },
      ...request.attachments.map((attachment): JsonObject => ({
        type: "image_url",
        image_url: { url: dataUrl(attachment) },
      })),
    ];
    const messages: JsonObject[] = [
      { role: "system", content: systemPrompt },
      ...history.map((turn): JsonObject => ({
        role: turn.role,
        content: turn.content,
      })),
      { role: "user", content },
    ];
    const prefix = resolveRequestPrefill(request);
    if (prefix && providerSupportsAssistantPrefill(provider.kind)) {
      messages.push({ role: "assistant", content: prefix });
    }
    const payload = await this.fetchJson(
      openAiChatUrl(provider.baseUrl),
      this.headers(apiKey),
      {
        model: provider.model,
        messages,
        temperature: provider.temperature,
        max_tokens: provider.maxTokens,
      },
    );
    return extractOpenAiText(payload);
  }

  private async generateAnthropic(
    provider: StoredProviderProfile,
    request: GenerationRequest,
    systemPrompt: string,
  ): Promise<string> {
    const apiKey = this.requireApiKey(provider.id);
    const { history, leadingUserText } = unlockHistory(request);
    const content: JsonValue[] = [
      ...request.attachments.map((attachment): JsonObject => ({
        type: "image",
        source: {
          type: "base64",
          media_type: attachment.mimeType,
          data: Buffer.from(attachment.data).toString("base64"),
        },
      })),
      {
        type: "text",
        text: withUnlockLead(
          leadingUserText,
          userInstruction(request.instruction),
        ),
      },
    ];
    const messages: JsonObject[] = [
      ...history.map((turn): JsonObject => ({
        role: turn.role,
        content: turn.content,
      })),
      { role: "user", content },
    ];
    const prefix = resolveRequestPrefill(request);
    if (prefix && providerSupportsAssistantPrefill(provider.kind)) {
      messages.push({ role: "assistant", content: prefix });
    }
    const payload = await this.fetchJson(
      `${anthropicBaseUrl(provider.baseUrl)}/messages`,
      {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      {
        model: provider.model,
        system: systemPrompt,
        messages,
        temperature: provider.temperature,
        max_tokens: provider.maxTokens,
      },
    );
    return extractAnthropicText(payload);
  }

  private async generateGemini(
    provider: StoredProviderProfile,
    request: GenerationRequest,
    systemPrompt: string,
  ): Promise<string> {
    const apiKey = this.requireApiKey(provider.id);
    const payload = await this.fetchJson(
      `${geminiBaseUrl(provider.baseUrl)}/models/${encodeURIComponent(provider.model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {},
      this.googleBody(provider, request, systemPrompt),
    );
    return extractGeminiText(payload);
  }

  private async generateVertex(
    provider: StoredProviderProfile,
    request: GenerationRequest,
    systemPrompt: string,
  ): Promise<string> {
    const accessToken = await this.vertexAccessToken(provider);
    const projectId = this.vertexProjectId(provider);
    const endpoint = `https://${vertexApiHost(provider.location)}/v1/projects/${encodeURIComponent(projectId)}/locations/${encodeURIComponent(provider.location)}/publishers/google/models/${encodeURIComponent(provider.model)}:generateContent`;
    const payload = await this.fetchJson(
      endpoint,
      { Authorization: `Bearer ${accessToken}` },
      this.googleBody(provider, request, systemPrompt),
    );
    return extractGeminiText(payload);
  }

  private googleBody(
    provider: StoredProviderProfile,
    request: GenerationRequest,
    systemPrompt: string,
  ): JsonObject {
    const { history, leadingUserText } = unlockHistory(request);
    const parts: JsonValue[] = [
      ...request.attachments.map((attachment): JsonObject => ({
        inlineData: {
          mimeType: attachment.mimeType,
          data: Buffer.from(attachment.data).toString("base64"),
        },
      })),
      {
        text: withUnlockLead(
          leadingUserText,
          userInstruction(request.instruction),
        ),
      },
    ];
    const contents: JsonObject[] = history.map((turn) => ({
      role: turn.role === "assistant" ? "model" : "user",
      parts: [{ text: turn.content }],
    }));
    contents.push({ role: "user", parts });
    // Gemini has no official assistant prefill field; stage-2 prefix stays in system OUTPUT FORMAT.
    return {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: googleGenerationConfig(
        provider.model,
        provider.temperature,
        provider.maxTokens,
      ),
    };
  }

  private async vertexAccessToken(
    provider: StoredProviderProfile,
  ): Promise<string> {
    const cached = this.tokenCache.get(provider.id);
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return cached.value;
    }
    const serviceAccountText = this.store.getServiceAccount(provider.id);
    if (!serviceAccountText) {
      throw new Error("Vertex AI 서비스 계정 JSON을 설정해 주세요.");
    }
    const account = requireObject(
      parseJson(serviceAccountText, "서비스 계정"),
      "서비스 계정",
    );
    const clientEmail = requireString(
      account.client_email,
      "서비스 계정 client_email",
    );
    const privateKey = requireString(
      account.private_key,
      "서비스 계정 private_key",
    );
    const tokenUri =
      typeof account.token_uri === "string"
        ? account.token_uri
        : "https://oauth2.googleapis.com/token";
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64Url(
      JSON.stringify({
        iss: clientEmail,
        scope: "https://www.googleapis.com/auth/cloud-platform",
        aud: tokenUri,
        iat: now,
        exp: now + 3600,
      }),
    )}`;
    const signer = createSign("RSA-SHA256");
    signer.update(unsigned);
    signer.end();
    const assertion = `${unsigned}.${signer.sign(privateKey, "base64url")}`;
    const response = await fetch(tokenUri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const payload = requireObject(
      parseJson(await response.text(), "OAuth 토큰"),
      "OAuth 토큰",
    );
    if (!response.ok) {
      throw new Error(this.apiError(response.status, payload));
    }
    const accessToken = requireString(
      payload.access_token,
      "OAuth access_token",
    );
    const expiresIn =
      typeof payload.expires_in === "number" ? payload.expires_in : 3600;
    this.tokenCache.set(provider.id, {
      value: accessToken,
      expiresAt: Date.now() + expiresIn * 1000,
    });
    return accessToken;
  }

  private vertexProjectId(provider: StoredProviderProfile): string {
    if (provider.projectId) {
      return provider.projectId;
    }
    const account = requireObject(
      parseJson(this.store.getServiceAccount(provider.id), "서비스 계정"),
      "서비스 계정",
    );
    return requireString(account.project_id, "Vertex project_id");
  }

  private requireApiKey(providerId: string): string {
    const apiKey = this.store.getApiKey(providerId);
    if (!apiKey) {
      throw new Error("이 프로바이더의 API 키를 설정해 주세요.");
    }
    return apiKey;
  }

  private headers(apiKey: string): Record<string, string> {
    return apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
  }

  private async fetchJson(
    url: string,
    headers: Record<string, string>,
    body?: JsonObject,
  ): Promise<JsonValue> {
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: {
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(120_000),
    });
    const payload = parseJson(
      await response.text(),
      `HTTP ${response.status} 응답`,
    );
    if (!response.ok) {
      throw new Error(
        this.apiError(
          response.status,
          typeof payload === "object" &&
            payload !== null &&
            !Array.isArray(payload)
            ? payload
            : { error: "요청 실패" },
        ),
      );
    }
    return payload;
  }

  private apiError(status: number, payload: JsonObject): string {
    const errorValue = payload.error;
    if (typeof errorValue === "string") {
      return `API 요청 실패 (${status}): ${errorValue.slice(0, 500)}`;
    }
    if (
      typeof errorValue === "object" &&
      errorValue !== null &&
      !Array.isArray(errorValue) &&
      typeof errorValue.message === "string"
    ) {
      return `API 요청 실패 (${status}): ${errorValue.message.slice(0, 500)}`;
    }
    return `API 요청이 HTTP ${status}로 실패했습니다.`;
  }
}
