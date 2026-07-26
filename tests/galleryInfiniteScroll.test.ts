import { describe, expect, it } from "vitest";

import { shouldLoadMoreGallery } from "../src/shared/galleryView";

describe("gallery infinite-scroll gate", () => {
  it("waits for real user scrolling before loading an intersecting sentinel", () => {
    expect(shouldLoadMoreGallery(true, true, false, true)).toBe(false);
    expect(shouldLoadMoreGallery(true, true, true, true)).toBe(true);
  });

  it("does not load outside the gallery, at the end, or off screen", () => {
    expect(shouldLoadMoreGallery(false, true, true, true)).toBe(false);
    expect(shouldLoadMoreGallery(true, false, true, true)).toBe(false);
    expect(shouldLoadMoreGallery(true, true, true, false)).toBe(false);
  });
});
