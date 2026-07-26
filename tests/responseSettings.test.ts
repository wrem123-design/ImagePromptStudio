import { describe, expect, it } from "vitest";

import { normalizeResponseSettings } from "../src/shared/responseSettings";

describe("response setting migration", () => {
  it("keeps the default prompt-only OOC combination", () => {
    expect(normalizeResponseSettings("super-ooc", undefined)).toEqual({
      responseMode: "super-ooc",
      analysisMode: false,
    });
  });

  it("migrates the removed natural mode to HELENA mode", () => {
    expect(normalizeResponseSettings("natural", undefined)).toEqual({
      responseMode: "helena",
      analysisMode: false,
    });
  });

  it("migrates the former structured mode to analysis mode", () => {
    expect(normalizeResponseSettings("structured", undefined)).toEqual({
      responseMode: "super-ooc",
      analysisMode: true,
    });
  });

  it("preserves independent current settings", () => {
    expect(normalizeResponseSettings("helena", true)).toEqual({
      responseMode: "helena",
      analysisMode: true,
    });
  });
});
