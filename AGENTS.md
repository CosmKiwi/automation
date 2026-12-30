# AGENTS.md — `@cosmkiwi/automation`

## Architecture & Invariants
- **Zero-DOM Core:** `packages/core` MUST compile with `lib: ["ES2022"]` only — zero DOM, zero Svelte, zero `marked`.
- **Zero-Byte Initial Load:** Never add static top-level value imports of `@tanstack/ai*` or `marked` anywhere in `packages/core` or `packages/svelte`. Always use dynamic `await import(...)` inside runtime/lexer functions (verified by `svelte.test.ts`).
- **OpenRouter ZDR Wire Format:** `@tanstack/ai-openrouter` remaps camelCase `provider: { dataCollection: "deny", zdr: true }` in `defaultModelOptions` to wire `data_collection: "deny", zdr: true`. Never revert to `data_collection` in TS options.
- **Anti-Double-Billing:** Always preserve `thinkingIncludedInOutput` inference in `chunks.ts` and `pricing.ts` so OpenAI/OpenRouter folded reasoning tokens are never billed twice while Gemini separate `thoughtsTokenCount` is billed at the output rate.
- **No `{@html}`:** `AutomationMarkdown.svelte` MUST render `marked` tokens recursively with zero `{@html}` and strict `allowedSchemes` / safe `#anchor` filtering.

## Verification Gates
Run before considering any change complete:
```bash
bun test
bun run typecheck
```
