import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const corePkg = JSON.parse(readFileSync(join(root, "packages/core/package.json"), "utf8")) as {
  name: string;
  version: string;
};
const sveltePkg = JSON.parse(readFileSync(join(root, "packages/svelte/package.json"), "utf8")) as {
  name: string;
  version: string;
};

const content = `# @cosmkiwi/automation — LLM Reference (v${corePkg.version})

> Lean, zero-lock-in BYO-LLM agent runtime, deterministic tool contract, WebMCP/MCP bridge, and unified CosmKiwi semantic schema built on @tanstack/ai 1.x. MIT licensed.

## Packages
- \`${corePkg.name}@${corePkg.version}\` — Zero-DOM (\`lib: ["ES2022"]\`) agent runtime for Browsers, Web Workers, Bun CLIs, Node.js, and Cloudflare Workers. Zero static imports of \`@tanstack/ai*\` or \`marked\`.
- \`${sveltePkg.name}@${sveltePkg.version}\` — Optional Svelte 5 UI kit (\`<AutomationPanel>\`, zero-\`{@html}\` \`<AutomationMarkdown>\`, namespaced browser storage).

## Core API (\`@cosmkiwi/automation-core\`)
- \`runAutomationTurn(input)\`: Lazy-loads only the chosen provider adapter (\`openrouter\` | \`gemini\` | \`openai\` | \`anthropic\` | \`localhost\`), executes \`AutomationTool[]\`, threads \`AbortController\` end-to-end, prunes prior turns via \`pruneToolHistory()\`, runs optional \`verifyDraft(draft, receipts)\` + 1-shot repair, and returns \`AutomationTurnResult\` (\`reply\`, \`receipts\`, \`usage\`, \`costUsd\`, \`costSource: "provider" | "estimated" | "unknown"\`, \`hitMaxIterations\`, \`durationMs\`, \`cancelled?\`, \`auditIssues?\`, \`repaired?\`).
- \`resolveAdapter(config)\`: Dynamically imports \`@tanstack/ai-openrouter\` (with camelCase \`defaultModelOptions.provider = { dataCollection: "deny", zdr: true }\` when \`privacy.zdr\` is true), \`@tanstack/ai-gemini\`, \`@tanstack/ai-openai\` (\`createOpenaiChat\` or \`createOpenaiChatCompletions\` for \`localhost\`), or \`@tanstack/ai-anthropic\`.
- \`extractFromChunks(chunks, maxIterations?)\`: Reconstructs \`\\n\\n\` paragraph breaks across tool/step boundaries, detects \`hitMaxIterations\`, and infers \`thinkingIncludedInOutput\` to prevent double-billing folded reasoning tokens.
- \`computeTurnCost(usage, modelConfig, asOf?)\` / \`computeTurnCostUsd(...)\`: Provider cost precedence (\`"provider"\`), UTC date-scheduled catalog rates (\`"estimated"\`), or \`"unknown"\`.
- \`pruneToolHistory(history, options?)\` / \`compactPayload(raw, maxChars?, summarize?)\`: Compacts >4 KB prior payloads.
- \`registerWebMcpTools(tools)\` / \`toMcpToolDefinitions(tools)\` / \`handleMcpToolCall(tools, name, args, signal?)\`: One \`AutomationTool[]\` across in-process, MCP, and browser \`navigator.modelContext\`.
- \`CosmSchemaField\` / \`normalizeCosmSchemaField(raw)\` / \`formatSchemaForPrompt(fields)\`: Unified CosmKiwi semantic schema contract supporting both \`camelCase\` JSON and \`kea\` \`snake_case\` YAML keys.

## Svelte 5 API (\`@cosmkiwi/automation-svelte\`)
- \`<AutomationPanel namespace title subtitle systemPrompt tools verifyDraft starterPrompts privateContext defaultProvider defaultModel webMcpActive allowedSchemes onLinkClick />\`: Defaults to \`openrouter\` + \`meta/muse-glimmer-1.5\`, supports OpenRouter ZDR toggle, \`localhost\` Base URL + CORS hint, \`privateContext\` warning banner, live token/thinking/duration/cost badges, receipts, history, and Copy Q&A / Copy Full.
- \`<AutomationMarkdown tokens allowedSchemes onLinkClick />\`: Recursive \`marked\` AST renderer, zero \`{@html}\`, strict \`allowedSchemes\` (default \`["http:", "https:"]\`) + safe \`#anchor\` links.
- \`createAutomationStorage(namespace)\`, \`lexAutomationMarkdown(text)\`, \`serializeChatSessions(sessions)\`, \`formatChatSessionText(session, label?)\`.

## Docs
- Getting Started: docs/getting-started.md
- Providers & Privacy: docs/providers-and-privacy.md
- Tools, MCP & WebMCP: docs/tools-and-mcp.md
- Guardrails & Pricing: docs/guardrails-and-pricing.md
- Semantic Schema: docs/semantic-schema.md
- Architecture: ARCHITECTURE.md
- Changelog: CHANGELOG.md
`;

const outPath = join(root, "llms.txt");
writeFileSync(outPath, content, "utf8");
console.log(`Generated ${outPath} (${Buffer.byteLength(content, "utf8")} bytes)`);
