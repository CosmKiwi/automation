# `@cosmkiwi/automation`

Lean, zero-lock-in BYO-LLM agent runtime, deterministic tool contract, WebMCP/MCP bridge, and unified CosmKiwi semantic schema over **`@tanstack/ai` 1.x**.

## Packages

| Package | Path | Responsibility |
| :--- | :--- | :--- |
| **`@cosmkiwi/automation-core`** | `packages/core` | 100% DOM-free (`lib: ["ES2022"]`) runtime: lazy `@tanstack/ai` adapters (OpenRouter + ZDR, Gemini, OpenAI, Anthropic, Localhost/Ollama), chunk reconstruction, anti-double-billing thinking-token pricing, `pruneToolHistory()`, `verifyDraft()` + 1-shot repair, `registerWebMcpTools()`, MCP helpers, and `CosmSchemaField`. |
| **`@cosmkiwi/automation-svelte`** | `packages/svelte` | Optional Svelte 5 UI kit (0 bytes initial load): `<AutomationPanel>`, `<AutomationMarkdown>` (zero `{@html}`), and namespaced BYOK/history storage. |

## Design Invariants

1. **Zero Bytes on Initial Load:** All `@tanstack/ai*` adapters and `marked` are strictly dynamically `import()`ed only when a user invokes a turn or hydrates saved chat history.
2. **One Runtime Everywhere:** `@cosmkiwi/automation-core` runs identically in Browsers, Web Workers, Bun CLIs, and Cloudflare Workers.
3. **One Tool Registry → Three Surfaces:** Define `AutomationTool[]` once; execute in-process, expose over MCP (`toMcpToolDefinitions` / `handleMcpToolCall`), or register with browser-native WebMCP (`registerWebMcpTools`).
4. **Privacy & Grounding First:** BYOK keys stay in memory / `sessionStorage`, OpenRouter **Strict Privacy (ZDR)** routes with `provider: { dataCollection: "deny", zdr: true }`, and `localhost` connects directly to Ollama / LM Studio via `/v1/chat/completions`.

## Quick Start

```bash
bun install
bun test
bun run typecheck
```

## License

MIT — CosmKiwi open-source engine room.
