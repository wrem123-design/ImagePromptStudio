import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("CHAT composer height", () => {
  it("keeps the text input three times taller than the original single line", () => {
    const css = readFileSync("src/renderer/chat.css", "utf8");
    const rule = css.match(/\.chat-composer textarea\s*\{([^}]*)\}/)?.[1];

    expect(rule).toContain("min-height: 82px");
  });
});
