# Changelog

All notable changes to `@cosmkiwi/automation` are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2027-01-01

### Added
- **`@cosmkiwi/automation-core`:**
  - Zero-DOM (`lib: ["ES2022"]`) BYO-LLM runtime (`runAutomationTurn()`, `resolveAdapter()`) over `@tanstack/ai` 1.x with strict dynamic `import()` for 0 bytes on initial load.
  - 5 providers: OpenRouter (with verified camelCase `dataCollection: "deny", zdr: true` ZDR routing), Gemini, OpenAI, Anthropic, and `localhost` (Ollama / LM Studio via `createOpenaiChatCompletions` on `/v1/chat/completions`).
  - `extractFromChunks()` paragraph reconstruction, `hitMaxIterations` detection, and `thinkingIncludedInOutput` anti-double-billing guard.
  - Unified pricing catalog with UTC date-scheduled rates, `computeTurnCost()` returning explicit `costSource: "provider" | "estimated" | "unknown"`, and `costUsd` / `costSource` on `AutomationTurnResult`.
  - `pruneToolHistory()` and `compactPayload()` for >4 KB multi-turn compaction.
  - Optional `verifyDraft()` post-synthesis audit hook with 1-shot clean-slate repair and combined token accounting.
  - `roleConfig` (`temperature` via `modelOptions.temperature`, `thinkingLevel` via normalized `reasoning`).
  - `registerWebMcpTools()`, `toMcpToolDefinitions()`, and `handleMcpToolCall()` sharing one `AutomationTool[]` registry across in-process, MCP, and browser WebMCP.
  - Unified CosmKiwi Semantic Schema contract (`CosmSchemaField`, `normalizeCosmSchemaField()`, `formatSchemaForPrompt()`).
- **`@cosmkiwi/automation-svelte`:**
  - `<AutomationPanel>` defaulting to `openrouter` + `meta/muse-glimmer-1.5`, with OpenRouter ZDR toggle, `localhost` Base URL + CORS hint, `privateContext` warning banner, live token/thinking/duration/`$` cost badges, audit badges, collapsible tool receipts, namespaced `localStorage`/`sessionStorage` persistence, and `Copy Q&A` / `Copy Full`.
  - `<AutomationMarkdown>` recursive `marked` AST renderer with zero `{@html}`, `allowedSchemes` protocol allowlist, safe `#anchor` links, and `onLinkClick`.
- **Docs, Release & CI:**
  - Full `docs/` suite, per-package npm `README.md`s, `scripts/generate-llms.ts` (`llms.txt`), CI workflow, and npm OIDC Trusted Publishing `release.yml`.
