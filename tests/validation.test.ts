import { describe, expect, it } from "vitest";

import {
  validateCerebrasAttachments,
  validateGenerationAttachments,
} from "../src/shared/validation";
import type { GenerationAttachment } from "../src/shared/types";

function attachment(
  overrides: Partial<GenerationAttachment> = {},
): GenerationAttachment {
  return {
    name: "reference.png",
    mimeType: "image/png",
    data: new Uint8Array([1, 2, 3]),
    ...overrides,
  };
}

describe("validateGenerationAttachments", () => {
  it("accepts one to four supported images", () => {
    expect(() =>
      validateGenerationAttachments([
        attachment(),
        attachment({ mimeType: "image/jpeg" }),
      ]),
    ).not.toThrow();
  });

  it("rejects empty or excessive attachment lists", () => {
    expect(() => validateGenerationAttachments([])).toThrow(
      "하나 이상 첨부",
    );
    expect(() =>
      validateGenerationAttachments(Array.from({ length: 5 }, () => attachment())),
    ).toThrow("최대 4장");
  });

  it("rejects unsupported or empty images", () => {
    expect(() =>
      validateGenerationAttachments([
        attachment({ mimeType: "image/svg+xml" }),
      ]),
    ).toThrow("지원하지 않는");
    expect(() =>
      validateGenerationAttachments([attachment({ data: new Uint8Array() })]),
    ).toThrow("비어 있습니다");
  });

  it("rejects an image larger than 20 MB", () => {
    expect(() =>
      validateGenerationAttachments([
        attachment({ data: new Uint8Array(20 * 1024 * 1024 + 1) }),
      ]),
    ).toThrow("20MB");
  });

  it("enforces Cerebras public-preview image formats and 10 MB total", () => {
    expect(() =>
      validateCerebrasAttachments([
        attachment({ data: new Uint8Array(6 * 1024 * 1024) }),
        attachment({
          name: "second.jpg",
          mimeType: "image/jpeg",
          data: new Uint8Array(4 * 1024 * 1024),
        }),
      ]),
    ).not.toThrow();
    expect(() =>
      validateCerebrasAttachments([
        attachment({ mimeType: "image/webp" }),
      ]),
    ).toThrow("PNG와 JPEG");
    expect(() =>
      validateCerebrasAttachments([
        attachment({ data: new Uint8Array(10 * 1024 * 1024 + 1) }),
      ]),
    ).toThrow("총 10MB");
  });
});
