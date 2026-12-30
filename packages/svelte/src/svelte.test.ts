import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  formatChatSessionText,
  lexAutomationMarkdown,
  serializeChatSessions,
  type AutomationChatSession,
} from "./store.ts";

describe("@cosmkiwi/automation-svelte store & lazy markdown", () => {
  test("lexAutomationMarkdown lazily parses GFM markdown into tokens", async () => {
    const tokens = await lexAutomationMarkdown("## Summary\n\n- **Total:** `42 km`");
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens[0]!.type).toBe("heading");
  });

  test("serializeChatSessions strips transient Markdown AST tokens", async () => {
    const tokens = await lexAutomationMarkdown("Hello **world**");
    const session: AutomationChatSession = {
      id: "s1",
      title: "Test Chat",
      createdAt: 1000,
      updatedAt: 2000,
      provider: "openrouter",
      model: "meta/muse-glimmer-1.5",
      turns: [
        { id: "u1", role: "user", content: "Hi" },
        {
          id: "a1",
          role: "assistant",
          model: "meta/muse-glimmer-1.5",
          content: "Hello **world**",
          tokens,
          durationMs: 1200,
          usage: {
            inputTokens: 100,
            outputTokens: 20,
            thinkingTokens: 50,
            totalTokens: 170,
            costUsd: 0.0005,
          },
        },
      ],
      totalInputTokens: 100,
      totalOutputTokens: 20,
      totalThinkingTokens: 50,
      totalCostUsd: 0.0005,
      totalDurationMs: 1200,
    };

    const stripped = serializeChatSessions([session]);
    expect(stripped[0]!.turns[1]!.tokens).toBeUndefined();

    const text = formatChatSessionText(session, "Ask Prism");
    expect(text).toContain("Ask Prism (meta/muse-glimmer-1.5)");
    expect(text).toContain("50 thinking");
    expect(text).toContain("$0.0005");
  });

  test("zero-byte initial load guard: no static value imports of @tanstack/ai* or marked", () => {
    const files = [
      join(import.meta.dir, "../../core/src/index.ts"),
      join(import.meta.dir, "../../core/src/runtime.ts"),
      join(import.meta.dir, "../../core/src/chunks.ts"),
      join(import.meta.dir, "../../core/src/pricing.ts"),
      join(import.meta.dir, "../../core/src/prune.ts"),
      join(import.meta.dir, "../../core/src/schema.ts"),
      join(import.meta.dir, "../../core/src/webmcp.ts"),
      join(import.meta.dir, "index.ts"),
      join(import.meta.dir, "store.ts"),
      join(import.meta.dir, "AutomationPanel.svelte"),
      join(import.meta.dir, "AutomationMarkdown.svelte"),
    ];

    const forbiddenStaticImport = /^\s*import\s+(?!type\b).*["'](@tanstack\/ai[^"']*|marked)["']/m;
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(forbiddenStaticImport.test(src)).toBe(false);
    }
  });
});
