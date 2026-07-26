import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("prompt workbench clipboard wiring", () => {
  it("registers a paste listener and advertises Ctrl+V in the workbench", () => {
    const source = readFileSync("src/renderer/App.tsx", "utf8");

    expect(source).toContain('window.addEventListener("paste", onPaste)');
    expect(source).toContain("workbenchClipboardImageFiles(");
    expect(source).toContain("PNG · JPG · WEBP · GIF · Ctrl+V");
  });
});
