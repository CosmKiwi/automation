import type { AutomationTool, AutomationToolDescriptor, AutomationToolResult } from "./types.ts";

interface WebMcpToolRegistration {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

interface NavigatorModelContext {
  registerTool?: (tool: WebMcpToolRegistration) => void | (() => void);
  unregisterTool?: (name: string) => void;
  provideContext?: (ctx: { tools: WebMcpToolRegistration[] }) => void;
}

export interface WebMcpRegistrationHandle {
  active: boolean;
  count: number;
  unregister: () => void;
}

/**
 * Convert `AutomationTool[]` into JSON-serializable MCP `tools/list` descriptors.
 */
export function toMcpToolDefinitions(
  tools: readonly AutomationTool<any>[],
): AutomationToolDescriptor[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  }));
}

/**
 * Uniform tool dispatcher for MCP JSON-RPC servers (Stdio / Streamable HTTP)
 * sharing the exact same `AutomationTool[]` array as in-process and WebMCP surfaces.
 */
export async function handleMcpToolCall(
  tools: readonly AutomationTool<any>[],
  name: string,
  rawArgs: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<AutomationToolResult> {
  const tool = tools.find((t) => t.name === name);
  if (!tool) {
    return {
      ok: false,
      summary: `Unknown tool: ${name}`,
      output: { error: `Unknown tool: ${name}` },
    };
  }
  return await tool.execute(rawArgs, { signal });
}

/**
 * Feature-detect `navigator.modelContext` (WebMCP) and register `AutomationTool[]`
 * so browser-native AI agents can call the exact same deterministic tools.
 * Safe no-op in Bun CLIs, Cloudflare Workers, and browsers without WebMCP.
 */
export function registerWebMcpTools(
  tools: readonly AutomationTool<any>[],
  navigatorOverride?: { modelContext?: NavigatorModelContext },
): WebMcpRegistrationHandle {
  const nav =
    navigatorOverride ??
    ((globalThis as { navigator?: { modelContext?: NavigatorModelContext } }).navigator);
  const mc = nav?.modelContext;
  if (!mc) {
    return { active: false, count: 0, unregister: () => {} };
  }

  const cleanups: Array<() => void> = [];
  const registrations: WebMcpToolRegistration[] = tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema as unknown as Record<string, unknown>,
    async execute(args: Record<string, unknown>) {
      const res = await tool.execute(args ?? {}, {});
      return res.output;
    },
  }));

  try {
    if (typeof mc.registerTool === "function") {
      for (const reg of registrations) {
        const dispose = mc.registerTool(reg);
        if (typeof dispose === "function") cleanups.push(dispose);
      }
      return {
        active: true,
        count: registrations.length,
        unregister: () => {
          for (const fn of cleanups) fn();
          if (typeof mc.unregisterTool === "function") {
            for (const reg of registrations) mc.unregisterTool(reg.name);
          }
        },
      };
    }

    if (typeof mc.provideContext === "function") {
      mc.provideContext({ tools: registrations });
      return {
        active: true,
        count: registrations.length,
        unregister: () => {
          mc.provideContext?.({ tools: [] });
        },
      };
    }
  } catch {
    return { active: false, count: 0, unregister: () => {} };
  }

  return { active: false, count: 0, unregister: () => {} };
}
