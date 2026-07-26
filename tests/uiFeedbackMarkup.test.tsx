import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { NOTICE_DISMISS_MS, ToastNotice } from "../src/renderer/ToastNotice";

describe("transient UI feedback", () => {
  it("renders accessible success and error notifications", () => {
    const success = renderToStaticMarkup(
      <ToastNotice
        notice={{ type: "success", text: "복사했습니다." }}
        onDismiss={vi.fn()}
      />,
    );
    const error = renderToStaticMarkup(
      <ToastNotice
        notice={{ type: "error", text: "복사하지 못했습니다." }}
        onDismiss={vi.fn()}
      />,
    );

    expect(NOTICE_DISMISS_MS).toBe(3_200);
    expect(success).toContain('role="status"');
    expect(success).toContain('aria-live="polite"');
    expect(success).toContain('aria-label="알림 닫기"');
    expect(error).toContain('role="alert"');
  });

  it("wires visible copy feedback into workbench, gallery and CHAT", () => {
    const app = readFileSync("src/renderer/App.tsx", "utf8");
    const chat = readFileSync("src/renderer/ChatScreen.tsx", "utf8");
    const styles = readFileSync("src/renderer/styles.css", "utf8");

    expect(app).toContain("<ToastNotice");
    expect(app).toContain('"result-copy"');
    expect(app).toContain('"record-copy-action"');
    expect(app).toContain('copiedTarget === "gallery-record"');
    expect(chat).toContain("copyChatMessage");
    expect(chat).toContain("<ToastNotice");
    expect(chat).toContain("copiedMessageId === message.id");
    expect(styles).toContain("z-index: 80");
    expect(styles).toContain("@keyframes notice-progress");
    expect(styles).toContain(".record-copy-action");
  });

  it("makes the gallery detail an accessible keyboard-dismissable dialog", () => {
    const app = readFileSync("src/renderer/App.tsx", "utf8");

    expect(app).toContain('role="dialog"');
    expect(app).toContain('aria-modal="true"');
    expect(app).toContain('aria-labelledby="record-detail-title"');
    expect(app).toContain('id="record-detail-title"');
    expect(app).toContain('event.key === "Escape"');
    expect(app).toContain('document.body.style.overflow = "hidden"');
  });
});
