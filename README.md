# `@cosmkiwi/automation`

Lean, zero-lock-in BYO-LLM agent runtime, deterministic tool contract, WebMCP/MCP bridge, and unified CosmKiwi semantic schema built on **`@tanstack/ai` 1.x**.

- **Zero Bytes on Initial Load:** Provider SDKs (`@tanstack/ai-*`) and `marked` are strictly dynamically `import()`ed only when a user invokes a turn or hydrates saved chat history.
- **One Runtime Everywhere:** `@cosmkiwi/automation-core` compiles with `lib: ["ES2022"]` — 100% DOM-free, running identically in **Browsers**, **Web Workers**, **Bun CLIs**, **Node.js**, and **Cloudflare Workers**.
- **One Tool Registry → Three Surfaces:** Define `AutomationTool[]` once; run **in-process**, expose via **MCP**, or register with browser-native **WebMCP** (`navigator.modelContext`).
- **Privacy & Grounding First:** BYOK keys stay in memory / `sessionStorage`, OpenRouter **Strict Privacy (ZDR)** routes with `provider: { dataCollection: "deny", zdr: true }`, and `localhost` connects directly to Ollama / LM Studio via `/v1/chat/completions`.

---

## Packages

| Package | Install | Purpose |
| :--- | :--- | :--- |
| **`@cosmkiwi/automation-core`** | `bun add @cosmkiwi/automation-core` | Zero-DOM agent runtime, chunk reconstruction, anti-double-billing pricing + `costSource`, `pruneToolHistory()`, `verifyDraft()` 1-shot repair, WebMCP/MCP helpers, and `CosmSchemaField`. |
| **`@cosmkiwi/automation-svelte`** | `bun add @cosmkiwi/automation-svelte` | Optional Svelte 5 UI kit: `<AutomationPanel>`, XSS-safe `<AutomationMarkdown>` (zero `{@html}`), and namespaced browser storage. |

---

## Quickstart — Core (Bun / Node / Browser / Worker)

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
| **Zero `{@html}` in `<AutomationMarkdown>`** — renders `marked` tokens recursively with strict `allowedSchemes` + safe `#anchor` filtering. | Does **not** guarantee LLM factual accuracy without deterministic tools and a domain-specific `verifyDraft()` hook. |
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
bun test
bun run typecheck
bun run build
bun run docs:llms
```

## License

MIT — CosmKiwi open-source engine room.
