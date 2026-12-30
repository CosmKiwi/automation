export type AutomatonProviderId =
  | "openrouter"
  | "gemini"
  | "openai"
  | "anthropic"
  | "localhost";

export interface AutomatonToolJsonSchema {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface AutomatonToolResult {
  ok: boolean;
  summary: string;
  output: unknown;
}

export interface AutomatonToolContext {
  signal?: AbortSignal;
}

export interface AutomatonTool<TArgs = Record<string, unknown>> {
  name: string;
  description: string;
  inputSchema: AutomatonToolJsonSchema;
  execute: (
    args: TArgs,
    ctx: AutomatonToolContext,
  ) => Promise<AutomatonToolResult> | AutomatonToolResult;
}

export interface AutomatonToolDescriptor {
  name: string;
  description: string;
  inputSchema: AutomatonToolJsonSchema;
}

export interface AutomatonToolReceipt {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
  output: unknown;
  durationMs?: number;
}

export interface AutomatonTurnUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  /**
   * True when the provider already folded `thinkingTokens` into `outputTokens`
   * (e.g. OpenAI / OpenRouter reasoning tokens), preventing double-billing.
   * False when reported separately (e.g. Gemini `thoughtsTokenCount`).
   */
  thinkingIncludedInOutput?: boolean;
  providerCostUsd?: number;
}

export interface AutomatonPrivacyOptions {
  /**
   * OpenRouter Zero-Data-Retention routing (`provider: { dataCollection: "deny", zdr: true }`).
   * Ignored for non-OpenRouter providers.
   */
  zdr?: boolean;
}

export interface AutomatonHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AutomatonPruneOptions {
  /** Keep at most this many prior messages before the current prompt (default 10). */
  maxMessages?: number;
  /** Compact prior messages whose length exceeds this many characters (default 4096). */
  maxPayloadChars?: number;
  /** Optional custom summarizer for oversized prior messages or tool payloads. */
  summarize?: (raw: string, meta?: { role?: string; toolName?: string }) => string;
}

export interface AutomatonRoleConfig {
  role?: "tool" | "decision" | "synthesis" | string;
  temperature?: number;
  thinkingLevel?: "none" | "low" | "medium" | "high";
}

export interface AutomatonRoleTelemetry {
  role: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  durationMs: number;
  costUsd: number;
}

export type AutomatonVerifyDraftFn = (
  draft: string,
  receipts: AutomatonToolReceipt[],
) => string[] | Promise<string[]>;

export interface AutomatonAdapterConfig {
  provider: AutomatonProviderId;
  model: string;
  apiKey: string;
  /** OpenAI-compatible base URL for `localhost` (default `http://localhost:11434/v1`). */
  baseUrl?: string;
  privacy?: AutomatonPrivacyOptions;
}

export interface AutomatonTurnInput extends AutomatonAdapterConfig {
  systemPrompt?: string;
  systemPrompts?: string[];
  prompt: string;
  history?: AutomatonHistoryMessage[];
  tools?: readonly AutomatonTool<any>[];
  threadId?: string;
  maxIterations?: number;
  abortController?: AbortController;
  prune?: AutomatonPruneOptions;
  verifyDraft?: AutomatonVerifyDraftFn;
  /** Number of automatic repair passes when `verifyDraft` returns issues (default 1). */
  maxRepairPasses?: number;
  roleConfig?: AutomatonRoleConfig;
  /** Optional adapter factory override for offline tests or custom adapters. */
  adapterFactory?: (config: AutomatonAdapterConfig) => Promise<unknown> | unknown;
  /** Optional chat runner override for offline deterministic testing. */
  chatRunner?: (options: Record<string, unknown>) => Promise<unknown>;
}

export interface AutomatonTurnOutput {
  reply: string;
  receipts: AutomatonToolReceipt[];
  usage: AutomatonTurnUsage;
  hitMaxIterations: boolean;
  durationMs: number;
  cancelled?: boolean;
  auditIssues?: string[];
  repaired?: boolean;
}
