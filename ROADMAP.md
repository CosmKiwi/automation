# `@cosmkiwi/automaton` Roadmap

## `v0.1.0` — Core Extraction & Multi-Surface Dogfooding
- [x] Extract `@cosmkiwi/automaton-core` (zero-DOM runtime, chunks, anti-double-billing pricing, `pruneToolHistory`, `verifyDraft` 1-shot repair, WebMCP/MCP helpers, `CosmSchemaField`).
- [x] Extract `@cosmkiwi/automaton-svelte` (`<AutomatonPanel>`, `<AutomatonMarkdown>`, namespaced storage, ZDR & `localhost` UX).
- [ ] Dogfood #1 (Browser): Migrate `@cosmkiwi/prism` onto `@cosmkiwi/automaton` and verify flat initial bundle size (`~69 kB` gz).
- [ ] Dogfood #2 (Bun CLI): Wire `@cosmkiwi/automaton-core` + `CosmSchemaField` into `kea` for AI-assisted ArcGIS schema discovery and drift healing.
- [ ] Publish `@cosmkiwi/automaton-core@0.1.0` and `@cosmkiwi/automaton-svelte@0.1.0` to npm.

## `v0.2.0` — Forensic Pipelines & Consumer MCP
- [ ] Dogfood #3 (`nz-hansard`): Migrate `agent.ts` onto `@cosmkiwi/automaton-core` (role-split `tool` / `decision` / `synthesis` + `findAuditIssues` via `verifyDraft`) and embed `<AutomatonPanel>` in `apps/web`.
- [ ] Optional OpenRouter OAuth PKCE flow for zero-key-paste consumer UX (`cosm.kiwi/mcp/`).
- [ ] Optional streaming token callbacks (`onChunk` / `onReceipt`) for long-running CLI and browser turns.
