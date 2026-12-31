export type AutomationProviderId =
  | "openrouter"
  | "gemini"
  | "openai"
  | "anthropic"
  | "localhost";

export interface AutomationToolJsonSchema {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface AutomationToolResult {
  ok: boolean;
  summary: string;
  output: unknown;
}

export interface AutomationToolContext {
  signal?: AbortSignal;
}

export interface AutomationTool<TArgs = Record<string, unknown>> {
  name: string;
  description: string;
  inputSchema: AutomationToolJsonSchema;
  execute: (
    args: TArgs,
    ctx: AutomationToolContext,
  ) => Promise<AutomationToolResult> | AutomationToolResult;
}

export interface AutomationToolDescriptor {
  name: string;
  description: string;
  inputSchema: AutomationToolJsonSchema;
}

export interface AutomationToolReceipt {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
  output: unknown;
  durationMs?: number;
}

export interface AutomationTurnUsage {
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

export interface AutomationPrivacyOptions {
  /**
   * OpenRouter Zero-Data-Retention routing (`provider: { dataCollection: "deny", zdr: true }`).
   * Ignored for non-OpenRouter providers.
   */
  zdr?: boolean;
}

export interface AutomationHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AutomationPruneOptions {
  /** Keep at most this many prior messages before the current prompt (default 10). */
  maxMessages?: number;
  /** Compact prior messages whose length exceeds this many characters (default 4096). */
  maxPayloadChars?: number;
  /** Optional custom summarizer for oversized prior messages or tool payloads. */
  summarize?: (raw: string, meta?: { role?: string; toolName?: string }) => string;
}

export interface AutomationRoleConfig {
  role?: "tool" | "decision" | "synthesis" | string;
  temperature?: number;
  thinkingLevel?: "none" | "low" | "medium" | "high";
}

export interface AutomationRoleTelemetry {
  role: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  durationMs: number;
  costUsd: number;
}

export type AutomationVerifyDraftFn = (
  draft: string,
  receipts: AutomationToolReceipt[],
) => string[] | Promise<string[]>;

export interface AutomationAdapterConfig {
  provider: AutomationProviderId;
  model: string;
  apiKey: string;
  /** OpenAI-compatible base URL for `localhost` (default `http://localhost:11434/v1`). */
  baseUrl?: string;
  privacy?: AutomationPrivacyOptions;
}

export interface AutomationTurnInput extends AutomationAdapterConfig {
  systemPrompt?: string;
  systemPrompts?: string[];
  prompt: string;
  history?: AutomationHistoryMessage[];
  tools?: readonly AutomationTool<any>[];
  threadId?: string;
  maxIterations?: number;
  abortController?: AbortController;
  prune?: AutomationPruneOptions;
  verifyDraft?: AutomationVerifyDraftFn;
  /** Number of automatic repair passes when `verifyDraft` returns issues (default 1). */
  maxRepairPasses?: number;
  roleConfig?: AutomationRoleConfig;
  /** Optional adapter factory override for offline tests or custom adapters. */
  adapterFactory?: (config: AutomationAdapterConfig) => Promise<unknown> | unknown;
  /** Optional chat runner override for offline deterministic testing. */
  chatRunner?: (options: Record<string, unknown>) => Promise<unknown>;
}

export type AutomationCostSource = "provider" | "estimated" | "unknown";

export interface AutomationTurnOutput {
  reply: string;
  receipts: AutomationToolReceipt[];
  usage: AutomationTurnUsage;
  costUsd: number;
  costSource: AutomationCostSource;
  hitMaxIterations: boolean;
  durationMs: number;
  cancelled?: boolean;
  auditIssues?: string[];
  repaired?: boolean;
}

export type AutomationTurnResult = AutomationTurnOutput;
