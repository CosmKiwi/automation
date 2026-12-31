# Tools, MCP & WebMCP

Define your deterministic tools **once** as `AutomationTool[]`, then expose them across three surfaces without duplicating schemas or execution logic:

1. **In-Process Agent Loop:** Pass `tools` straight to `runAutomationTurn()` or `<AutomationPanel>` (zero IPC overhead).
2. **MCP Server (Stdio / Streamable HTTP):** Use `toMcpToolDefinitions(tools)` and `handleMcpToolCall(tools, name, args, signal)`.
3. **Browser WebMCP (`navigator.modelContext`):** Call `registerWebMcpTools(tools)` so browser-native AI agents can inspect and drive your live page.

---

## 1. Defining `AutomationTool[]`

```ts
import type { AutomationTool } from "@cosmkiwi/automation-core";

export const myTools: AutomationTool[] = [
  {
    name: "query_summary",
    description: "Run a deterministic aggregation over the active dataset.",
    inputSchema: {
      type: "object",
      properties: {
        groupBy: { type: "string", description: "Dimension column name" },
        topN: { type: "number", description: "Max groups (default 10)" },
      },
      required: ["groupBy"],
      additionalProperties: false,
    },
    execute: async (args) => {
      const rows = runDeterministicQuery(String(args.groupBy), Number(args.topN ?? 10));
      return {
        ok: true,
        summary: `Returned ${rows.length} groups`,
        output: { rows },
      };
    },
  },
];
```

Every tool invocation records an `AutomationToolReceipt` (`id`, `tool`, `args`, `ok`, `summary`, `output`, `durationMs`) returned alongside the assistant reply so the UI can display **Receipt vs. Reasoning** transparently.

---

## 2. Exposing Over MCP

```ts
import { handleMcpToolCall, toMcpToolDefinitions } from "@cosmkiwi/automation-core";

// tools/list handler
const toolList = toMcpToolDefinitions(myTools);

// tools/call handler
const res = await handleMcpToolCall(myTools, request.params.name, request.params.arguments);
```

---

## 3. Registering Browser WebMCP (`navigator.modelContext`)

```ts
import { registerWebMcpTools } from "@cosmkiwi/automation-core";

const handle = registerWebMcpTools(myTools);
console.log("WebMCP active:", handle.active, "tools:", handle.count);

// Clean up on component destroy / unmount
handle.unregister();
```

`registerWebMcpTools()` feature-detects `navigator.modelContext`, supports both `registerTool`/`unregisterTool` and `provideContext`, and is a safe no-op in Bun CLIs, Cloudflare Workers, and browsers without WebMCP.
