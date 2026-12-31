# `@cosmkiwi/automation-svelte`

Optional zero-initial-load Svelte 5 UI kit for [`@cosmkiwi/automation-core`](https://www.npmjs.com/package/@cosmkiwi/automation-core).

- **`<AutomationPanel>`:** Collapsible BYOK panel defaulting to `openrouter` + `meta/muse-glimmer-1.5`, with OpenRouter **Strict Privacy (ZDR)** toggle, `localhost` (Ollama / LM Studio) Base URL + CORS hint, `privateContext` warning banner, clickable starter prompts, live token / thinking / duration / `$` cost badges, collapsible deterministic tool receipts, namespaced `localStorage` chat history, and `Copy Q&A` / `Copy Full`.
- **`<AutomationMarkdown>`:** Lazy `marked.lexer()` → recursive Svelte 5 AST renderer with **zero `{@html}`**, strict `allowedSchemes` (`http:`, `https:`) + safe `#anchor` filtering, and optional `onLinkClick` handler.
- **Zero Bytes on Initial Load:** `marked` and `@tanstack/ai*` are never imported at top level.

## Install

```bash
bun add @cosmkiwi/automation-core @cosmkiwi/automation-svelte
```

## Usage

```svelte
<script lang="ts">
  import type { AutomationTool } from "@cosmkiwi/automation-core";
  import { AutomationPanel } from "@cosmkiwi/automation-svelte";

  let { tools }: { tools: AutomationTool[] } = $props();
</script>

<AutomationPanel
  namespace="prism"
  title="Ask Prism"
  subtitle="BYO-LLM · Deterministic Tools"
  systemPrompt="Cite only numbers returned by tools."
  {tools}
/>
```

## Docs & Source

Full documentation and theming CSS custom properties (`--automation-*`) live at [github.com/CosmKiwi/automation](https://github.com/CosmKiwi/automation).

## License

MIT
