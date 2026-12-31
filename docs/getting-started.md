# Getting Started

`@cosmkiwi/automation` splits cleanly into two MIT packages:

1. **`@cosmkiwi/automation-core`** — Zero-DOM TypeScript runtime (`lib: ["ES2022"]`) for Bun, Node.js, Browsers, Web Workers, and Cloudflare Workers.
2. **`@cosmkiwi/automation-svelte`** — Optional Svelte 5 UI kit (`<AutomationPanel>`, `<AutomationMarkdown>`, and namespaced storage).

---

## 1. Core Runtime (Bun / Node / Cloudflare Workers / Browser)

```bash
bun add @cosmkiwi/automation-core
```

Define deterministic JSON-Schema tools once and pass them to `runAutomationTurn()`:

```ts
import { runAutomationTurn, type AutomationTool } from "@cosmkiwi/automation-core";

const tools: AutomationTool[] = [
  {
    name: "lookup_catchment",
    description: "Fetch exact 72h rainfall metrics for a catchment.",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
      additionalProperties: false,
    },
    execute: async (args, { signal }) => {
      if (signal?.aborted) return { ok: false, summary: "aborted", output: null };
      const data = { name: args.name, rain72hMm: 142.5, unit: "mm" };
      return { ok: true, summary: `${data.name}: 142.5 mm`, output: data };
    },
  },
];

const res = await runAutomationTurn({
  provider: "openrouter",
  model: "meta/muse-glimmer-1.5",
  apiKey: process.env.OPENROUTER_API_KEY!,
  systemPrompt: "Never invent numbers. Always call lookup_catchment first.",
  prompt: "How much rain is forecast for Waitaki over the next 72h?",
  tools,
});

console.log({
  reply: res.reply,
  receipts: res.receipts.length,
  costUsd: res.costUsd,
  costSource: res.costSource,
  durationMs: res.durationMs,
});
```

### Cancellation with `AbortController`

Thread an `AbortController` into `runAutomationTurn({ abortController })`. Both the underlying `@tanstack/ai` `chat()` call and every active `tool.execute(args, { signal })` receive the abort signal. On abort, `runAutomationTurn` resolves cleanly with `{ cancelled: true, receipts, durationMs }` instead of throwing.

---

## 2. Svelte 5 UI (`<AutomationPanel>`)

```bash
bun add @cosmkiwi/automation-core @cosmkiwi/automation-svelte
```

```svelte
<script lang="ts">
  import type { AutomationTool } from "@cosmkiwi/automation-core";
  import { AutomationPanel } from "@cosmkiwi/automation-svelte";

  let { tools, webMcpActive = false, privateContext = false }: {
    tools: AutomationTool[];
    webMcpActive?: boolean;
    privateContext?: boolean;
  } = $props();
</script>

<AutomationPanel
  namespace="my-app"
  title="Ask Copilot"
  subtitle="BYO-LLM · Zero-Hallucination Tools"
  systemPrompt="Cite only numbers returned by tools."
  {tools}
  {webMcpActive}
  {privateContext}
  starterPrompts={[
    "Summarize the top 5 groups",
    "Explain any anomalies in the active filter",
  ]}
/>
```

### Storage Namespacing

Always pass a unique `namespace` (e.g. `"prism"`, `"kea"`, `"hansard"`). Storage keys are isolated as `${namespace}_byok_config_v1` (`sessionStorage`), `${namespace}_models_v1`, and `${namespace}_chats_v1` (`localStorage`), preventing collisions across apps hosted on the same origin.

### Theming

Override any CSS custom property on a parent container:
- `--automation-bg`
- `--automation-border`
- `--automation-text`
- `--automation-heading`
- `--automation-accent`
