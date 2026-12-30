# `@cosmkiwi/automation` Architecture

## 1. Zero-DOM Core (`packages/core`)

Compiled with `lib: ["ES2022"]` (no `DOM`, no `marked`, no Svelte):
- **`runtime.ts`**: `resolveAdapter()` dynamically imports only the chosen `@tanstack/ai-*` adapter (`createOpenRouterText`, `createGeminiChat`, `createOpenaiChat`, `createAnthropicChat`, or `createOpenaiChatCompletions` for `localhost`). `runAutomationTurn()` threads `AbortController` end-to-end, records `AutomationToolReceipt[]`, and optionally runs `verifyDraft()` with 1-shot repair.
- **`chunks.ts`**: `extractFromChunks()` reconstructs `\n\n` paragraph breaks across `TEXT_MESSAGE_*` / `TOOL_CALL_*` / `STEP_*` boundaries, detects `hitMaxIterations`, and infers whether `thinkingTokens` are already folded into `outputTokens` (`inferThinkingIncludedInOutput`).
- **`pricing.ts`**: Unified catalog with UTC date-scheduled rates (`ScheduledModelRate`), exact `providerCostUsd` precedence, and double-billing protection for `thinkingTokens`.
- **`prune.ts`**: `pruneToolHistory()` and `compactPayload()` compact verbose prior-turn payloads (`> 4 KB`) while supporting domain-specific `summarize` hooks.
- **`webmcp.ts`**: `registerWebMcpTools()` feature-detects `navigator.modelContext` (`registerTool` / `provideContext`) alongside `toMcpToolDefinitions()` and `handleMcpToolCall()`.
- **`schema.ts`**: `CosmSchemaField` + `normalizeCosmSchemaField()` (accepts both canonical `camelCase` JSON and `kea`'s `snake_case` YAML keys) + `formatSchemaForPrompt()`.

## 2. Optional Svelte 5 UI Kit (`packages/svelte`)

- **`store.ts`**: `createAutomationStorage(namespace)` isolates `sessionStorage` BYOK config and `localStorage` model catalog / chat history per app (`${namespace}_*_v1`). `lexAutomationMarkdown()` dynamically imports `marked`.
- **`AutomationMarkdown.svelte`**: Recursive `marked` AST renderer with zero `{@html}`, `allowedSchemes` protocol allowlist (default `["http:", "https:"]`), safe `#anchor` links, and optional `onLinkClick`.
- **`AutomationPanel.svelte`**: Collapsible BYOK panel defaulting to `openrouter` + `meta/muse-glimmer-1.5`, with OpenRouter ZDR toggle, `localhost` Base URL + CORS hint, `privateContext` warning banner, live token/thinking/duration/`$` cost badges, audit verification indicators, collapsible tool receipts, and `Copy Q&A` / `Copy Full`.
