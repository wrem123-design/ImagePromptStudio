import { describe, expect, it } from "vitest";

import { workbenchClipboardImageFiles } from "../src/shared/chatAttachments";

interface TestFile {
  size: number;
  type: string;
}

describe("prompt workbench clipboard images", () => {
  it("accepts pasted image files only while the prompt workbench is active", () => {
    const image: TestFile = { size: 128, type: "image/png" };
    const items = [
      {
        kind: "file",
        type: "image/png",
        getAsFile: () => image,
      },
    ];

    expect(workbenchClipboardImageFiles(true, items)).toEqual([image]);
    expect(workbenchClipboardImageFiles(false, items)).toEqual([]);
  });

  it("ignores clipboard text in the prompt workbench", () => {
    expect(
      workbenchClipboardImageFiles<TestFile>(true, [
        {
          kind: "string",
          type: "text/plain",
          getAsFile: () => null,
        },
      ]),
    ).toEqual([]);
  });
});
