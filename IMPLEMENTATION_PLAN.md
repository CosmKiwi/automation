# `@cosmkiwi/automation` — Initial Implementation Plan (`v0.1.0`)

**Status:** Draft for Peer Review  
**Target Repo:** `C:\Dev\automation` (MIT Open Source, Bun workspace)  
**Source Inputs:**
- Founding Spec: `C:\Dev\plans\cosmkiwi-automation.md`
- Sprint Sequencing: `C:\Dev\plans\short-term-execution-plan.md` (Sprint 3.5)
- Consumer / Liability Thesis: `C:\Dev\plans\mcp-consumer-thesis.md`
- Reference Implementation (Runtime + UI + WebMCP): `C:\Dev\prism\packages\svelte\src\copilot-*.ts`, `PrismCopilot.svelte`, `PrismMarkdown.svelte`, `packages/app/src/lib/webmcp.ts`, `packages/core/src/tools.ts`
- Reference Implementation (Forensic Guardrails + Pricing): `C:\Dev\nz-hansard\agent.ts`, `pricing.ts`
- Reference Schema Template: `C:\Dev\kea\configs\templates\01KRR35BV24E18XWQX0TMA2XJ0.yaml`

---

## 1. Objective & Scope Guardrails

Extract the proven BYO-LLM Copilot runtime, Svelte 5 UI, and WebMCP registration from `@cosmkiwi/prism` and merge them with the forensic guardrails from `nz-hansard` (`thinkingTokens` billing, `pruneToolHistory`, `verifyDraft` + 1-shot repair, role-split telemetry) into a lean, zero-lock-in library over `@tanstack/ai` 1.x.

### Hard Invariants
1. **Zero Bytes on Initial Load:** All `@tanstack/ai*` adapters and `marked` are strictly dynamic `import()`ed only when the user invokes a turn or hydrates a saved session. Zero static top-level imports of AI SDKs or Markdown lexers.
2. **100% DOM-Free Core:** `@cosmkiwi/automation-core` compiles with `lib: ["ES2022"]` (no `DOM` lib, no `marked`, no Svelte). Runs identically in Browsers, Web Workers, Bun CLIs (`kea`, `nz-hansard`), and Cloudflare Workers.
3. **One Tool Registry → Three Surfaces:** Define `AutomationTool[]` once; execute in-process (zero IPC), expose to MCP (`toMcpToolDefinitions` / `handleMcpToolCall`), and register with browser-native `WebMCP` (`registerWebMcpTools`).
4. **Receipt vs. Reasoning & Privacy First:** Deterministic tools own all math and retrieval; `verifyDraft` catches ungrounded claims; BYOK keys stay strictly in memory / `sessionStorage` with opt-in OpenRouter **Zero-Data-Retention (ZDR)** (`data_collection: "deny", zdr: true`) and `localhost` (Ollama / LM Studio) support.
5. **No Framework Bloat:** Target ~600–750 lines in `@cosmkiwi/automation-core` + 2 Svelte 5 components in `@cosmkiwi/automation-svelte`.

---

## 2. Monorepo Structure (`C:\Dev\automation`)

```text
automation/
├── packages/
│   ├── core/                         # @cosmkiwi/automation-core (zero DOM, zero marked)
│   │   ├── package.json
│   │   ├── tsconfig.json             # lib: ["ES2022"] — enforces DOM-free invariant
│   │   └── src/
│   │       ├── index.ts              # Public barrel exports
│   │       ├── types.ts              # Tools, receipts, usage, turn I/O, privacy, role telemetry
│   │       ├── chunks.ts             # extractFromChunks() + thinkingTokens + hitMaxIterations
│   │       ├── pricing.ts            # DEFAULT_MODEL_CATALOG + ScheduledPricing + cost/formatters
│   │       ├── prune.ts              # pruneToolHistory() payload & turn-window compaction
│   │       ├── runtime.ts            # resolveAdapter() + runAutomationTurn() + verifyDraft repair
│   │       ├── webmcp.ts             # registerWebMcpTools() + MCP JSON-Schema helpers
│   │       ├── schema.ts             # CosmSchemaField contract + snake_case/camelCase normalizer
│   │       └── *.test.ts             # 100% offline deterministic Bun unit tests
│   └── svelte/                       # @cosmkiwi/automation-svelte (Svelte 5 UI kit)
│       ├── package.json
│       ├── tsconfig.json             # lib: ["ES2022", "DOM", "DOM.Iterable"]
│       └── src/
│           ├── index.ts              # Public barrel exports
│           ├── store.ts              # Namespaced sessionStorage/localStorage + lazy lexAutomationMarkdown
│           ├── AutomationMarkdown.svelte  # Recursive marked AST renderer (zero {@html}, custom link hook)
│           └── AutomationPanel.svelte     # Collapsible BYOK + ZDR + localhost + receipts + history panel
├── .github/workflows/ci.yml          # bun test + bun run typecheck
├── package.json                      # Bun workspace root
├── tsconfig.json                     # Shared strict TS config
├── LICENSE                           # MIT
├── README.md
├── ARCHITECTURE.md
├── ROADMAP.md
└── AGENTS.md
```

> **Architectural refinement vs. Prism:** In Prism, `lexCopilotMarkdown()` lived in `copilot-runtime.ts` (inside `packages/svelte`). By moving the runtime to `packages/core` and keeping `lexAutomationMarkdown()` in `packages/svelte/src/store.ts`, `@cosmkiwi/automation-core` carries **zero** `marked` dependency for Bun CLIs and Cloudflare Workers.

---

## 3. `@cosmkiwi/automation-core` Detailed Design

### 3.1 `types.ts` — Core Contracts
- **`AutomationProviderId`:** `"openrouter" | "gemini" | "openai" | "anthropic" | "localhost"`
- **`AutomationToolJsonSchema` & `AutomationTool`:**
  ```ts
  export interface AutomationToolResult {
    ok: boolean;
    summary: string;
    output: unknown;
  }

  export interface AutomationTool<TArgs = Record<string, unknown>> {
    name: string;
    description: string;
    inputSchema: {
      type: "object";
      properties: Record<string, unknown>;
      required?: string[];
      additionalProperties?: boolean;
    };
    execute: (args: TArgs, ctx: { signal?: AbortSignal }) => Promise<AutomationToolResult> | AutomationToolResult;
  }
  ```
- **`AutomationToolReceipt`:** `{ id: string; tool: string; args: Record<string, unknown>; ok: boolean; summary: string; output: unknown; durationMs?: number }`
- **`AutomationTurnUsage`:**
  ```ts
  export interface AutomationTurnUsage {
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    totalTokens: number;
    providerCostUsd?: number;
  }
  ```
- **`AutomationPrivacyOptions`:** `{ zdr?: boolean }` (when `provider === "openrouter"` and `zdr === true`, passes `provider: { data_collection: "deny", zdr: true }`).
- **`AutomationRoleConfig`:** `{ role?: "tool" | "decision" | "synthesis" | string; temperature?: number; thinkingLevel?: "none" | "low" | "medium" | "high" }` — allows multi-phase callers (`nz-hansard`) to run distinct models/budgets per phase and aggregate `AutomationRoleTelemetry`.
- **`AutomationVerifyDraftFn`:** `(draft: string, receipts: AutomationToolReceipt[]) => string[] | Promise<string[]>`
- **`AutomationTurnInput` / `AutomationTurnOutput`:**
  - Input: `provider`, `model`, `apiKey`, `baseUrl?` (for `localhost`), `privacy?`, `systemPrompt` (or `systemPrompts`), `prompt`, `history`, `tools`, `threadId?`, `maxIterations?` (default `10`), `abortController?`, `prune?`, `verifyDraft?`, `maxRepairPasses?` (default `1` when `verifyDraft` is set), `roleConfig?`, `adapterFactory?` (DI hook for offline tests / custom adapters).
  - Output: `reply`, `receipts`, `usage`, `hitMaxIterations`, `durationMs`, `cancelled?`, `auditIssues?`, `repaired?`.

### 3.2 `chunks.ts` — Stream Reconstruction & Usage Extraction
- Extracted from `prism/packages/svelte/src/copilot-runtime.ts` (`extractFromChunks`).
- Preserves zero-regex `\n\n` paragraph breaks across `TEXT_MESSAGE_*`, `TOOL_CALL_*`, `STEP_*`, and `SUBAGENT_STARTED` boundaries.
- **Upgrade:** Extracts `thinkingTokens` from chunk usage metadata (`reasoningTokens`, `thinkingTokens`, `thoughtsTokenCount`, or nested `outputTokenDetails.reasoningTokens`), ensuring we never double-count when `totalTokens` already accounts for them.
- Accepts `maxIterations` as a parameter (removing the hardcoded `MAX_COPILOT_ITERATIONS = 10` coupling).

### 3.3 `pricing.ts` — Unified Pricing & Telemetry
- Merges `prism/copilot-store.ts` (`DEFAULT_MODEL_CATALOG`, `PROVIDER_LABELS`, `formatTokens`, `formatUsd`, `formatDuration`) with `nz-hansard/pricing.ts` (`ScheduledPricing` with UTC `effectiveFrom` / `effectiveUntil`).
- **`computeTurnCostUsd(usage, modelConfig, asOf?)`:**
  1. If `usage.providerCostUsd` is a finite positive number (e.g. OpenRouter exact billing), return it directly.
  2. Otherwise resolve active rate (checking optional `schedules[]` against `asOf ?? new Date()`), and bill `inputTokens` at `inputPer1M` and `outputTokens + thinkingTokens` at `outputPer1M`.
- Includes `localhost` provider defaults (`ollama/qwen3:8b`, `lm-studio/local`, etc., all `$0.00 / $0.00`, editable) and `gemini-decision-1` (`$0.10 / $0.00`) for triage pipelines.

### 3.4 `prune.ts` — Multi-Turn Payload Compaction
- Generalized from `nz-hansard/agent.ts` (`pruneHistory`).
- `pruneToolHistory(messages, options?)`:
  - `maxTurns` (default `10`): keeps the most recent N turns.
  - `maxPayloadChars` (default `4096`): compacts older messages/tool payloads larger than 4 KB.
  - Optional `summarize?: (payload: string, meta?: { role?: string; toolName?: string }) => string` hook so domain apps (`nz-hansard`, `prism`, `kea`) can preserve high-signal keys (`rowIndex`, `date`, `speaker`, `kpis`) while shedding bulk text.
  - Built-in default compactor: if valid JSON with an array (`records` / `results` / `rows` / `items`), emits `{ _status: "PRUNED", originalChars, count, sampleKeys }`; otherwise truncates with a `[PRUNED: X chars omitted]` marker.
- Also provides `compactToolOutput(output, maxChars)` for optional intra-turn receipt/repair-prompt bounding.

### 3.5 `runtime.ts` — Lazy Adapter Resolution, Execution & Audit Repair
- **`resolveAdapter(config)`:**
  - `openrouter`: dynamic `import("@tanstack/ai-openrouter")` → `createOpenRouterText(model, key, zrdOpts)`. When `privacy?.zdr` is true, attaches `provider: { data_collection: "deny", zdr: true }`.
  - `gemini`: dynamic `import("@tanstack/ai-gemini")` → `createGeminiChat(model, key)`.
  - `openai`: dynamic `import("@tanstack/ai-openai")` → `createOpenaiChat(model, key, browserOpts)`.
  - `anthropic`: dynamic `import("@tanstack/ai-anthropic")` → `createAnthropicChat(model, key, browserOpts)`.
  - `localhost`: dynamic `import("@tanstack/ai-openai")` → `createOpenaiChat(model, apiKey || "local", { baseURL: baseUrl || "http://localhost:11434/v1", dangerouslyAllowBrowser: true })`.
  - Browser detection (`typeof window !== "undefined"`) sets `dangerouslyAllowBrowser: true` only when running in a browser context.
- **`runAutomationTurn(input)`:**
  1. Threads `AbortController` into both `chat()` and every tool's `execute(args, { signal })` callback; returns `{ cancelled: true, receipts, durationMs, ... }` cleanly on abort.
  2. Records `AutomationToolReceipt` (including per-tool `durationMs`) for every tool invocation.
  3. Extracts reply text, usage (including `thinkingTokens`), and `hitMaxIterations` via `extractFromChunks()`.
  4. **Post-Synthesis Audit & 1-Shot Repair:** If `input.verifyDraft` is provided and `reply` is non-empty:
     - Calls `const issues = await input.verifyDraft(reply, receipts)`.
     - If `issues.length > 0` and `(input.maxRepairPasses ?? 1) > 0` and not aborted:
       - Runs a single clean-slate repair call (no tools, low thinking) with the original prompt, draft, audit issues, and compact tool receipts.
       - Accumulates repair token usage (`inputTokens`, `outputTokens`, `thinkingTokens`, `providerCostUsd`) into the turn's total `usage`.
       - Re-runs `verifyDraft` on the repaired draft; returns `{ reply: repairedText, repaired: true, auditIssues: remainingIssues }`.

### 3.6 `webmcp.ts` — Browser WebMCP & MCP Bridge
- **`registerWebMcpTools(tools, options?)`:** Generalized from `prism/packages/app/src/lib/webmcp.ts`. Safely feature-detects `globalThis.navigator?.modelContext`, supports both `registerTool`/`unregisterTool` and `provideContext`, and returns `{ active: boolean; count: number; unregister: () => void }`.
- **`toMcpToolDefinitions(tools)`:** Strips `execute` and returns JSON-serializable MCP `tools/list` descriptors (also used by `<AutomationPanel>`'s "Copy Tool / WebMCP Schema" button).
- **`handleMcpToolCall(tools, name, args, signal?)`:** Uniform dispatcher for Stdio / Streamable HTTP MCP servers.

### 3.7 `schema.ts` — Unified CosmKiwi Semantic Schema Contract
- Exports `CosmSchemaField` and `CosmSchemaDocument` matching Section 5 of `cosmkiwi-automation.md`:
  - `column`, `label?`, `type`, `unit?`, `description?`, `required?`, `role?`, `aliases?`, `additive?` (`"inclusive" | "exclusive" | "non_additive"`), `parentRef?`, `unitDetection?`, `transformHint?`, `mapFile?`, `lookupPath?`, `gate?`, `rules?`.
- Exports `normalizeCosmSchemaField(raw)` to cleanly accept **both** `camelCase` (`transformHint`, `mapFile`, `lookupPath`, `unitDetection.meterMax`, `parentRef`) and existing `kea` YAML `snake_case` (`transform_hint`, `map_file`, `lookup_path`, `unit_detection.meter_max`, `parent_ref`).
- Exports `formatSchemaForPrompt(fields)` to render a compact, LLM-friendly schema table (including `unit`, `role`, `additive`, and `description`) for `$0.002` models.

---

## 4. `@cosmkiwi/automation-svelte` Detailed Design

### 4.1 `store.ts`
- **`createAutomationStorage(namespace: string)`:**
  - Uses `${namespace}_byok_config_v1` (`sessionStorage`), `${namespace}_models_v1` (`localStorage`), and `${namespace}_chats_v1` (`localStorage`, capped at 40 sessions).
  - Prevents storage key collisions across CosmKiwi apps hosted under `cosm.kiwi/*`.
  - Persists `provider`, `model`, `apiKey`, `baseUrl` (for `localhost`), and `zdr` (for OpenRouter) in `sessionStorage` only when "Keep for tab session" is checked.
  - Strips transient `tokens` AST before persisting chat history to `localStorage`.
- **`lexAutomationMarkdown(text: string)`:** Strictly lazy `await import("marked")` (`gfm: true, breaks: false`).

### 4.2 `AutomationMarkdown.svelte`
- Lifted directly from `PrismMarkdown.svelte` (zero `{@html}`, zero DOMPurify, `http://` / `https://` protocol allowlist).
- **Additions:**
  - Optional `onLinkClick?: (href: string, text: string, event: MouseEvent) => void` prop (enables in-app navigation for internal references or custom link interception).
  - Optional `citationPattern?: RegExp` + `onCitationClick?: (match: string) => void` (or handled cleanly via Markdown links like `[Row #123](automation://row/123)` — let's confirm preferred pattern in Peer Review Gate #3).

### 4.3 `AutomationPanel.svelte`
- Generalized from `PrismCopilot.svelte` with zero Prism-specific imports.
- **Props:**
  - `namespace: string` (required — isolates storage keys)
  - `title?: string` (default `"Automation"`), `subtitle?: string`
  - `systemPrompt: string`
  - `tools: AutomationTool[]`
  - `verifyDraft?: AutomationVerifyDraftFn`
  - `starterPrompts?: string[]`
  - `privateContext?: boolean` (when `true`, displays a clear private-data notice advising **Strict Privacy (ZDR)** or **`localhost`** before sending prompts)
  - `defaultProvider?: AutomationProviderId` (default `"openrouter"`)
  - `defaultModel?: string` (default `"meta/muse-glimmer-1.5"`)
  - `webMcpActive?: boolean`
  - `onLinkClick?: (href: string, text: string, event: MouseEvent) => void`
- **UI Enhancements over `PrismCopilot.svelte`:**
  - **Strict Privacy (ZDR) toggle** when `provider === "openrouter"` (auto-enabled when `privateContext === true`).
  - **`localhost` provider option** with editable Base URL (`http://localhost:11434/v1` / `http://localhost:1234/v1`), no API key required, and a concise CORS hint if a browser fetch fails.
  - **Thinking tokens** shown in per-turn and session telemetry badges when `thinkingTokens > 0` (e.g., `1.2k in / 450 out (300 thinking) · $0.0014`).
  - **Audit status indicator** on assistant turns when `verifyDraft` triggered a repair (`Verified (repaired)`) or left unresolved warnings.
  - **CSS Custom Properties** (`--automation-bg`, `--automation-surface`, `--automation-border`, `--automation-text`, `--automation-accent`) defaulting to CosmKiwi's dark-slate palette.

---

## 5. Phased Implementation & Dogfooding Sequence

### Phase 1 — Bootstrap & Core (`@cosmkiwi/automation-core`)
1. Initialize Bun workspace (`package.json`, `tsconfig.json`, `LICENSE`, `.gitignore`, `README.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `AGENTS.md`).
2. Implement `types.ts`, `chunks.ts`, `pricing.ts`, `prune.ts`, `schema.ts`, `webmcp.ts`, `runtime.ts`, and `index.ts`.
3. Write comprehensive offline Bun unit tests (`bun test`):
   - `chunks.test.ts`: multi-step `\n\n` breaks, subagent routing, `hitMaxIterations`, `thinkingTokens` extraction, `providerCostUsd` precedence.
   - `pricing.test.ts`: date-scheduled pricing cutoffs (`2026-12-31` vs `2027-01-01`), `thinkingTokens` output-rate billing, `localhost` `$0`.
   - `prune.test.ts`: `> 4 KB` JSON/text compaction, custom `summarize` hook, turn windowing.
   - `runtime.test.ts`: mock adapter tool loop, `AbortController` mid-turn & mid-tool cancellation with partial receipts, `verifyDraft` 1-shot repair + combined usage accounting, OpenRouter ZDR option forwarding.
   - `webmcp.test.ts`: `registerTool` + cleanup, `provideContext` fallback, DOM-less no-op.
   - `schema.test.ts`: `CosmSchemaField` validation, `snake_case` ↔ `camelCase` normalization, `formatSchemaForPrompt()`.
4. Gate: `bun test` + `bun run typecheck` (confirming `packages/core` compiles with `lib: ["ES2022"]` only).

### Phase 2 — Svelte 5 UI Kit (`@cosmkiwi/automation-svelte`)
1. Implement `store.ts`, `AutomationMarkdown.svelte`, `AutomationPanel.svelte`, and `index.ts`.
2. Add `store.test.ts` (namespaced storage serialization, AST stripping, session formatting) and static import check verifying 0 top-level imports of `@tanstack/ai*` or `marked`.
3. Add `.github/workflows/ci.yml` running `bun test` and `bun run typecheck`.

### Phase 3 — Dogfood #1: Migrate `@cosmkiwi/prism`
1. Wire `C:\Dev\prism` onto `@cosmkiwi/automation-core` and `@cosmkiwi/automation-svelte`.
2. Replace `packages/svelte/src/copilot-runtime.ts`, `copilot-store.ts`, `PrismMarkdown.svelte`, and `packages/app/src/lib/webmcp.ts` with thin adapters over `@cosmkiwi/automation` (keeping `PrismCopilot.svelte` as a ~30-line wrapper passing Prism's `SYSTEM_PROMPT`, 4 `prism_*` tools, `privateContext` flag when local file is dropped, and starter prompts into `<AutomationPanel>`).
3. Run all 4 Prism gates: `bun test`, `bun run typecheck`, `bun run docs:llms`, `bun run build`.
4. Verify initial JS bundle size in `packages/app/dist` stays flat (`~69 kB` gzipped, zero AI SDK / `marked` bytes in main entry).

### Phase 4 — Follow-On Dogfooding (Per Sprint 3.5 / Post-v0.1.0)
- **Dogfood #2 (`kea`):** Adopt `CosmSchemaField` (`unit`, `description`, `aliases`, optional gravity/node/invert/condition fields) in `water_pipe` template and wire `runAutomationTurn()` for `$0.002`/council ArcGIS schema discovery, `codedValues` taxonomy mapping, and drift healing.
- **Dogfood #3 (`nz-hansard`):** Migrate `agent.ts` onto `@cosmkiwi/automation-core` (role-split `tool` / `decision` / `synthesis` + `findAuditIssues` via `verifyDraft`) and embed `<AutomationPanel>` in `apps/web`.

---

## 6. Peer Review Gates & Alignment Questions

Please review these 5 specific decisions before Phase 1 code starts:

1. **`CosmSchemaField` Casing (`camelCase` vs `snake_case`):**
   - `kea`'s existing YAML templates (`01KRR35BV24E18XWQX0TMA2XJ0.yaml`) use `snake_case` (`transform_hint`, `map_file`, `lookup_path`, `unit_detection.meter_max`), while `cosmkiwi-automation.md` specifies `camelCase` (`transformHint`, `mapFile`, `lookupPath`, `unitDetection.meterMax`).
   - **Proposed:** Canonical TypeScript/JSON interface uses `camelCase` (matching `schema_<hash>.json` and Prism), while `normalizeCosmSchemaField()` accepts both `snake_case` and `camelCase` on ingest so `kea` YAML templates remain 100% backwards-compatible.

2. **Provider Adapter Dependencies in `packages/core/package.json`:**
   - **Option A (Recommended for `v0.1.0`):** List `@tanstack/ai` and the 4 `@tanstack/ai-*` adapters as direct `dependencies` of `@cosmkiwi/automation-core` (still strictly dynamically `import()`ed so 0 bytes hit initial browser bundles, and zero extra setup for consumers).
   - **Option B:** Make the 4 `@tanstack/ai-*` adapters `optionalDependencies` / optional `peerDependencies` so Bun CLIs using only Gemini don't install Anthropic/OpenAI packages, at the cost of consumers having to install provider packages manually.

3. **Custom Citation / Entity Links in `<AutomationMarkdown>`:**
   - **Option A (Recommended):** Keep `<AutomationMarkdown>` pure Markdown by exposing `onLinkClick(href, text, event)` and allowing safe custom app schemes via an explicit allowlist prop (e.g. `allowedSchemes?: string[]`, defaulting to `["http:", "https:"]` — so `nz-hansard` can pass `["http:", "https:", "hansard:"]` or `#row-123` anchors). Zero regex hacks over text nodes.
   - **Option B:** Add a regex `citationPattern` prop that splits text tokens in `<AutomationMarkdown>`.

4. **Default Provider & Model in `<AutomationPanel>`:**
   - Prism currently defaults to `gemini` / `gemini-helium`; `cosmkiwi-automation.md` highlights fast/cheap OpenRouter workhorses (`meta/muse-glimmer-1.5`, `meta/muse-ember-1.1`).
   - **Proposed:** Default `<AutomationPanel>` to `defaultProvider = "openrouter"` and `defaultModel = "meta/muse-glimmer-1.5"`, while allowing any host app (like Prism) to override via props.

5. **Package Consumption During Sprint 3.5:**
   - Should we link `C:\Dev\prism` to `C:\Dev\automation` via local workspace/file paths first to complete Dogfood #1 end-to-end, then tag & publish `@cosmkiwi/automation-core@0.1.0` and `@cosmkiwi/automation-svelte@0.1.0` to npm before `kea` / `nz-hansard` adopt them?
