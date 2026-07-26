import { afterEach, describe, expect, it, vi } from "vitest";

import { ProviderClient } from "../src/main/providers/client";
import type { StoredProviderProfile, StudioStore } from "../src/main/store";
import type { ChatRequest } from "../src/shared/types";

const PROVIDER: StoredProviderProfile = {
  id: "helena-provider",
  name: "OpenAI Compatible",
  kind: "openai-compatible",
  baseUrl: "https://example.com/v1",
  model: "chat-model",
  projectId: "",
  location: "global",
  temperature: 0.4,
  maxTokens: 4096,
  encryptedApiKey: "",
  encryptedServiceAccount: "",
};

type ProviderStore = Pick<
  StudioStore,
  "getApiKey" | "getProvider" | "getServiceAccount"
>;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ProviderClient custom chat persona", () => {
  it("uses the editable HELENA prompt as the system message", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "안녕, 주인님." } }],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const store: ProviderStore = {
      getProvider: () => PROVIDER,
      getApiKey: () => "sk-test",
      getServiceAccount: () => "",
    };
    const request = {
      providerId: PROVIDER.id,
      systemPrompt: "You are HELENA, a playful assistant.",
      messages: [
        {
          id: "message-1",
          role: "user",
          content: "안녕",
          createdAt: "2026-07-25T12:00:00.000Z",
        },
      ],
    } satisfies ChatRequest;

    await new ProviderClient(store).chat(request);

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.messages[0]?.role).toBe("system");
    expect(body.messages[0]?.content).toContain(
      "You are HELENA, a playful assistant.",
    );
    expect(body.messages[0]?.content).toContain("APP-WIDE UNLOCK STAGES:");
  });
});
