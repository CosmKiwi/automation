import { describe, expect, test } from "bun:test";
import {
  DEFAULT_MODEL_CATALOG,
  compactPayload,
  computeTurnCost,
  computeTurnCostUsd,
  extractFromChunks,
  findModelConfig,
  formatDuration,
  formatSchemaForPrompt,
  formatTokens,
  formatUsd,
  handleMcpToolCall,
  normalizeCosmSchemaField,
  pruneToolHistory,
  registerWebMcpTools,
  resolveAdapter,
  resolveModelRate,
  runAutomationTurn,
  toMcpToolDefinitions,
  type AutomationTool,
} from "./index.ts";

describe("extractFromChunks", () => {
  test("inserts clean paragraph breaks across tool boundaries and detects hitMaxIterations", () => {
    const chunks = [
      { type: "STEP_STARTED" },
      { type: "TEXT_MESSAGE_CONTENT", delta: "Let me check the data." },
      { type: "TOOL_CALL_START" },
      { type: "TOOL_CALL_END" },
      { type: "STEP_FINISHED", usage: { inputTokens: 200, outputTokens: 50 } },
      { type: "STEP_STARTED" },
      { type: "TEXT_MESSAGE_CONTENT", delta: "Total length is 63,059 km." },
      {
        type: "RUN_FINISHED",
        finishReason: "stop",
        usage: { inputTokens: 500, outputTokens: 120, totalTokens: 620, cost: 0.0021 },
      },
    ];

    const res = extractFromChunks(chunks, 10);
    expect(res.text).toBe("Let me check the data.\n\nTotal length is 63,059 km.");
    expect(res.hitMaxIterations).toBe(false);
    expect(res.usage.inputTokens).toBe(500);
    expect(res.usage.outputTokens).toBe(120);
    expect(res.usage.providerCostUsd).toBe(0.0021);
  });

  test("detects hitMaxIterations when run finishes with tool_calls and no trailing text", () => {
    const chunks = [
      { type: "STEP_STARTED" },
      { type: "TOOL_CALL_START" },
      { type: "TOOL_CALL_END" },
      { type: "RUN_FINISHED", finishReason: "tool_calls" },
    ];
    const res = extractFromChunks(chunks, 10);
    expect(res.hitMaxIterations).toBe(true);
  });

  test("distinguishes separate Gemini thinkingTokens vs folded OpenAI/OpenRouter reasoningTokens", () => {
    // Case 1: Gemini — thoughtsTokenCount reported separately (total = input + output + thinking)
    const geminiChunks = [
      { type: "TEXT_MESSAGE_CONTENT", delta: "Answer" },
      {
        type: "RUN_FINISHED",
        usage: {
          promptTokenCount: 1000,
          candidatesTokenCount: 200,
          thoughtsTokenCount: 800,
          totalTokenCount: 2000,
        },
      },
    ];
    const gem = extractFromChunks(geminiChunks);
    expect(gem.usage.thinkingTokens).toBe(800);
    expect(gem.usage.thinkingIncludedInOutput).toBe(false);

    // Case 2: OpenAI / OpenRouter — reasoningTokens already inside outputTokens (total = input + output)
    const openAiChunks = [
      { type: "TEXT_MESSAGE_CONTENT", delta: "Answer" },
      {
        type: "RUN_FINISHED",
        usage: {
          inputTokens: 1000,
          outputTokens: 1000,
          completionTokensDetails: { reasoningTokens: 800 },
          totalTokens: 2000,
        },
      },
    ];
    const oai = extractFromChunks(openAiChunks);
    expect(oai.usage.thinkingTokens).toBe(800);
    expect(oai.usage.thinkingIncludedInOutput).toBe(true);
  });
});

describe("pricing & anti-double-billing", () => {
  test("prevents thinkingTokens double-billing when already folded into outputTokens", () => {
    const model = { id: "test-model", label: "Test", inputPer1M: 1.0, outputPer1M: 10.0 };

    // Gemini-style: thinking reported separately (total = 1M + 0.2M + 0.8M = 2M)
    const separateCost = computeTurnCostUsd(
      {
        inputTokens: 1_000_000,
        outputTokens: 200_000,
        thinkingTokens: 800_000,
        totalTokens: 2_000_000,
        thinkingIncludedInOutput: false,
      },
      model,
    );
    expect(separateCost).toBeCloseTo(11.0, 6); // $1 input + $10 (0.2M + 0.8M) output

    // OpenAI/OpenRouter-style: thinking already inside output (total = 1M + 1M = 2M)
    const foldedCost = computeTurnCostUsd(
      {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        thinkingTokens: 800_000,
        totalTokens: 2_000_000,
        thinkingIncludedInOutput: true,
      },
      model,
    );
    expect(foldedCost).toBeCloseTo(11.0, 6); // $1 input + $10 output (NOT $19!)

    // Also infers folded automatically when thinkingIncludedInOutput is omitted
    const inferredFoldedCost = computeTurnCostUsd(
      {
        inputTokens: 1_000_000,
        outputTokens: 1_000_000,
        thinkingTokens: 800_000,
        totalTokens: 2_000_000,
      },
      model,
    );
    expect(inferredFoldedCost).toBeCloseTo(11.0, 6);
  });

  test("applies date-scheduled pricing and providerCostUsd precedence", () => {
    const flash = findModelConfig("gemini-3.8-flash", DEFAULT_MODEL_CATALOG, "gemini");
    expect(flash).toBeDefined();

    const rate2026 = resolveModelRate(flash!, new Date("2026-12-31T00:00:00Z"));
    expect(rate2026).toEqual({ inputPer1M: 0.75, outputPer1M: 3.75 });

    const rate2027 = resolveModelRate(flash!, new Date("2027-01-01T00:00:00Z"));
    expect(rate2027).toEqual({ inputPer1M: 1.5, outputPer1M: 7.5 });

    const exactOverride = computeTurnCost(
      {
        inputTokens: 1000,
        outputTokens: 500,
        thinkingTokens: 0,
        totalTokens: 1500,
        providerCostUsd: 0.0042,
      },
      flash,
    );
    expect(exactOverride).toEqual({ costUsd: 0.0042, costSource: "provider" });

    const estimated = computeTurnCost(
      { inputTokens: 1_000_000, outputTokens: 0, thinkingTokens: 0, totalTokens: 1_000_000 },
      flash,
      new Date("2026-12-31T00:00:00Z"),
    );
    expect(estimated).toEqual({ costUsd: 0.75, costSource: "estimated" });

    const unknown = computeTurnCost(
      { inputTokens: 1000, outputTokens: 500, thinkingTokens: 0, totalTokens: 1500 },
      undefined,
    );
    expect(unknown).toEqual({ costUsd: 0, costSource: "unknown" });

    const localModel = findModelConfig("qwen3:8b", DEFAULT_MODEL_CATALOG, "localhost");
    expect(
      computeTurnCostUsd(
        { inputTokens: 50_000, outputTokens: 10_000, thinkingTokens: 0, totalTokens: 60_000 },
        localModel,
      ),
    ).toBe(0);
  });

  test("formatters produce concise human-readable telemetry", () => {
    expect(formatTokens(1_500_000)).toBe("1.50M");
    expect(formatTokens(12_345)).toBe("12.3k");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.00005)).toBe("<$0.0001");
    expect(formatUsd(0.0021)).toBe("$0.0021");
    expect(formatUsd(0.1234)).toBe("$0.123");
    expect(formatDuration(450)).toBe("450ms");
    expect(formatDuration(4200)).toBe("4.2s");
    expect(formatDuration(125_000)).toBe("2m 5s");
  });
});

describe("pruneToolHistory", () => {
  test("compacts oversized JSON and text payloads while preserving small turns", () => {
    const bigJson = JSON.stringify({
      records: Array.from({ length: 200 }, (_, i) => ({
        rowIndex: i,
        speaker: "MP Example",
        text: "A".repeat(40),
      })),
    });
    expect(bigJson.length).toBeGreaterThan(4096);

    const pruned = pruneToolHistory(
      [
        { role: "user", content: "Short question" },
        { role: "assistant", content: bigJson },
      ],
      { maxPayloadChars: 4096 },
    );

    expect(pruned[0]!.content).toBe("Short question");
    const parsed = JSON.parse(pruned[1]!.content) as Record<string, unknown>;
    expect(parsed._status).toBe("PRUNED");
    expect(parsed.summary).toBe("200 records");
    expect((parsed.sample as unknown[]).length).toBe(5);
  });

  test("supports custom summarizer and plain-text truncation", () => {
    const longText = "x".repeat(6000);
    const compacted = compactPayload(longText, 1000);
    expect(compacted).toContain("[PRUNED:");
    expect(compacted.length).toBeLessThan(1200);

    const custom = compactPayload(longText, 1000, (raw) => `CUSTOM(${raw.length})`);
    expect(custom).toBe("CUSTOM(6000)");
  });
});

describe("runAutomationTurn", () => {
  const sampleTools: AutomationTool[] = [
    {
      name: "get_kpi",
      description: "Return deterministic KPI",
      inputSchema: {
        type: "object",
        properties: { metric: { type: "string" } },
        required: ["metric"],
      },
      execute: async (args) => ({
        ok: true,
        summary: `KPI ${String(args.metric)} = 42`,
        output: { metric: args.metric, value: 42 },
      }),
    },
  ];

  test("executes tools, captures receipts, forwards roleConfig, and runs verifyDraft 1-shot repair", async () => {
    let calls = 0;
    let capturedOpts: Record<string, unknown> | null = null;
    const result = await runAutomationTurn({
      provider: "openrouter",
      model: "meta/muse-glimmer-1.5",
      apiKey: "test-key",
      prompt: "What is the KPI?",
      tools: sampleTools,
      roleConfig: { role: "synthesis", temperature: 0.1, thinkingLevel: "medium" },
      adapterFactory: () => ({ mock: true }),
      chatRunner: async (opts) => {
        calls += 1;
        if (calls === 1) {
          capturedOpts = opts;
          const tools = opts.tools as Array<{ execute: (a: unknown) => Promise<unknown> }>;
          await tools[0]!.execute({ metric: "length_km" });
          return {
            chunks: [
              { type: "TEXT_MESSAGE_CONTENT", delta: "The value is roughly 40." },
              {
                type: "RUN_FINISHED",
                usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
              },
            ],
          };
        }
        // Repair pass
        return {
          chunks: [
            { type: "TEXT_MESSAGE_CONTENT", delta: "The verified KPI length_km is 42." },
            {
              type: "RUN_FINISHED",
              usage: { inputTokens: 150, outputTokens: 25, totalTokens: 175 },
            },
          ],
        };
      },
      verifyDraft: (draft) => (draft.includes("42") ? [] : ["Draft must cite exact value 42."]),
    });

    expect(calls).toBe(2);
    const firstCall = capturedOpts as Record<string, unknown> | null;
    expect(firstCall?.modelOptions).toEqual({ temperature: 0.1 });
    expect(firstCall?.temperature).toBeUndefined();
    expect(firstCall?.reasoning).toBe("medium");
    expect(result.reply).toBe("The verified KPI length_km is 42.");
    expect(result.repaired).toBe(true);
    expect(result.auditIssues).toBeUndefined();
    expect(result.receipts).toHaveLength(1);
    expect(result.receipts[0]!.tool).toBe("get_kpi");
    expect(result.usage.inputTokens).toBe(250);
    expect(result.usage.outputTokens).toBe(45);
    expect(result.costSource).toBe("estimated");
    expect(result.costUsd).toBeGreaterThan(0);
  });

  test("handles AbortController cancellation cleanly with partial receipts", async () => {
    const controller = new AbortController();
    const res = await runAutomationTurn({
      provider: "openrouter",
      model: "meta/muse-glimmer-1.5",
      apiKey: "test-key",
      prompt: "Cancel me",
      tools: sampleTools,
      abortController: controller,
      adapterFactory: () => ({ mock: true }),
      chatRunner: async (opts) => {
        const tools = opts.tools as Array<{ execute: (a: unknown) => Promise<unknown> }>;
        await tools[0]!.execute({ metric: "length_km" });
        controller.abort();
        const err = new Error("Aborted");
        err.name = "AbortError";
        throw err;
      },
    });

    expect(res.cancelled).toBe(true);
    expect(res.receipts).toHaveLength(1);
  });

  test("wires OpenRouter ZDR defaultModelOptions with camelCase dataCollection + zdr", async () => {
    const adapter = (await resolveAdapter({
      provider: "openrouter",
      model: "meta/muse-glimmer-1.5",
      apiKey: "sk-or-test",
      privacy: { zdr: true },
    })) as { name: string; defaultModelOptions?: { provider?: Record<string, unknown> } };

    expect(adapter.name).toBe("openrouter");
    expect(adapter.defaultModelOptions?.provider).toEqual({
      dataCollection: "deny",
      zdr: true,
    });
  });

  test("wires localhost provider to OpenAI chat completions adapter", async () => {
    const adapter = (await resolveAdapter({
      provider: "localhost",
      model: "qwen3:8b",
      apiKey: "",
      baseUrl: "http://localhost:11434/v1/",
    })) as { kind: string; model: string };

    expect(adapter.kind).toBe("text");
    expect(adapter.model).toBe("qwen3:8b");
  });
});

describe("webmcp & MCP helpers", () => {
  const tools: AutomationTool[] = [
    {
      name: "echo",
      description: "Echo input",
      inputSchema: { type: "object", properties: { msg: { type: "string" } }, required: ["msg"] },
      execute: (args) => ({ ok: true, summary: "echoed", output: args.msg }),
    },
  ];

  test("exposes MCP definitions and dispatches tool calls", async () => {
    const defs = toMcpToolDefinitions(tools);
    expect(defs).toHaveLength(1);
    expect(defs[0]!.name).toBe("echo");

    const ok = await handleMcpToolCall(tools, "echo", { msg: "kia ora" });
    expect(ok).toEqual({ ok: true, summary: "echoed", output: "kia ora" });

    const missing = await handleMcpToolCall(tools, "nope", {});
    expect(missing.ok).toBe(false);
  });

  test("registers and cleans up via registerTool and provideContext", () => {
    const registered: string[] = [];
    const unregistered: string[] = [];
    const handle = registerWebMcpTools(tools, {
      modelContext: {
        registerTool: (t) => {
          registered.push(t.name);
        },
        unregisterTool: (name) => {
          unregistered.push(name);
        },
      },
    });
    expect(handle.active).toBe(true);
    expect(handle.count).toBe(1);
    expect(registered).toEqual(["echo"]);
    handle.unregister();
    expect(unregistered).toEqual(["echo"]);

    // DOM-less / no modelContext no-op
    const noop = registerWebMcpTools(tools, {});
    expect(noop.active).toBe(false);
    expect(noop.count).toBe(0);
  });
});

describe("CosmSchemaField", () => {
  test("normalizes both kea snake_case YAML and canonical camelCase JSON", () => {
    const fromKea = normalizeCosmSchemaField({
      column: "diameter_mm",
      type: "uint16",
      unit: "mm",
      description: "Nominal internal pipe diameter",
      required: true,
      transform_hint: "lookup",
      map_file: "01KPX6TP3DHZ738Y9CWCTPFAA0",
      lookup_path: "category",
      unit_detection: { meter_max: 5 },
      parent_ref: "parent_id",
    });

    expect(fromKea.transformHint).toBe("lookup");
    expect(fromKea.mapFile).toBe("01KPX6TP3DHZ738Y9CWCTPFAA0");
    expect(fromKea.lookupPath).toBe("category");
    expect(fromKea.unitDetection).toEqual({ meterMax: 5 });
    expect(fromKea.parentRef).toBe("parent_id");

    const promptText = formatSchemaForPrompt([
      fromKea,
      {
        column: "exclusive_area_km2",
        type: "float64",
        unit: "km2",
        role: "metric",
        additive: "exclusive",
        description: "Incremental non-overlapping catchment area",
      },
    ]);
    expect(promptText).toContain("diameter_mm (uint16, unit=mm, parent=parent_id)");
    expect(promptText).toContain("exclusive_area_km2 (float64, unit=km2, role=metric, additive=exclusive)");
  });
});
