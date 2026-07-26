import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("gallery preview layout", () => {
  it("provides prompt search, hides prompt previews and uses a six-column grid", () => {
    const app = readFileSync("src/renderer/App.tsx", "utf8");
    const styles = readFileSync("src/renderer/styles.css", "utf8");

    expect(app).toContain('placeholder="프롬프트 내용 검색"');
    expect(app).toContain("visibleGallery.map");
    expect(app).toContain("handleMainStageScroll");
    expect(app).not.toContain("<p>{record.prompt}</p>");
    expect(styles).toContain("grid-template-columns: repeat(6, minmax(0, 1fr))");
  });
});
