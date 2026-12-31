# Providers & Privacy

`@cosmkiwi/automation-core` dynamically `import()`s **only** the selected `@tanstack/ai-*` adapter at turn execution time, keeping initial browser bundles at 0 bytes of AI SDK code.

## Supported Providers

| `provider` | Adapter | Auth / Endpoint | Notes |
| :--- | :--- | :--- | :--- |
| `"openrouter"` | `@tanstack/ai-openrouter` (`createOpenRouterText`) | User OpenRouter API key | Supports **Strict Privacy (ZDR)** and exact `providerCostUsd` billing. Default in `<AutomationPanel>`. |
| `"gemini"` | `@tanstack/ai-gemini` (`createGeminiChat`) | User Google AI API key | Supports separate `thoughtsTokenCount` billing and date-scheduled pricing. |
| `"openai"` | `@tanstack/ai-openai` (`createOpenaiChat`) | User OpenAI API key | Sets `dangerouslyAllowBrowser: true` automatically in browsers. |
| `"anthropic"` | `@tanstack/ai-anthropic` (`createAnthropicChat`) | User Anthropic API key | Sets `dangerouslyAllowBrowser: true` automatically in browsers. |
| `"localhost"` | `@tanstack/ai-openai` (`createOpenaiChatCompletions`) | `baseUrl` (default `http://localhost:11434/v1`), no key required | Targets `/v1/chat/completions` for Ollama, LM Studio, and `llama-server` at `$0.00`. |

---

## OpenRouter Strict Privacy (ZDR)

Pass `privacy: { zdr: true }` when using `provider: "openrouter"`:

```ts
await runAutomationTurn({
  provider: "openrouter",
  model: "meta/muse-glimmer-1.5",
  apiKey,
  privacy: { zdr: true },
  prompt: "Summarize private dataset",
  tools,
});
```

Under the hood, `resolveAdapter()` passes `defaultModelOptions: { provider: { dataCollection: "deny", zdr: true } }` to `createOpenRouterText(...)`. `@tanstack/ai-openrouter`'s wire remap table serializes `dataCollection` → `data_collection: "deny"` and `zdr: true` on every call (including automatic repair passes).

---

## Localhost (Ollama / LM Studio / `llama-server`)

Use `provider: "localhost"` to run 100% local models over your own silicon with zero cloud traffic:

```ts
await runAutomationTurn({
  provider: "localhost",
  model: "qwen3:8b",
  apiKey: "",
  baseUrl: "http://localhost:11434/v1", // LM Studio: http://localhost:1234/v1
  prompt: "Summarize local Parquet columns",
  tools,
});
```

### Browser CORS Note
When calling a local server directly from a web app:
- **Ollama:** start with `OLLAMA_ORIGINS=*` (or your specific app origin).
- **LM Studio:** enable **CORS** in the Local Server settings.

`<AutomationPanel>` automatically surfaces this tip whenever a browser `localhost` request fails with a network/CORS error.

---

## `privateContext` in `<AutomationPanel>`

When a user loads private/local data (for example, dropping a local `.parquet` or `.csv` file into `@cosmkiwi/prism`), pass `privateContext={true}` to `<AutomationPanel>`:
- Displays a clear amber banner reminding the user that prompts and tool outputs go directly to their selected provider.
- Automatically enables **Strict Privacy (ZDR)** when `provider === "openrouter"`.
- BYOK keys are stored strictly in memory or `sessionStorage` (cleared when the tab closes or when **Keep for tab session** is unchecked) — never in `localStorage` and never sent to any CosmKiwi backend.
