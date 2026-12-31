# `@cosmkiwi/automation-core`

Zero-DOM BYO-LLM agent runtime, deterministic tool contract, WebMCP/MCP bridge, and CosmKiwi semantic schema built over **`@tanstack/ai` 1.x**.

- **Zero Bytes on Initial Load:** All `@tanstack/ai*` adapters are strictly dynamically `import()`ed only when `runAutomationTurn()` or `resolveAdapter()` is called.
- **100% DOM-Free (`lib: ["ES2022"]`):** Runs identically in Browsers, Web Workers, Bun CLIs, Node.js, and Cloudflare Workers.
- **5 Providers Out of the Box:** OpenRouter (with verified camelCase `dataCollection: "deny", zdr: true` ZDR routing), Gemini, OpenAI, Anthropic, and `localhost` (Ollama / LM Studio via `/v1/chat/completions`).
- **Forensic Guardrails:** End-to-end `AbortController` cancellation, `pruneToolHistory()` payload compaction, optional `verifyDraft()` post-synthesis audit + 1-shot repair, anti-double-billing `thinkingTokens` pricing, and explicit `costSource: "provider" | "estimated" | "unknown"`.

## Install

```bash
bun add @cosmkiwi/automation-core
# or
npm install @cosmkiwi/automation-core
```

## Minimal Example

```ts
import { runAutomationTurn, type AutomationTool } from "@cosmkiwi/automation-core";

const tools: AutomationTool[] = [
  {
    name: "echo",
    description: "Echo a message deterministically.",
    inputSchema: {
      type: "object",
      properties: { msg: { type: "string" } },
      required: ["msg"],
      additionalProperties: false,
    },
    execute: (args) => ({ ok: true, summary: "echoed", output: args.msg }),
  },
];

const result = await runAutomationTurn({
  provider: "openrouter",
  model: "meta/muse-glimmer-1.5",
  apiKey: process.env.OPENROUTER_API_KEY!,
  privacy: { zdr: true },
  prompt: "Echo kia ora",
  tools,
});

console.log(result.reply, result.costUsd, result.costSource);
```

## Docs & Source

Full documentation, guides, and `llms.txt` live at [github.com/CosmKiwi/automation](https://github.com/CosmKiwi/automation).

## License

MIT
