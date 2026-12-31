import { DEFAULT_MAX_ITERATIONS, extractFromChunks, mergeUsage } from "./chunks.ts";
import {
  DEFAULT_LOCALHOST_BASE_URL,
  DEFAULT_MODEL_CATALOG,
  computeTurnCost,
  findModelConfig,
} from "./pricing.ts";
import { compactPayload, pruneToolHistory } from "./prune.ts";
import type {
  AutomationAdapterConfig,
  AutomationToolReceipt,
  AutomationTurnInput,
  AutomationTurnOutput,
  AutomationTurnUsage,
} from "./types.ts";

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function isBrowserRuntime(): boolean {
  return typeof (globalThis as { window?: unknown }).window !== "undefined";
}

function emptyUsage(): AutomationTurnUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    totalTokens: 0,
    thinkingIncludedInOutput: false,
  };
}

function extractReplyPayload(
  reply: unknown,
  maxIterations: number,
): { text: string; usage: AutomationTurnUsage; hitMaxIterations: boolean } {
  let text = "";
  let usage = emptyUsage();
  let hitMaxIterations = false;

  if (typeof reply === "string") {
    text = reply;
  } else if (reply && typeof reply === "object") {
    const obj = reply as {
      text?: unknown;
      chunks?: unknown;
      content?: unknown;
      message?: { content?: unknown };
    };
    if (Array.isArray(obj.chunks)) {
      const extracted = extractFromChunks(obj.chunks, maxIterations);
      usage = extracted.usage;
      hitMaxIterations = extracted.hitMaxIterations;
      if (extracted.text) text = extracted.text;
    }
    if (!text) {
      if (typeof obj.text === "string" && obj.text.trim()) text = obj.text;
      else if (typeof obj.content === "string" && obj.content.trim()) text = obj.content;
      else if (typeof obj.message?.content === "string" && obj.message.content.trim()) {
        text = obj.message.content;
      }
    }
  }

  return { text, usage, hitMaxIterations };
}

/**
 * Dynamically import ONLY the selected @tanstack/ai-* provider adapter so the
 * host application carries 0 bytes of AI SDK code on initial load.
 */
export async function resolveAdapter(config: AutomationAdapterConfig): Promise<unknown> {
  const { keyedAdapter } = await import("@tanstack/ai");
  const browserOpts = isBrowserRuntime() ? { dangerouslyAllowBrowser: true } : {};

  if (config.provider === "openrouter") {
    const { createOpenRouterText } = await import("@tanstack/ai-openrouter");
    // Verified against @tanstack/ai-openrouter/dist/esm/client/tables/chat.js:
    // `provider: { dataCollection: "deny", zdr: true }` remaps to wire `data_collection: "deny", zdr: true`.
    const openRouterConfig = config.privacy?.zdr
      ? {
          defaultModelOptions: {
            provider: {
              dataCollection: "deny" as const,
              zdr: true,
            },
          },
        }
      : undefined;
    const keyed = keyedAdapter("openrouter", (key) =>
      createOpenRouterText(config.model as any, key, openRouterConfig as any),
    );
    return keyed.create(config.apiKey);
  }

  if (config.provider === "gemini") {
    const { createGeminiChat } = await import("@tanstack/ai-gemini");
    const keyed = keyedAdapter("gemini", (key) => createGeminiChat(config.model as any, key));
    return keyed.create(config.apiKey);
  }

  if (config.provider === "openai") {
    const { createOpenaiChat } = await import("@tanstack/ai-openai");
    const keyed = keyedAdapter("openai", (key) =>
      createOpenaiChat(config.model as any, key, browserOpts as any),
    );
    return keyed.create(config.apiKey);
  }

  if (config.provider === "anthropic") {
    const { createAnthropicChat } = await import("@tanstack/ai-anthropic");
    const keyed = keyedAdapter("anthropic", (key) =>
      createAnthropicChat(config.model as any, key, browserOpts as any),
    );
    return keyed.create(config.apiKey);
  }

  // `localhost`: OpenAI-compatible `/v1/chat/completions` (Ollama, LM Studio, llama-server)
  const { createOpenaiChatCompletions } = await import("@tanstack/ai-openai");
  const baseURL = (config.baseUrl?.trim() || DEFAULT_LOCALHOST_BASE_URL).replace(/\/+$/, "");
  const keyed = keyedAdapter("openai", (key) =>
    createOpenaiChatCompletions(config.model as any, key || "local", {
      baseURL,
      ...browserOpts,
    } as any),
  );
  return keyed.create(config.apiKey || "local");
}

function buildRepairPrompt(
  originalPrompt: string,
  draft: string,
  issues: readonly string[],
  receipts: readonly AutomationToolReceipt[],
): string {
  const receiptContext =
    receipts.length > 0
      ? receipts
          .map((rc, idx) => {
            const raw = JSON.stringify(rc.output);
            return `[Receipt ${idx + 1}: ${rc.tool} (${rc.ok ? "OK" : "ERROR"}) — ${rc.summary}]\n${compactPayload(raw, 2400)}`;
          })
          .join("\n\n")
      : "(No tool receipts recorded.)";

  return [
    `Original user question:\n${originalPrompt}`,
    `Your previous draft failed deterministic verification:\n${issues.map((i) => `- ${i}`).join("\n")}`,
    `Rewrite the draft to fix ONLY the verification issues using ONLY the verified tool receipts below. Do not invent facts or numbers.`,
    `--- DRAFT ---\n${draft}`,
    `--- VERIFIED TOOL RECEIPTS ---\n${receiptContext}`,
  ].join("\n\n");
}

/**
 * Lazy-loaded BYO-LLM agent turn powered by @tanstack/ai 1.x.
 * Runs identically in Browsers, Bun CLIs, and Cloudflare Workers.
 */
export async function runAutomationTurn(input: AutomationTurnInput): Promise<AutomationTurnOutput> {
  const startedAt = nowMs();
  const elapsedMs = () => Math.max(0, Math.round(nowMs() - startedAt));
  const maxIter = input.maxIterations ?? DEFAULT_MAX_ITERATIONS;

  const adapter = input.adapterFactory
    ? await input.adapterFactory({
        provider: input.provider,
        model: input.model,
        apiKey: input.apiKey,
        baseUrl: input.baseUrl,
        privacy: input.privacy,
      })
    : await resolveAdapter({
        provider: input.provider,
        model: input.model,
        apiKey: input.apiKey,
        baseUrl: input.baseUrl,
        privacy: input.privacy,
      });

  const receipts: AutomationToolReceipt[] = [];
  const ai = input.chatRunner ? null : await import("@tanstack/ai");

  const tools =
    (input.tools ?? []).length > 0
      ? (input.tools ?? []).map((def) => {
          const runTool = async (rawArgs: unknown) => {
            if (input.abortController?.signal.aborted) {
              return { cancelled: true };
            }
            const args =
              rawArgs && typeof rawArgs === "object"
                ? (rawArgs as Record<string, unknown>)
                : {};
            const t0 = nowMs();
            const res = await def.execute(args, { signal: input.abortController?.signal });
            const toolMs = Math.max(0, Math.round(nowMs() - t0));
            receipts.push({
              id: `${def.name}-${receipts.length + 1}`,
              tool: def.name,
              args,
              ok: res.ok,
              summary: res.summary,
              output: res.output,
              durationMs: toolMs,
            });
            return res.output;
          };

          if (ai) {
            return ai
              .toolDefinition({
                name: def.name,
                description: def.description,
                inputSchema: def.inputSchema as any,
              })
              .server(runTool);
          }

          return {
            name: def.name,
            description: def.description,
            inputSchema: def.inputSchema,
            execute: runTool,
          };
        })
      : [];

  const prunedHistory = pruneToolHistory(input.history ?? [], input.prune);
  const messages = [
    ...prunedHistory.map((m) => ({ role: m.role, content: m.content })),
    { role: "user" as const, content: input.prompt },
  ];

  const systemPrompts = [
    ...(input.systemPrompts ?? []),
    ...(input.systemPrompt ? [input.systemPrompt] : []),
  ];

  const runChat = async (opts: Record<string, unknown>): Promise<unknown> => {
    if (input.chatRunner) {
      return await input.chatRunner(opts);
    }
    return await ai!.chat(opts as any);
  };

  const roleModelOptions =
    input.roleConfig?.temperature !== undefined
      ? { modelOptions: { temperature: input.roleConfig.temperature } }
      : {};
  const roleReasoning =
    input.roleConfig?.thinkingLevel !== undefined
      ? {
          reasoning:
            input.roleConfig.thinkingLevel === "none"
              ? "off"
              : input.roleConfig.thinkingLevel,
        }
      : {};

  const baseChatOpts: Record<string, unknown> = {
    adapter,
    threadId: input.threadId ?? "automation",
    messages,
    ...(systemPrompts.length > 0 ? { systemPrompts } : {}),
    ...(tools.length > 0 ? { tools } : {}),
    stream: false,
    abortController: input.abortController,
    ...(ai ? { agentLoopStrategy: ai.maxIterations(maxIter) } : { maxIterations: maxIter }),
    ...roleModelOptions,
    ...roleReasoning,
  };

  let rawReply: unknown;
  try {
    rawReply = await runChat(baseChatOpts);
  } catch (err) {
    const isAbort =
      input.abortController?.signal.aborted ||
      (err instanceof Error && err.name === "AbortError");
    if (isAbort) {
      return {
        reply: "",
        receipts,
        usage: emptyUsage(),
        costUsd: 0,
        costSource: "unknown",
        hitMaxIterations: false,
        durationMs: elapsedMs(),
        cancelled: true,
      };
    }
    throw err;
  }

  if (input.abortController?.signal.aborted) {
    return {
      reply: "",
      receipts,
      usage: emptyUsage(),
      costUsd: 0,
      costSource: "unknown",
      hitMaxIterations: false,
      durationMs: elapsedMs(),
      cancelled: true,
    };
  }

  let { text, usage, hitMaxIterations } = extractReplyPayload(rawReply, maxIter);
  let auditIssues: string[] | undefined;
  let repaired = false;

  if (input.verifyDraft && text.trim().length > 0) {
    auditIssues = await input.verifyDraft(text, receipts);
    const maxRepairPasses = input.maxRepairPasses ?? 1;

    if (
      auditIssues.length > 0 &&
      maxRepairPasses > 0 &&
      !input.abortController?.signal.aborted
    ) {
      for (let pass = 0; pass < maxRepairPasses; pass++) {
        if (auditIssues.length === 0 || input.abortController?.signal.aborted) break;
        const repairPrompt = buildRepairPrompt(input.prompt, text, auditIssues, receipts);
        const repairRaw = await runChat({
          adapter,
          threadId: `${input.threadId ?? "automation"}-repair-${pass + 1}`,
          messages: [{ role: "user", content: repairPrompt }],
          ...(systemPrompts.length > 0 ? { systemPrompts } : {}),
          stream: false,
          abortController: input.abortController,
          ...roleModelOptions,
          ...(input.roleConfig?.thinkingLevel !== undefined ? { reasoning: "low" } : {}),
        });

        const repairExtracted = extractReplyPayload(repairRaw, 1);
        usage = mergeUsage(usage, repairExtracted.usage);
        if (repairExtracted.text.trim().length > 0) {
          text = repairExtracted.text;
          repaired = true;
          auditIssues = await input.verifyDraft(text, receipts);
        } else {
          break;
        }
      }
    }
  }

  const modelCfg = findModelConfig(input.model, DEFAULT_MODEL_CATALOG, input.provider);
  const { costUsd, costSource } = computeTurnCost(usage, modelCfg);

  return {
    reply: text,
    receipts,
    usage,
    costUsd,
    costSource,
    hitMaxIterations,
    durationMs: elapsedMs(),
    ...(auditIssues && auditIssues.length > 0 ? { auditIssues } : {}),
    ...(repaired ? { repaired } : {}),
  };
}
