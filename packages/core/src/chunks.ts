import type { AutomationTurnUsage } from "./types.ts";

export const DEFAULT_MAX_ITERATIONS = 10;

interface ParsedUsage {
  input: number;
  output: number;
  thinking: number;
  total: number;
  cost?: number;
}

function readNum(obj: Record<string, unknown>, ...keys: string[]): number {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  }
  return 0;
}

function parseUsageObj(rawUsage: unknown): ParsedUsage | null {
  if (!rawUsage) return null;
  if (Array.isArray(rawUsage)) {
    let input = 0;
    let output = 0;
    let thinking = 0;
    let total = 0;
    let cost: number | undefined;
    for (const item of rawUsage) {
      const parsed = parseUsageObj(item);
      if (parsed) {
        input += parsed.input;
        output += parsed.output;
        thinking += parsed.thinking;
        total += parsed.total;
        if (parsed.cost !== undefined) cost = (cost ?? 0) + parsed.cost;
      }
    }
    return input > 0 || output > 0 || thinking > 0 || total > 0 || cost !== undefined
      ? { input, output, thinking, total, cost }
      : null;
  }

  if (typeof rawUsage !== "object") return null;
  const u = rawUsage as Record<string, unknown>;
  const input = readNum(u, "inputTokens", "promptTokens", "promptTokenCount");
  const output = readNum(u, "outputTokens", "completionTokens", "candidatesTokenCount");

  const completionDetails =
    (u.completionTokensDetails as Record<string, unknown> | undefined) ??
    (u.outputTokenDetails as Record<string, unknown> | undefined);
  const thinking =
    readNum(u, "thinkingTokens", "reasoningTokens", "thoughtsTokenCount") ||
    (completionDetails ? readNum(completionDetails, "reasoningTokens", "thinkingTokens") : 0);

  const explicitTotal = readNum(u, "totalTokens", "totalTokenCount");
  const total = explicitTotal > 0 ? explicitTotal : input + output;
  const cost = typeof u.cost === "number" && Number.isFinite(u.cost) ? u.cost : undefined;

  if (input === 0 && output === 0 && thinking === 0 && total === 0 && cost === undefined) {
    return null;
  }
  return { input, output, thinking, total, cost };
}

/**
 * Determine whether `thinkingTokens` are already folded into `outputTokens`.
 * - OpenAI / OpenRouter: `totalTokens === inputTokens + outputTokens` even when `thinkingTokens > 0`
 *   → thinking tokens are a subset of `outputTokens` (do NOT add again).
 * - Gemini: `thoughtsTokenCount` is reported separately (`totalTokens >= inputTokens + outputTokens + thinkingTokens`)
 *   → thinking tokens are billed in addition to `outputTokens`.
 */
export function inferThinkingIncludedInOutput(
  inputTokens: number,
  outputTokens: number,
  thinkingTokens: number,
  totalTokens: number,
): boolean {
  if (thinkingTokens <= 0) return false;
  if (totalTokens > 0 && totalTokens <= inputTokens + outputTokens) {
    return true;
  }
  return false;
}

/**
 * Reconstruct assistant text from @tanstack/ai's structured StreamChunk[] array,
 * inserting a clean paragraph break (\n\n) between separate message/tool iterations
 * so pre-tool narration never runs directly into the next iteration's text.
 */
export function extractFromChunks(
  chunks: unknown[],
  maxIterations: number = DEFAULT_MAX_ITERATIONS,
): {
  text: string | null;
  usage: AutomationTurnUsage;
  hitMaxIterations: boolean;
} {
  const segments: string[] = [];
  const routed = new Set<string>();
  let current = "";
  let sawToolCall = false;
  let sawTextAfterLastTool = false;
  let finishReason: string | null = null;
  let stepCount = 0;

  let runInput = 0;
  let runOutput = 0;
  let runThinking = 0;
  let runTotal = 0;
  let runCost: number | undefined;
  let hasRunUsage = false;

  let stepInput = 0;
  let stepOutput = 0;
  let stepThinking = 0;
  let stepTotal = 0;
  let stepCost: number | undefined;

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed.length > 0) segments.push(trimmed);
    current = "";
  };

  for (const raw of chunks) {
    if (!raw || typeof raw !== "object") continue;
    const chunk = raw as Record<string, unknown>;
    const type = typeof chunk.type === "string" ? chunk.type : "";
    const meta = chunk.metadata as Record<string, unknown> | undefined;
    const tanstackMeta = meta?.tanstack as Record<string, unknown> | undefined;

    if (type === "SUBAGENT_STARTED") {
      if (
        chunk.parentToolCallId === undefined &&
        typeof chunk.subagentRunId === "string" &&
        (chunk.parentSubagentRunId === undefined ||
          (typeof chunk.parentSubagentRunId === "string" &&
            routed.has(chunk.parentSubagentRunId)))
      ) {
        routed.add(chunk.subagentRunId);
      }
    } else if (type === "TEXT_MESSAGE_CONTENT") {
      if (
        typeof chunk.delta === "string" &&
        chunk.delta.length > 0 &&
        (!chunk.subagentRunId ||
          (typeof chunk.subagentRunId === "string" && routed.has(chunk.subagentRunId)))
      ) {
        current += chunk.delta;
        if (sawToolCall && chunk.delta.trim().length > 0) {
          sawTextAfterLastTool = true;
        }
      }
    } else if (type === "TOOL_CALL_START" || type === "TOOL_CALL_END") {
      flush();
      sawToolCall = true;
      sawTextAfterLastTool = false;
    } else if (type === "TEXT_MESSAGE_START" || type === "TEXT_MESSAGE_END") {
      flush();
    } else if (type === "STEP_STARTED") {
      flush();
      stepCount += 1;
    } else if (type === "STEP_FINISHED") {
      flush();
      const parsed =
        parseUsageObj(chunk.usage) ??
        parseUsageObj(tanstackMeta?.usage) ??
        parseUsageObj(meta?.usage);
      if (parsed) {
        stepInput += parsed.input;
        stepOutput += parsed.output;
        stepThinking += parsed.thinking;
        stepTotal += parsed.total;
        if (parsed.cost !== undefined) stepCost = (stepCost ?? 0) + parsed.cost;
      }
    } else if (type === "RUN_FINISHED") {
      flush();
      const fr =
        typeof chunk.finishReason === "string"
          ? chunk.finishReason
          : typeof tanstackMeta?.finishReason === "string"
            ? tanstackMeta.finishReason
            : null;
      if (fr) finishReason = fr;

      const parsed =
        parseUsageObj(chunk.usage) ??
        parseUsageObj(tanstackMeta?.usage) ??
        parseUsageObj(meta?.usage);
      if (parsed) {
        hasRunUsage = true;
        runInput = parsed.input;
        runOutput = parsed.output;
        runThinking = parsed.thinking;
        runTotal = parsed.total;
        runCost = parsed.cost;
      }
    }
  }
  flush();

  const inputTokens = hasRunUsage ? runInput : stepInput;
  const outputTokens = hasRunUsage ? runOutput : stepOutput;
  const thinkingTokens = hasRunUsage ? runThinking : stepThinking;
  const totalTokens = hasRunUsage ? runTotal : stepTotal || inputTokens + outputTokens;
  const providerCostUsd = hasRunUsage ? runCost : stepCost;
  const thinkingIncludedInOutput = inferThinkingIncludedInOutput(
    inputTokens,
    outputTokens,
    thinkingTokens,
    totalTokens,
  );

  const hitMaxIterations =
    (sawToolCall && !sawTextAfterLastTool) ||
    finishReason === "tool_calls" ||
    (stepCount >= maxIterations && !sawTextAfterLastTool);

  return {
    text: segments.length > 0 ? segments.join("\n\n") : null,
    usage: {
      inputTokens,
      outputTokens,
      thinkingTokens,
      totalTokens,
      thinkingIncludedInOutput,
      ...(providerCostUsd !== undefined ? { providerCostUsd } : {}),
    },
    hitMaxIterations,
  };
}

export function mergeUsage(a: AutomationTurnUsage, b: AutomationTurnUsage): AutomationTurnUsage {
  const inputTokens = a.inputTokens + b.inputTokens;
  const outputTokens = a.outputTokens + b.outputTokens;
  const thinkingTokens = a.thinkingTokens + b.thinkingTokens;
  const totalTokens = a.totalTokens + b.totalTokens;
  const providerCostUsd =
    a.providerCostUsd !== undefined || b.providerCostUsd !== undefined
      ? (a.providerCostUsd ?? 0) + (b.providerCostUsd ?? 0)
      : undefined;
  const thinkingIncludedInOutput = inferThinkingIncludedInOutput(
    inputTokens,
    outputTokens,
    thinkingTokens,
    totalTokens,
  );

  return {
    inputTokens,
    outputTokens,
    thinkingTokens,
    totalTokens,
    thinkingIncludedInOutput,
    ...(providerCostUsd !== undefined ? { providerCostUsd } : {}),
  };
}
