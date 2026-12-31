import { inferThinkingIncludedInOutput } from "./chunks.ts";
import type {
  AutomationCostSource,
  AutomationProviderId,
  AutomationTurnUsage,
} from "./types.ts";

export interface ScheduledModelRate {
  /** Inclusive YYYY-MM-DD (UTC) */
  effectiveFrom?: string;
  /** Inclusive YYYY-MM-DD (UTC) */
  effectiveUntil?: string;
  /** USD per 1,000,000 input tokens */
  inputPer1M: number;
  /** USD per 1,000,000 output tokens (also applied to separate thinking tokens) */
  outputPer1M: number;
}

export interface AutomationModelConfig {
  id: string;
  label: string;
  /** USD per 1,000,000 input tokens */
  inputPer1M: number;
  /** USD per 1,000,000 output tokens */
  outputPer1M: number;
  /** Optional date-scheduled rate overrides (checked before flat rates). */
  schedules?: ScheduledModelRate[];
}

export type AutomationModelCatalog = Record<AutomationProviderId, AutomationModelConfig[]>;

export const ALL_PROVIDERS: readonly AutomationProviderId[] = [
  "openrouter",
  "gemini",
  "openai",
  "anthropic",
  "localhost",
] as const;

export const PROVIDER_LABELS: Record<AutomationProviderId, string> = {
  openrouter: "OpenRouter",
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic",
  localhost: "Localhost (Ollama / LM Studio)",
};

export const DEFAULT_LOCALHOST_BASE_URL = "http://localhost:11434/v1";

export const DEFAULT_MODEL_CATALOG: AutomationModelCatalog = {
  openrouter: [
    { id: "meta/muse-glimmer-1.5", label: "meta/muse-glimmer-1.5", inputPer1M: 0.4, outputPer1M: 1.6 },
    { id: "meta/muse-ember-1.1", label: "meta/muse-ember-1.1", inputPer1M: 0.2, outputPer1M: 0.8 },
    { id: "thinkingmachines/inkling-2-small", label: "thinkingmachines/inkling-2-small", inputPer1M: 0.3, outputPer1M: 1.2 },
    { id: "mistralai/mistral-5-flash", label: "mistralai/mistral-5-flash", inputPer1M: 0.25, outputPer1M: 1.0 },
    { id: "deepseek/deepseek-v4.1-flash-1214", label: "deepseek/deepseek-v4.1-flash-1214", inputPer1M: 0.15, outputPer1M: 0.6 },
    { id: "openrouter/auto", label: "openrouter/auto (Auto-Route)", inputPer1M: 0.5, outputPer1M: 2.0 },
  ],
  gemini: [
    { id: "gemini-helium", label: "Gemini Helium", inputPer1M: 1.5, outputPer1M: 7.5 },
    { id: "gemini-4-neon", label: "Gemini Neon", inputPer1M: 3.0, outputPer1M: 15.0 },
    { id: "gemini-4-hydrogen", label: "Gemini Hydrogen", inputPer1M: 1.5, outputPer1M: 7.5 },
    { id: "gemini-4-carbon", label: "Gemini Carbon", inputPer1M: 4.0, outputPer1M: 20.0 },
    {
      id: "gemini-3.8-flash",
      label: "Gemini 3.8 Flash",
      inputPer1M: 0.75,
      outputPer1M: 3.75,
      schedules: [
        { effectiveUntil: "2026-12-31", inputPer1M: 0.75, outputPer1M: 3.75 },
        { effectiveFrom: "2027-01-01", inputPer1M: 1.5, outputPer1M: 7.5 },
      ],
    },
    { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite", inputPer1M: 0.3, outputPer1M: 2.5 },
    { id: "gemini-decision-1", label: "Gemini Decision 1 (Triage)", inputPer1M: 0.1, outputPer1M: 0.0 },
    { id: "gemini-flash-latest", label: "Gemini Flash Latest (alias)", inputPer1M: 0.75, outputPer1M: 3.75 },
    { id: "gemini-pro-latest", label: "Gemini Pro Latest (alias)", inputPer1M: 2.0, outputPer1M: 12.0 },
  ],
  openai: [
    { id: "gpt-6.2-astra", label: "gpt-6.2-astra", inputPer1M: 2.5, outputPer1M: 10.0 },
    { id: "gpt-6.2-sol", label: "gpt-6.2-sol", inputPer1M: 1.25, outputPer1M: 5.0 },
    { id: "gpt-6.1-sol", label: "gpt-6.1-sol", inputPer1M: 1.0, outputPer1M: 4.0 },
    { id: "gpt-5.2", label: "gpt-5.2", inputPer1M: 1.75, outputPer1M: 7.0 },
  ],
  anthropic: [
    { id: "claude-sonnet-5-6", label: "claude-sonnet-5-6", inputPer1M: 3.0, outputPer1M: 15.0 },
    { id: "claude-opus-5-6", label: "claude-opus-5-6", inputPer1M: 15.0, outputPer1M: 75.0 },
    { id: "claude-haiku-5-5", label: "claude-haiku-5-5", inputPer1M: 0.8, outputPer1M: 4.0 },
    { id: "claude-sonnet-4-6", label: "claude-sonnet-4-6", inputPer1M: 3.0, outputPer1M: 15.0 },
  ],
  localhost: [
    { id: "qwen3:8b", label: "qwen3:8b (Ollama)", inputPer1M: 0, outputPer1M: 0 },
    { id: "llama3.3:8b", label: "llama3.3:8b (Ollama)", inputPer1M: 0, outputPer1M: 0 },
    { id: "local-model", label: "local-model (LM Studio / llama-server)", inputPer1M: 0, outputPer1M: 0 },
  ],
};

export function cloneDefaultCatalog(): AutomationModelCatalog {
  return {
    openrouter: DEFAULT_MODEL_CATALOG.openrouter.map((m) => ({
      ...m,
      ...(m.schedules ? { schedules: m.schedules.map((s) => ({ ...s })) } : {}),
    })),
    gemini: DEFAULT_MODEL_CATALOG.gemini.map((m) => ({
      ...m,
      ...(m.schedules ? { schedules: m.schedules.map((s) => ({ ...s })) } : {}),
    })),
    openai: DEFAULT_MODEL_CATALOG.openai.map((m) => ({
      ...m,
      ...(m.schedules ? { schedules: m.schedules.map((s) => ({ ...s })) } : {}),
    })),
    anthropic: DEFAULT_MODEL_CATALOG.anthropic.map((m) => ({
      ...m,
      ...(m.schedules ? { schedules: m.schedules.map((s) => ({ ...s })) } : {}),
    })),
    localhost: DEFAULT_MODEL_CATALOG.localhost.map((m) => ({ ...m })),
  };
}

export function resolveModelRate(
  modelConfig: AutomationModelConfig,
  asOf: Date = new Date(),
): { inputPer1M: number; outputPer1M: number } {
  if (!modelConfig.schedules || modelConfig.schedules.length === 0) {
    return {
      inputPer1M: modelConfig.inputPer1M,
      outputPer1M: modelConfig.outputPer1M,
    };
  }
  const dateStr = asOf.toISOString().slice(0, 10);
  for (const s of modelConfig.schedules) {
    if (s.effectiveFrom && dateStr < s.effectiveFrom) continue;
    if (s.effectiveUntil && dateStr > s.effectiveUntil) continue;
    return { inputPer1M: s.inputPer1M, outputPer1M: s.outputPer1M };
  }
  const last = modelConfig.schedules[modelConfig.schedules.length - 1]!;
  return { inputPer1M: last.inputPer1M, outputPer1M: last.outputPer1M };
}

export function findModelConfig(
  modelId: string,
  catalog: AutomationModelCatalog = DEFAULT_MODEL_CATALOG,
  provider?: AutomationProviderId,
): AutomationModelConfig | undefined {
  const normalized = modelId.toLowerCase().trim();
  const providers = provider ? [provider] : ALL_PROVIDERS;
  for (const p of providers) {
    const list = catalog[p];
    if (!list) continue;
    const exact = list.find((m) => m.id.toLowerCase() === normalized);
    if (exact) return exact;
    const prefix = list.find((m) => normalized.startsWith(`${m.id.toLowerCase()}-`));
    if (prefix) return prefix;
  }
  return undefined;
}

/**
 * Compute USD cost and its provenance (`"provider" | "estimated" | "unknown"`):
 * 1. Exact `usage.providerCostUsd` takes precedence when reported (> 0) → `"provider"`.
 * 2. Otherwise resolves the active catalog rate (respecting date schedules) and bills
 *    `thinkingTokens` at the output rate ONLY when not already folded into `outputTokens` → `"estimated"`.
 * 3. When neither provider cost nor a matching catalog entry exists → `{ costUsd: 0, costSource: "unknown" }`.
 */
export function computeTurnCost(
  usage: AutomationTurnUsage,
  modelConfig: AutomationModelConfig | undefined,
  asOf: Date = new Date(),
): { costUsd: number; costSource: AutomationCostSource } {
  if (
    typeof usage.providerCostUsd === "number" &&
    Number.isFinite(usage.providerCostUsd) &&
    usage.providerCostUsd > 0
  ) {
    return { costUsd: usage.providerCostUsd, costSource: "provider" };
  }
  if (!modelConfig) {
    return { costUsd: 0, costSource: "unknown" };
  }

  const rate = resolveModelRate(modelConfig, asOf);
  const thinking = usage.thinkingTokens ?? 0;
  const included =
    usage.thinkingIncludedInOutput ??
    inferThinkingIncludedInOutput(
      usage.inputTokens,
      usage.outputTokens,
      thinking,
      usage.totalTokens,
    );
  const billableOutputTokens = included ? usage.outputTokens : usage.outputTokens + thinking;

  const costUsd =
    (usage.inputTokens / 1_000_000) * rate.inputPer1M +
    (billableOutputTokens / 1_000_000) * rate.outputPer1M;

  return { costUsd, costSource: "estimated" };
}

export function computeTurnCostUsd(
  usage: AutomationTurnUsage,
  modelConfig: AutomationModelConfig | undefined,
  asOf: Date = new Date(),
): number {
  return computeTurnCost(usage, modelConfig, asOf).costUsd;
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return Math.round(n).toLocaleString();
}

export function formatUsd(cost: number): string {
  if (!Number.isFinite(cost) || cost <= 0) return "$0.00";
  if (cost < 0.0001) return "<$0.0001";
  if (cost < 0.01) return `$${cost.toFixed(4)}`;
  return `$${cost.toFixed(3)}`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0ms";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const remSec = Math.round(sec % 60);
  return `${mins}m ${remSec}s`;
}
