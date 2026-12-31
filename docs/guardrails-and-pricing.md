# Guardrails, Audit Repair & Pricing

`@cosmkiwi/automation-core` brings the forensic guardrails battle-tested in `nz-hansard` and `@cosmkiwi/prism` into one lightweight runtime.

---

## 1. Post-Synthesis Audit (`verifyDraft`) & 1-Shot Repair

Pass an optional deterministic verifier `(draft, receipts) => string[] | Promise<string[]>` to `runAutomationTurn()` or `<AutomationPanel>`:

```ts
const res = await runAutomationTurn({
  provider: "openrouter",
  model: "meta/muse-glimmer-1.5",
  apiKey,
  prompt: "Summarize the top 3 councils by pipe length.",
  tools,
  verifyDraft: (draft, receipts) => {
    const issues: string[] = [];
    if (receipts.length === 0) issues.push("No deterministic tool was called.");
    // Example closed-world citation check:
    if (!/\[Row #\d+/i.test(draft)) issues.push("Missing [Row #id] citation.");
    return issues;
  },
  maxRepairPasses: 1, // default 1; set 0 for audit-only warnings
});
```

When `verifyDraft` returns one or more issue strings:
1. If `maxRepairPasses > 0`, `runAutomationTurn()` executes a clean-slate repair pass (no tools, low reasoning) with the original prompt, draft, audit issues, and compacted tool receipts.
2. Repair token usage is merged into `res.usage` and `res.costUsd`.
3. `verifyDraft` runs again on the repaired text. `res.repaired` is set to `true`, and any remaining unresolved warnings are returned in `res.auditIssues`.

---

## 2. Multi-Turn Payload Compaction (`pruneToolHistory`)

Verbose prior turns or tool JSON dumps (`> 4096` chars by default) quickly inflate input token bills. `runAutomationTurn()` automatically runs `pruneToolHistory()` over `history` (non-mutating):

- Keeps the most recent `maxMessages` (default `10`).
- Compacts older messages exceeding `maxPayloadChars` (default `4096`) into structured `{ _status: "PRUNED", originalChars, summary, keys, sample }` JSON or head/tail truncated text.
- Accepts a custom `prune.summarize(raw, meta)` hook so domain apps can preserve exact identifiers (e.g. `rowIndex`, `date`, `speaker`, `kpis`) while shedding bulk prose.

---

## 3. Anti-Double-Billing for `thinkingTokens` & `costSource`

Reasoning models report thinking tokens inconsistently across providers:
- **Gemini:** reports `thoughtsTokenCount` **separately** from `candidatesTokenCount` (`totalTokens >= inputTokens + outputTokens + thinkingTokens`).
- **OpenAI / OpenRouter:** often fold `reasoningTokens` **inside** `outputTokens` (`totalTokens === inputTokens + outputTokens`).

`extractFromChunks()` and `computeTurnCost()` guard against double-billing via `inferThinkingIncludedInOutput()`:
- If `thinkingTokens > 0 && totalTokens > 0 && totalTokens <= inputTokens + outputTokens`, `thinkingIncludedInOutput = true` → `billableOutputTokens = outputTokens`.
- Otherwise `billableOutputTokens = outputTokens + thinkingTokens`.

### Explicit `costSource`

Every `AutomationTurnResult` (`AutomationTurnOutput`) includes both `costUsd` and `costSource`:
- `"provider"` — exact cost reported by the provider (e.g. OpenRouter `usage.cost`). Takes precedence over catalog estimates.
- `"estimated"` — computed from `DEFAULT_MODEL_CATALOG` (respecting UTC `schedules[]` such as `effectiveFrom` / `effectiveUntil` date cutoffs).
- `"unknown"` — neither provider billing nor a matching catalog entry was found (`costUsd: 0`).

---

## 4. Role-Split Pipelines (`roleConfig`)

Multi-phase pipelines (e.g. fast tool-calling model → `$0`-output triage model like `gemini-decision-1` → stronger synthesis model) can pass `roleConfig: { role, temperature, thinkingLevel }` per `runAutomationTurn()` call:
- `temperature` is forwarded inside `@tanstack/ai` `modelOptions: { temperature }`.
- `thinkingLevel` (`"none" | "low" | "medium" | "high"`) maps to `@tanstack/ai`'s normalized `reasoning` option (`"off" | "low" | "medium" | "high"`).
