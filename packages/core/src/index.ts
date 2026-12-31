export {
  DEFAULT_MAX_ITERATIONS,
  extractFromChunks,
  inferThinkingIncludedInOutput,
  mergeUsage,
} from "./chunks.ts";

export {
  ALL_PROVIDERS,
  DEFAULT_LOCALHOST_BASE_URL,
  DEFAULT_MODEL_CATALOG,
  PROVIDER_LABELS,
  cloneDefaultCatalog,
  computeTurnCost,
  computeTurnCostUsd,
  findModelConfig,
  formatDuration,
  formatTokens,
  formatUsd,
  resolveModelRate,
  type AutomationModelCatalog,
  type AutomationModelConfig,
  type ScheduledModelRate,
} from "./pricing.ts";

export {
  DEFAULT_MAX_HISTORY_MESSAGES,
  DEFAULT_MAX_PAYLOAD_CHARS,
  compactPayload,
  pruneToolHistory,
} from "./prune.ts";

export { resolveAdapter, runAutomationTurn } from "./runtime.ts";

export {
  formatSchemaForPrompt,
  normalizeCosmSchemaField,
  type CosmSchemaAdditive,
  type CosmSchemaDocument,
  type CosmSchemaField,
  type CosmSchemaFieldRole,
  type CosmSchemaFieldType,
} from "./schema.ts";

export {
  handleMcpToolCall,
  registerWebMcpTools,
  toMcpToolDefinitions,
  type WebMcpRegistrationHandle,
} from "./webmcp.ts";

export type {
  AutomationAdapterConfig,
  AutomationCostSource,
  AutomationHistoryMessage,
  AutomationPrivacyOptions,
  AutomationProviderId,
  AutomationPruneOptions,
  AutomationRoleConfig,
  AutomationRoleTelemetry,
  AutomationTool,
  AutomationToolContext,
  AutomationToolDescriptor,
  AutomationToolJsonSchema,
  AutomationToolReceipt,
  AutomationToolResult,
  AutomationTurnInput,
  AutomationTurnOutput,
  AutomationTurnResult,
  AutomationTurnUsage,
  AutomationVerifyDraftFn,
} from "./types.ts";
