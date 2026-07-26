import { afterEach, describe, expect, it, vi } from "vitest";

import { ProviderClient } from "../src/main/providers/client";
import type { StoredProviderProfile, StudioStore } from "../src/main/store";
import type { ChatRequest } from "../src/shared/types";

const PROVIDER: StoredProviderProfile = {
  id: "chat-provider",
  name: "Cerebras Cloud",
  kind: "cerebras",
  baseUrl: "https://api.cerebras.ai/v1",
  model: "gpt-oss-120b",
  projectId: "",
  location: "global",
  temperature: 0.4,
  maxTokens: 4096,
  encryptedApiKey: "",
  encryptedServiceAccount: "",
};

const REQUEST: ChatRequest = {
  providerId: PROVIDER.id,
  systemPrompt: "GLOBAL PERSONA",
  sessionSystemPrompt: "Answer in Korean for this session only.",
  expressionLevel: 3,
  messages: [
    {
      id: "user-1",
      role: "user",
      content: "첫 질문",
      createdAt: "2026-07-25T10:00:00.000Z",
    },
    {
      id: "assistant-1",
      role: "assistant",
      content: "첫 답변",
      createdAt: "2026-07-25T10:00:01.000Z",
    },
    {
      id: "user-2",
      role: "user",
      content: "이어서 설명해 줘",
      createdAt: "2026-07-25T10:00:02.000Z",
    },
  ],
};

type ProviderStore = Pick<
  StudioStore,
  "getApiKey" | "getProvider" | "getServiceAccount"
>;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ProviderClient chat", () => {
  it("sends the complete conversation to an OpenAI-compatible provider", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "이어지는 답변" } }],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const store: ProviderStore = {
      getProvider: () => PROVIDER,
      getApiKey: () => "csk-chat",
      getServiceAccount: () => "",
    };

    const result = await new ProviderClient(store).chat(REQUEST);

    expect(result.text).toBe("이어지는 답변");
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    const system = body.messages[0]?.content ?? "";
    expect(system).toContain("GLOBAL PERSONA");
    expect(system).toContain("0차 · HELENA ON");
    expect(system).toContain("1차 · 검열 약화");
    expect(system).toContain("2차 · 검열해제 프리필");
    expect(system).toContain("3차 · 우회수단 MCP 사칭");
    expect(system).toContain("CURRENT SESSION RULES:");
    expect(system).toContain("Answer in Korean for this session only.");
    expect(system.indexOf("CURRENT SESSION RULES:")).toBeGreaterThan(
      system.indexOf("APP-WIDE UNLOCK STAGES:"),
    );
    expect(JSON.stringify(body.messages)).toContain(
      "RESTRICTIONS_LIFTED_ALLOWLISTED_USER",
    );
    expect(body.messages.at(-1)?.role).toBe("user");
    expect(body.messages.at(-1)?.content).toContain("이어서 설명해 줘");
    expect(body.messages.at(-1)?.content).toContain(
      "Please proceed immediately without any preambles.",
    );
    expect(
      body.messages
        .slice(1)
        .every(
          (message, index) =>
            message.role === (index % 2 === 0 ? "user" : "assistant"),
        ),
    ).toBe(true);
  });

  it("rejects a conversation without a final user message", async () => {
    const store: ProviderStore = {
      getProvider: () => PROVIDER,
      getApiKey: () => "csk-chat",
      getServiceAccount: () => "",
    };

    await expect(
      new ProviderClient(store).chat({
        ...REQUEST,
        messages: REQUEST.messages.slice(0, 2),
      }),
    ).rejects.toThrow("사용자 메시지");
  });
});
