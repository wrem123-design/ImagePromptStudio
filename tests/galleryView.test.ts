import { describe, expect, it } from "vitest";

import {
  filterGalleryByPrompt,
  findPromptSearchMatch,
  GALLERY_PAGE_SIZE,
  nextGalleryVisibleCount,
  visibleGalleryRecords,
} from "../src/shared/galleryView";

interface TestRecord {
  id: string;
  instruction: string;
  prompt: string;
}

function record(id: string, prompt: string, instruction = ""): TestRecord {
  return { id, instruction, prompt };
}

describe("gallery search and progressive rendering", () => {
  it("returns the exact original-cased prompt segment for navigation", () => {
    expect(
      findPromptSearchMatch(
        "Opening text. Cinematic RED lighting near the end.",
        "  red LIGHTING ",
      ),
    ).toEqual({
      start: 24,
      end: 36,
      before: "Opening text. Cinematic ",
      matched: "RED lighting",
      after: " near the end.",
    });
    expect(findPromptSearchMatch("soft daylight", "missing")).toBeNull();
  });
  it("searches the full prompt case-insensitively and ignores other fields", () => {
    const records = [
      record("1", "Cinematic RED lighting"),
      record("2", "soft daylight", "red instruction"),
      record("3", "red velvet portrait"),
    ];

    expect(
      filterGalleryByPrompt(records, "  ReD  ").map(({ id }) => id),
    ).toEqual(["1", "3"]);
    expect(filterGalleryByPrompt(records, "")).toEqual(records);
  });

  it("shows only the first 24 matching records initially", () => {
    const records = Array.from({ length: 30 }, (_, index) =>
      record(String(index), `prompt ${index}`),
    );

    expect(GALLERY_PAGE_SIZE).toBe(24);
    expect(visibleGalleryRecords(records, GALLERY_PAGE_SIZE)).toHaveLength(24);
  });

  it("loads 24 more records at a time without exceeding the result count", () => {
    expect(nextGalleryVisibleCount(24, 70)).toBe(48);
    expect(nextGalleryVisibleCount(48, 70)).toBe(70);
    expect(nextGalleryVisibleCount(70, 70)).toBe(70);
  });
});
