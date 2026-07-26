import { MAX_CHAT_SYSTEM_PROMPT_LENGTH } from "./chatPersona";
import {
  findTextSearchMatch,
  searchMatchExcerpt,
  type TextSearchMatch,
} from "./textSearch";
import type {
  ChatMessage,
  ChatRequest,
  ChatSession,
  GenerationAttachment,
} from "./types";
import { validateGenerationAttachments } from "./validation";

const DEFAULT_CHAT_TITLE = "새 대화";
export const CHAT_REQUEST_VERSION = 2;
export const MAX_CHAT_CONTEXT_MESSAGES = 79;
export const DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET = 16_000;
export const MAX_CHAT_CONTEXT_TOKEN_BUDGET = 128_000;
export const CHAT_CONTEXT_TOKEN_BUDGET_OPTIONS = [
  0, 4_000, 8_000, 16_000, 32_000, 64_000, 128_000,
] as const;
export const MAX_CHAT_MESSAGE_LENGTH = 20_000;
const CHAT_MESSAGE_TOKEN_OVERHEAD = 4;
const MAX_STORED_MESSAGES = 500;

function hasValidResponseContext(value: unknown, role: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (
    role !== "assistant" ||
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.attachmentCount === "number" &&
    Number.isInteger(candidate.attachmentCount) &&
    candidate.attachmentCount >= 0 &&
    candidate.attachmentCount <= 4 &&
    typeof candidate.sessionRuleCharacters === "number" &&
    Number.isInteger(candidate.sessionRuleCharacters) &&
    candidate.sessionRuleCharacters >= 0 &&
    candidate.sessionRuleCharacters <= MAX_CHAT_SYSTEM_PROMPT_LENGTH
  );
}

function isChatMessage(value: unknown): value is ChatMessage {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    (candidate.role === "user" || candidate.role === "assistant") &&
    typeof candidate.content === "string" &&
    candidate.content.trim().length > 0 &&
    candidate.content.length <= MAX_CHAT_MESSAGE_LENGTH &&
    typeof candidate.createdAt === "string" &&
    hasValidResponseContext(candidate.requestContext, candidate.role)
  );
}

export function isChatSession(value: unknown): value is ChatSession {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.createdAt === "string" &&
    typeof candidate.updatedAt === "string" &&
    (candidate.systemPrompt === undefined ||
      (typeof candidate.systemPrompt === "string" &&
        candidate.systemPrompt.length <= MAX_CHAT_SYSTEM_PROMPT_LENGTH)) &&
    (candidate.contextTokenBudget === undefined ||
      (typeof candidate.contextTokenBudget === "number" &&
        Number.isInteger(candidate.contextTokenBudget) &&
        candidate.contextTokenBudget >= 0 &&
        candidate.contextTokenBudget <= MAX_CHAT_CONTEXT_TOKEN_BUDGET)) &&
    Array.isArray(candidate.messages) &&
    candidate.messages.length <= MAX_STORED_MESSAGES &&
    candidate.messages.every(isChatMessage)
  );
}

function isChatAttachment(value: unknown): value is GenerationAttachment {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.name === "string" &&
    candidate.name.trim().length > 0 &&
    typeof candidate.mimeType === "string" &&
    candidate.data instanceof Uint8Array
  );
}

function hasValidChatAttachments(value: unknown): boolean {
  if (value === undefined) {
    return true;
  }
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every(isChatAttachment)
  ) {
    return false;
  }
  try {
    validateGenerationAttachments(value);
    return true;
  } catch {
    return false;
  }
}

export function isChatRequest(value: unknown): value is ChatRequest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.providerId !== "string" ||
    !candidate.providerId.trim() ||
    (candidate.expressionLevel !== undefined &&
      candidate.expressionLevel !== 0 &&
      candidate.expressionLevel !== 1 &&
      candidate.expressionLevel !== 2 &&
      candidate.expressionLevel !== 3) ||
    (candidate.systemPrompt !== undefined &&
      (typeof candidate.systemPrompt !== "string" ||
        !candidate.systemPrompt.trim() ||
        candidate.systemPrompt.length > MAX_CHAT_SYSTEM_PROMPT_LENGTH)) ||
    (candidate.sessionSystemPrompt !== undefined &&
      (typeof candidate.sessionSystemPrompt !== "string" ||
        !candidate.sessionSystemPrompt.trim() ||
        candidate.sessionSystemPrompt.length >
          MAX_CHAT_SYSTEM_PROMPT_LENGTH)) ||
    !Array.isArray(candidate.messages) ||
    !hasValidChatAttachments(candidate.attachments) ||
    candidate.messages.length === 0 ||
    candidate.messages.length > MAX_CHAT_CONTEXT_MESSAGES ||
    !candidate.messages.every(isChatMessage)
  ) {
    return false;
  }
  return (
    candidate.messages.at(-1)?.role === "user" &&
    candidate.messages.every(
      (message, index) =>
        message.role === (index % 2 === 0 ? "user" : "assistant"),
    )
  );
}

export function normalizeChatContextTokenBudget(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET;
  }
  return Math.min(
    MAX_CHAT_CONTEXT_TOKEN_BUDGET,
    Math.max(0, Math.round(value)),
  );
}

export function estimateChatMessageTokens(
  message: Pick<ChatMessage, "content">,
): number {
  const content = message.content.trim();
  if (!content) {
    return 0;
  }
  return (
    Math.ceil(new TextEncoder().encode(content).byteLength / 3) +
    CHAT_MESSAGE_TOKEN_OVERHEAD
  );
}

export function estimateChatMessagesTokens(
  messages: readonly Pick<ChatMessage, "content">[],
): number {
  return messages.reduce(
    (total, message) => total + estimateChatMessageTokens(message),
    0,
  );
}

/** Select recent complete turns for one session. The final user turn is always sent. */
export function selectChatContext(
  messages: readonly ChatMessage[],
  contextTokenBudget: unknown,
): ChatMessage[] {
  const currentUserMessage = messages.at(-1);
  if (!currentUserMessage || currentUserMessage.role !== "user") {
    return [];
  }

  const selected: ChatMessage[] = [currentUserMessage];
  const budget = normalizeChatContextTokenBudget(contextTokenBudget);
  let usedTokens = 0;

  for (let userIndex = messages.length - 3; userIndex >= 0; userIndex -= 2) {
    const userMessage = messages[userIndex];
    const assistantMessage = messages[userIndex + 1];
    if (
      !userMessage ||
      !assistantMessage ||
      userMessage.role !== "user" ||
      assistantMessage.role !== "assistant" ||
      selected.length + 2 > MAX_CHAT_CONTEXT_MESSAGES
    ) {
      break;
    }

    const pairTokens = estimateChatMessagesTokens([
      userMessage,
      assistantMessage,
    ]);
    if (usedTokens + pairTokens > budget) {
      break;
    }
    selected.unshift(userMessage, assistantMessage);
    usedTokens += pairTokens;
  }

  return selected;
}

const MAX_DERIVED_TITLE_LENGTH = 35;

export function deriveChatTitle(content: string): string {
  const normalized = content.trim().replace(/\s+/g, " ");
  if (normalized.length <= MAX_DERIVED_TITLE_LENGTH) {
    return normalized || DEFAULT_CHAT_TITLE;
  }
  return `${normalized.slice(0, MAX_DERIVED_TITLE_LENGTH - 1)}…`;
}

export type ChatSessionSearchMatch =
  | (TextSearchMatch & {
      kind: "title";
      excerpt: string;
    })
  | (TextSearchMatch & {
      kind: "message";
      excerpt: string;
      messageId: string;
      role: ChatMessage["role"];
    })
  | (TextSearchMatch & {
      kind: "rule";
      excerpt: string;
    });

export interface ChatSessionSearchResult {
  session: ChatSession;
  match: ChatSessionSearchMatch | null;
}

/** Finds conversations and preserves the first exact location for navigation. */
export function searchChatSessions(
  sessions: readonly ChatSession[],
  query: string,
): ChatSessionSearchResult[] {
  if (!query.trim()) {
    return sessions.map((session) => ({ session, match: null }));
  }

  const results: ChatSessionSearchResult[] = [];
  for (const session of sessions) {
    const titleMatch = findTextSearchMatch(session.title, query);
    if (titleMatch) {
      results.push({
        session,
        match: {
          ...titleMatch,
          kind: "title",
          excerpt: searchMatchExcerpt(session.title, titleMatch),
        },
      });
      continue;
    }

    let messageResult: ChatSessionSearchResult | null = null;
    for (const message of session.messages) {
      const messageMatch = findTextSearchMatch(message.content, query);
      if (messageMatch) {
        messageResult = {
          session,
          match: {
            ...messageMatch,
            kind: "message",
            excerpt: searchMatchExcerpt(message.content, messageMatch),
            messageId: message.id,
            role: message.role,
          },
        };
        break;
      }
    }
    if (messageResult) {
      results.push(messageResult);
      continue;
    }

    const rule = session.systemPrompt ?? "";
    const ruleMatch = findTextSearchMatch(rule, query);
    if (ruleMatch) {
      results.push({
        session,
        match: {
          ...ruleMatch,
          kind: "rule",
          excerpt: searchMatchExcerpt(rule, ruleMatch),
        },
      });
    }
  }
  return results;
}

/** Finds saved conversations by title, message content, or session-only rules. */
export function filterChatSessions(
  sessions: readonly ChatSession[],
  query: string,
): ChatSession[] {
  return searchChatSessions(sessions, query).map(({ session }) => session);
}

export function createChatSession(id: string, now: string): ChatSession {
  return {
    id,
    title: DEFAULT_CHAT_TITLE,
    createdAt: now,
    updatedAt: now,
    contextTokenBudget: DEFAULT_CHAT_CONTEXT_TOKEN_BUDGET,
    messages: [],
  };
}

export function touchChatSession(
  session: ChatSession,
  messages: ChatMessage[],
  now: string,
): ChatSession {
  const firstUserMessage = messages.find((message) => message.role === "user");
  return {
    ...session,
    title:
      session.title === DEFAULT_CHAT_TITLE && firstUserMessage
        ? deriveChatTitle(firstUserMessage.content)
        : session.title,
    updatedAt: now,
    messages,
  };
}
