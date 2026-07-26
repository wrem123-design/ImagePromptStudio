import { describe, expect, it } from "vitest";

import {
  clipboardImageFiles,
  selectChatImageFiles,
} from "../src/shared/chatAttachments";

interface TestFile {
  name: string;
  size: number;
  type: string;
}

function image(
  name: string,
  type = "image/png",
  size = 1024,
): TestFile {
  return { name, size, type };
}

describe("CHAT image attachment selection", () => {
  it("accepts supported images up to the remaining four-image capacity", () => {
    const result = selectChatImageFiles(
      [
        image("one.png"),
        image("two.jpg", "image/jpeg"),
        image("three.webp", "image/webp"),
      ],
      2,
    );

    expect(result.accepted.map((file) => file.name)).toEqual([
      "one.png",
      "two.jpg",
    ]);
    expect(result.rejected).toBe(true);
  });

  it("rejects unsupported and oversized clipboard files", () => {
    const result = selectChatImageFiles(
      [
        image("notes.txt", "text/plain"),
        image("huge.png", "image/png", 20 * 1024 * 1024 + 1),
      ],
      0,
    );

    expect(result.accepted).toEqual([]);
    expect(result.rejected).toBe(true);
  });

  it("extracts image files from clipboard items", () => {
    const pasted = image("clipboard.png");
    const files = clipboardImageFiles<TestFile>([
      {
        kind: "string",
        type: "text/plain",
        getAsFile: () => null,
      },
      {
        kind: "file",
        type: "image/png",
        getAsFile: () => pasted,
      },
    ]);

    expect(files).toEqual([pasted]);
  });
});
