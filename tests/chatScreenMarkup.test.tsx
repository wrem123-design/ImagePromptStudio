import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ChatScreen } from "../src/renderer/ChatScreen";

describe("CHAT screen controls", () => {
  it("renders CHAT settings and an accessible image attachment picker", () => {
    const markup = renderToStaticMarkup(
      <ChatScreen
        expressionLevel={1}
        systemPrompt="You are a helpful assistant."
        onOpenProviders={() => undefined}
        onSaveSystemPrompt={async () => undefined}
      />,
    );

    expect(markup).toContain("CHAT 설정");
    expect(markup).toContain('aria-label="이미지 첨부"');
    expect(markup).toContain('type="file"');
    expect(markup).toContain(
      'accept="image/png,image/jpeg,image/webp,image/gif"',
    );
    expect(markup).toContain("Ctrl+V 이미지 붙여넣기");
  });
});
