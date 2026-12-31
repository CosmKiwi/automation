# `@cosmkiwi/automation`

[![CI](https://github.com/CosmKiwi/automation/actions/workflows/ci.yml/badge.svg)](https://github.com/CosmKiwi/automation/actions/workflows/ci.yml)
[![npm core](https://img.shields.io/npm/v/%40cosmkiwi%2Fautomation-core?label=%40cosmkiwi%2Fautomation-core&color=0ea5e9)](https://www.npmjs.com/package/@cosmkiwi/automation-core)
[![npm svelte](https://img.shields.io/npm/v/%40cosmkiwi%2Fautomation-svelte?label=%40cosmkiwi%2Fautomation-svelte&color=f97316)](https://www.npmjs.com/package/@cosmkiwi/automation-svelte)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

> [!WARNING]
> **Experimental / Early Preview (`0.x`):** APIs may change before `1.0`. This is an independent community project built on `@tanstack/ai` and is not affiliated with or endorsed by TanStack.

A portable, provider-independent BYO-LLM automation runtime with a unified tool contract across in-process, MCP, and WebMCP execution, plus the unified CosmKiwi semantic schema — built on **`@tanstack/ai` 1.x**.

- **Zero Optional Dependency Overhead:** Provider SDKs (`@tanstack/ai-*`) and `marked` are strictly dynamically `import()`ed only when a user invokes a turn or hydrates saved chat history (0 bytes in the initial entry bundle).
- **Portable Zero-DOM Core:** `@cosmkiwi/automation-core` compiles with `lib: ["ES2022"]` — 100% DOM-free, designed to run across **Browsers**, **Web Workers**, **Bun CLIs**, **Node.js**, and **Cloudflare Workers**.
- **One Tool Contract → Three Surfaces:** Define `AutomationTool[]` once; execute **in-process**, expose **MCP-compatible tool definitions & call dispatch** (`toMcpToolDefinitions` / `handleMcpToolCall` — bring your own MCP server/transport), or register with browser-native **WebMCP** (`navigator.modelContext`) as progressive enhancement with automatic feature detection and graceful fallback.
- **Privacy & Grounding First:** BYOK keys stay in memory / `sessionStorage`, OpenRouter **Strict Privacy (ZDR)** routes with `provider: { dataCollection: "deny", zdr: true }`, and `localhost` connects directly to Ollama / LM Studio via `/v1/chat/completions`.

---

## Runtime Compatibility (`v0.1.0`)

| Environment | `v0.1.0` Status |
| :--- | :--- |
| **Browser** (Svelte 5 / Vite) | Dogfooded in production builds (`@cosmkiwi/prism`) |
| **Bun CLI / Server** | Dogfooded in production workflows (`@cosmkiwi/kea`) |
| **Node.js (ESM)** | Compiled `dist/*.js` + `.d.ts`, DOM-free (`lib: ["ES2022"]`) — verify independently |
| **Web Workers** | DOM-free (`lib: ["ES2022"]`) — verify independently |
| **Cloudflare Workers** | DOM-free (`lib: ["ES2022"]`) — verify independently |

---

## Packages

| Package | Install | Purpose |
| :--- | :--- | :--- |
| **`@cosmkiwi/automation-core`** | `bun add @cosmkiwi/automation-core` | Zero-DOM agent runtime, chunk reconstruction, anti-double-billing pricing + `costSource`, `pruneToolHistory()`, `verifyDraft()` 1-shot repair, WebMCP/MCP helpers, and `CosmSchemaField`. |
| **`@cosmkiwi/automation-svelte`** | `bun add @cosmkiwi/automation-svelte` | Optional Svelte 5 UI kit: `<AutomationPanel>`, XSS-safe `<AutomationMarkdown>` (zero `{@html}`), and namespaced browser storage. |

---

## Quickstart — Core (Bun / Node.js)

*(In browsers or Workers, pass `apiKey` from your app's BYOK input/storage instead of `process.env`.)*

```ts
import { runAutomationTurn, type AutomationTool } from "@cosmkiwi/automation-core";

const tools: AutomationTool[] = [
  {
    name: "get_kpi",
    description: "Return an exact engine-computed KPI value.",
    inputSchema: {
      type: "object",
      properties: { metric: { type: "string" } },
      required: ["metric"],
      additionalProperties: false,
    },
    execute: async (args) => ({
      ok: true,
      summary: `${String(args.metric)} = 63,059 km`,
      output: { metric: args.metric, value: 63_059, unit: "km" },
    }),
  },
];

const res = await runAutomationTurn({
  provider: "openrouter",
  model: "meta/muse-glimmer-1.5",
  apiKey: process.env.OPENROUTER_API_KEY!,
  privacy: { zdr: true },
  systemPrompt: "Cite only numbers returned by tools.",
  prompt: "What is the total pipe length?",
  tools,
  verifyDraft: (draft, receipts) =>
    receipts.length > 0 && !draft.includes("63,059")
      ? ["Draft must include the verified figure 63,059 km."]
      : [],
});

console.log(res.reply, res.costUsd, res.costSource);
```

## Quickstart — Svelte 5 UI (`<AutomationPanel>`)

```svelte
<script lang="ts">
  import type { AutomationTool } from "@cosmkiwi/automation-core";
  import { AutomationPanel } from "@cosmkiwi/automation-svelte";

  let { tools, isPrivateLocalFile = false }: { tools: AutomationTool[]; isPrivateLocalFile?: boolean } = $props();
</script>

<AutomationPanel
  namespace="my-app"
  title="Ask Copilot"
  subtitle="BYO-LLM · Deterministic Tools"
  systemPrompt="Answer concisely using only tool outputs."
  {tools}
  privateContext={isPrivateLocalFile}
/>
```

---

## Guarantees vs. Non-Guarantees

| Guarantees | Non-Guarantees |
| :--- | :--- |
| **0 bytes of `@tanstack/ai*` or `marked` on initial load** (verified by static import guard test & production bundle checks). | Does **not** host a server proxy or manage API keys server-side (BYOK stays client-side or in your CLI env). |
| **100% DOM-free core** (`@cosmkiwi/automation-core` compiles with `lib: ["ES2022"]`). | Does **not** replace provider-side rate limits or CORS settings (e.g. Ollama browser calls require `OLLAMA_ORIGINS`). |
| **Zero `{@html}` in `<AutomationMarkdown>`** — renders `marked` tokens recursively with strict `allowedSchemes` + safe `#anchor` filtering. | `verifyDraft()` provides **application-defined validation**, not a general guarantee of factual correctness. If 1-shot repair still fails, the repaired text (or original draft if repair is empty) is returned alongside `auditIssues[]` and `repaired?: boolean` so callers can inspect verification status explicitly. |
| **Anti-double-billing for reasoning tokens** (`thinkingIncludedInOutput` prevents double-counting folded OpenAI/OpenRouter reasoning tokens while billing separate Gemini `thoughtsTokenCount`). | Estimated costs (`costSource: "estimated"`) depend on catalog rates when a provider omits exact billing (`providerCostUsd`). |
| **OpenRouter ZDR wire fidelity** (`dataCollection: "deny", zdr: true` verified against `@tanstack/ai-openrouter`'s wire remap table). | ZDR enforcement depends on OpenRouter routing to ZDR-eligible upstream endpoints for the chosen model. |

---

## Documentation

- [Getting Started](docs/getting-started.md) — Core runtime + Svelte 5 `<AutomationPanel>` setup
- [Providers & Privacy](docs/providers-and-privacy.md) — OpenRouter ZDR, Localhost (Ollama / LM Studio + CORS), Gemini/OpenAI/Anthropic BYOK, `privateContext`
- [Tools, MCP & WebMCP](docs/tools-and-mcp.md) — One `AutomationTool[]` across in-process, MCP servers, and `navigator.modelContext`
- [Guardrails & Pricing](docs/guardrails-and-pricing.md) — `verifyDraft()` 1-shot repair, `pruneToolHistory()`, `thinkingTokens` anti-double-billing, `costSource`
- [Semantic Schema Contract](docs/semantic-schema.md) — `CosmSchemaField`, `normalizeCosmSchemaField()`, `formatSchemaForPrompt()`
- [Architecture](ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [llms.txt](llms.txt)

## Development

```bash
bun install
bun run build
bun test
bun run typecheck
bun run docs:llms
```

## License

MIT — CosmKiwi open-source engine room.
