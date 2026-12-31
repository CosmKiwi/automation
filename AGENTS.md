# AGENTS.md — `@cosmkiwi/automation`

## Architecture & Invariants
- **Zero-DOM Core:** `packages/core` MUST compile with `lib: ["ES2022"]` only — zero DOM, zero Svelte, zero `marked`.
- **Zero-Byte Initial Load:** Never add static top-level value imports of `@tanstack/ai*` or `marked` anywhere in `packages/core` or `packages/svelte`. Always use dynamic `await import(...)` inside runtime/lexer functions (verified by `svelte.test.ts` and `dist/` build output).
- **OpenRouter ZDR Wire Format:** `@tanstack/ai-openrouter` remaps camelCase `provider: { dataCollection: "deny", zdr: true }` in `defaultModelOptions` to wire `data_collection: "deny", zdr: true`. Never revert to `data_collection` in TS options.
- **Anti-Double-Billing & `costSource`:** Always preserve `thinkingIncludedInOutput` inference in `chunks.ts` and `pricing.ts` so OpenAI/OpenRouter folded reasoning tokens are never billed twice while Gemini separate `thoughtsTokenCount` is billed at the output rate. Always return explicit `costSource: "provider" | "estimated" | "unknown"` on `AutomationTurnResult`.
- **No `{@html}`:** `AutomationMarkdown.svelte` MUST render `marked` tokens recursively with zero `{@html}` and strict `allowedSchemes` / safe `#anchor` filtering.
- **Cross-Surface Tool Contract Compatibility:** Any change to `AutomationTool` MUST be tested across all three surfaces — in-process execution (`runAutomationTurn`), MCP helpers (`toMcpToolDefinitions` / `handleMcpToolCall`), and WebMCP registration (`registerWebMcpTools`).
- **Clean npm Tarballs:** Never publish `*.test.ts` files. Keep `files` whitelists strict in both `packages/core/package.json` and `packages/svelte/package.json`.

## Verification Gates
Run all gates in order before committing or tagging a release (`build` must run first so `packages/svelte` resolves `packages/core/dist/`):
```bash
bun run build
bun test
bun run typecheck
bun run docs:llms
(cd packages/core && npm pack --dry-run)
(cd packages/svelte && npm pack --dry-run)
```
