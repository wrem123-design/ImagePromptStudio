import { afterEach, describe, expect, it, vi } from "vitest";

import { ProviderClient } from "../src/main/providers/client";
import type { StoredProviderProfile, StudioStore } from "../src/main/store";
import type { ChatRequest, ProviderKind } from "../src/shared/types";

type ProviderStore = Pick<
  StudioStore,
  "getApiKey" | "getProvider" | "getServiceAccount"
>;

const IMAGE = {
  name: "pasted.png",
  mimeType: "image/png",
  data: new Uint8Array([1, 2, 3]),
};

function provider(kind: ProviderKind): StoredProviderProfile {
  return {
    id: `${kind}-chat`,
    name: kind,
    kind,
    baseUrl:
      kind === "anthropic"
        ? "https://api.anthropic.com"
        : kind === "gemini"
          ? "https://generativelanguage.googleapis.com"
          : "https://example.com/v1",
    model: "vision-model",
    projectId: "",
    location: "global",
    temperature: 0.4,
    maxTokens: 4096,
    encryptedApiKey: "",
    encryptedServiceAccount: "",
  };
}

function request(providerId: string): ChatRequest {
  return {
    providerId,
    sessionSystemPrompt: "Always mention visible evidence from the image.",
    messages: [
      {
        id: "user-1",
        role: "user",
        content: "이 이미지를 설명해 줘",
        createdAt: "2026-07-25T12:00:00.000Z",
      },
    ],
    attachments: [IMAGE],
  };
}

function storeFor(profile: StoredProviderProfile): ProviderStore {
  return {
    getProvider: () => profile,
    getApiKey: () => "api-key",
    getServiceAccount: () => "",
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ProviderClient CHAT image payloads", () => {
  it("adds pasted images to the final OpenAI-compatible user turn", async () => {
    const profile = provider("openai-compatible");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ choices: [{ message: { content: "설명" } }] }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await new ProviderClient(storeFor(profile)).chat(request(profile.id));

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      messages: Array<{
        role: string;
        content: Array<{
          type: string;
          text?: string;
          image_url?: { url: string };
        }>;
      }>;
    };
    expect(body.messages.at(-1)?.content[0]?.text).toContain(
      "ATTACHED IMAGE CONTEXT",
    );
    expect(body.messages.at(-1)?.content[0]?.text).toContain(
      "이 이미지를 설명해 줘",
    );
    expect(body.messages.at(-1)?.content[1]).toEqual({
      type: "image_url",
      image_url: { url: "data:image/png;base64,AQID" },
    });
  });

  it("adds selected images to the final Anthropic user turn", async () => {
    const profile = provider("anthropic");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ content: [{ type: "text", text: "설명" }] }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await new ProviderClient(storeFor(profile)).chat(request(profile.id));

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      messages: Array<{
        role: string;
        content: Array<{
          type: string;
          text?: string;
          source?: { type: string; media_type: string; data: string };
        }>;
      }>;
    };
    expect(body.messages.at(-1)?.content[0]).toEqual({
      type: "image",
      source: {
        type: "base64",
        media_type: "image/png",
        data: "AQID",
      },
    });
    expect(body.messages.at(-1)?.content[1]?.text).toContain(
      "ATTACHED IMAGE CONTEXT",
    );
    expect(body.messages.at(-1)?.content[1]?.text).toContain(
      "이 이미지를 설명해 줘",
    );
  });

  it("adds selected images to the final Gemini user turn", async () => {
    const profile = provider("gemini");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "설명" }] } }],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await new ProviderClient(storeFor(profile)).chat(request(profile.id));

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{
        role: string;
        parts: Array<{ text?: string; inlineData?: unknown }>;
      }>;
    };
    expect(body.systemInstruction.parts[0]?.text).toContain(
      "Always mention visible evidence from the image.",
    );
    expect(body.contents.at(-1)?.parts[0]).toEqual({
      inlineData: {
        mimeType: "image/png",
        data: "AQID",
      },
    });
    expect(body.contents.at(-1)?.parts[1]?.text).toContain(
      "ATTACHED IMAGE CONTEXT",
    );
    expect(body.contents.at(-1)?.parts[1]?.text).toContain(
      "이 이미지를 설명해 줘",
    );
  });
});
