# `@cosmkiwi/automation` Roadmap

## `v0.1.0` — Core Extraction & Multi-Surface Dogfooding
- [x] Extract `@cosmkiwi/automation-core` (zero-DOM runtime, chunks, anti-double-billing pricing, `pruneToolHistory`, `verifyDraft` 1-shot repair, WebMCP/MCP helpers, `CosmSchemaField`).
- [x] Extract `@cosmkiwi/automation-svelte` (`<AutomationPanel>`, `<AutomationMarkdown>`, namespaced storage, ZDR & `localhost` UX).
- [x] Dogfood #1 (Browser): Migrate `@cosmkiwi/prism` onto `@cosmkiwi/automation` and verify 0 bytes of `@tanstack/ai*` and `marked` in the initial entry bundle.
- [x] Dogfood #2 (Bun CLI): Wire `@cosmkiwi/automation-core` + `CosmSchemaField` into `kea` for AI-assisted ArcGIS schema discovery and drift healing.
- [ ] Publish `@cosmkiwi/automation-core@0.1.0` and `@cosmkiwi/automation-svelte@0.1.0` to npm.

## `v0.2.0` — Forensic Pipelines & Consumer MCP
- [ ] Dogfood #3 (`nz-hansard`): Migrate `agent.ts` onto `@cosmkiwi/automation-core` (role-split `tool` / `decision` / `synthesis` + `findAuditIssues` via `verifyDraft`) and embed `<AutomationPanel>` in `apps/web`.
- [ ] Optional OpenRouter OAuth PKCE flow for zero-key-paste consumer UX (`cosm.kiwi/mcp/`).
- [ ] Optional streaming token callbacks (`onChunk` / `onReceipt`) for long-running CLI and browser turns.
