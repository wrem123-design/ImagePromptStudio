import { describe, expect, it } from "vitest";

import { isChatRequest } from "../src/shared/chat";

const MESSAGE = {
  id: "message-1",
  role: "user",
  content: "이 이미지를 설명해 줘",
  createdAt: "2026-07-25T12:00:00.000Z",
} as const;

describe("CHAT image request validation", () => {
  it("accepts a supported non-empty image attachment", () => {
    expect(
      isChatRequest({
        providerId: "provider-1",
        messages: [MESSAGE],
        attachments: [
          {
            name: "image.png",
            mimeType: "image/png",
            data: new Uint8Array([1]),
          },
        ],
      }),
    ).toBe(true);
  });

  it("rejects empty, unsupported and oversized image attachments", () => {
    for (const attachment of [
      {
        name: "empty.png",
        mimeType: "image/png",
        data: new Uint8Array(),
      },
      {
        name: "notes.txt",
        mimeType: "text/plain",
        data: new Uint8Array([1]),
      },
      {
        name: "huge.png",
        mimeType: "image/png",
        data: new Uint8Array(20 * 1024 * 1024 + 1),
      },
    ]) {
      expect(
        isChatRequest({
          providerId: "provider-1",
          messages: [MESSAGE],
          attachments: [attachment],
        }),
      ).toBe(false);
    }
  });
});
