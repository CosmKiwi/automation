<script lang="ts">
  import { tick } from "svelte";
  import {
    ALL_PROVIDERS,
    DEFAULT_LOCALHOST_BASE_URL,
    DEFAULT_MAX_ITERATIONS,
    DEFAULT_MODEL_CATALOG,
    PROVIDER_LABELS,
    computeTurnCostUsd,
    formatDuration,
    formatTokens,
    formatUsd,
    toMcpToolDefinitions,
    type AutomatonModelCatalog,
    type AutomatonProviderId,
    type AutomatonTool,
    type AutomatonVerifyDraftFn,
  } from "@cosmkiwi/automaton-core";
  import {
    createAutomatonStorage,
    formatChatSessionText,
    type AutomatonChatSession,
    type AutomatonChatTurn,
  } from "./store.ts";
  import AutomatonMarkdown from "./AutomatonMarkdown.svelte";

  interface Props {
    /** Unique storage namespace (e.g. "prism", "kea", "hansard"). */
    namespace: string;
    title?: string;
    subtitle?: string;
    placeholder?: string;
    systemPrompt: string;
    tools: readonly AutomatonTool<any>[];
    verifyDraft?: AutomatonVerifyDraftFn;
    maxIterations?: number;
    starterPrompts?: string[];
    /** Show a privacy reminder recommending ZDR or localhost when private/local data is loaded. */
    privateContext?: boolean;
    defaultProvider?: AutomatonProviderId;
    defaultModel?: string;
    webMcpActive?: boolean;
    allowedSchemes?: readonly string[];
    onLinkClick?: (href: string, text: string, event: MouseEvent) => void;
  }

  let {
    namespace,
    title = "Ask Automaton",
    subtitle = "BYO-LLM · Deterministic Tools",
    placeholder = "Ask a question…",
    systemPrompt,
    tools,
    verifyDraft,
    maxIterations = DEFAULT_MAX_ITERATIONS,
    starterPrompts = [],
    privateContext = false,
    defaultProvider = "openrouter",
    defaultModel = "meta/muse-glimmer-1.5",
    webMcpActive = false,
    allowedSchemes = ["http:", "https:"],
    onLinkClick,
  }: Props = $props();

  const storage = $derived(createAutomatonStorage(namespace));

  let expanded = $state(false);
  let showKeySetup = $state(false);
  let showModelSettings = $state(false);
  let showHistory = $state(false);

  let modelCatalog = $state<AutomatonModelCatalog>(
    createAutomatonStorage("automaton").loadModelCatalog(),
  );
  let settingsProvider = $state<AutomatonProviderId>("openrouter");
  let newModelId = $state("");
  let newModelLabel = $state("");
  let newModelIn = $state("0.40");
  let newModelOut = $state("1.60");

  let provider = $state<AutomatonProviderId>("openrouter");
  let model = $state<string>("meta/muse-glimmer-1.5");
  let useCustomModel = $state(false);
  let apiKey = $state<string>("");
  let localhostBaseUrl = $state<string>(DEFAULT_LOCALHOST_BASE_URL);
  let zdr = $state<boolean>(false);
  let persistSession = $state(true);

  let sessions = $state<AutomatonChatSession[]>([]);
  let activeChatId = $state<string | null>(null);
  let turns = $state<AutomatonChatTurn[]>([]);

  let promptDraft = $state("");
  let busy = $state(false);
  let liveElapsedMs = $state(0);
  let activeAbortController: AbortController | null = null;
  let copiedSchema = $state(false);
  let copiedKey = $state<string | null>(null);
  let transcriptEl = $state<HTMLDivElement | null>(null);

  const isLocalhost = $derived(provider === "localhost");
  const hasCredentials = $derived(isLocalhost || apiKey.trim().length > 0);

  const activeSession = $derived(
    activeChatId ? sessions.find((s) => s.id === activeChatId) ?? null : null,
  );

  const activeTotals = $derived.by(() => {
    let inputTokens = 0;
    let outputTokens = 0;
    let thinkingTokens = 0;
    let costUsd = 0;
    let durationMs = 0;
    for (const t of turns) {
      if (t.usage) {
        inputTokens += t.usage.inputTokens;
        outputTokens += t.usage.outputTokens;
        thinkingTokens += t.usage.thinkingTokens ?? 0;
        costUsd += t.usage.costUsd;
      }
      if (t.durationMs) durationMs += t.durationMs;
    }
    return { inputTokens, outputTokens, thinkingTokens, costUsd, durationMs };
  });

  // Load namespaced storage on mount / namespace change
  $effect(() => {
    const s = storage;
    modelCatalog = s.loadModelCatalog();
    sessions = s.loadChatSessions();

    const saved = s.loadByokConfig();
    if (saved) {
      provider = saved.provider ?? defaultProvider;
      const savedModel = saved.model || modelCatalog[provider][0]?.id || defaultModel;
      model = savedModel;
      useCustomModel = !modelCatalog[provider].some((m) => m.id === savedModel);
      apiKey = saved.apiKey ?? "";
      localhostBaseUrl = saved.baseUrl || DEFAULT_LOCALHOST_BASE_URL;
      zdr = saved.zdr ?? privateContext;
    } else {
      provider = defaultProvider;
      model = defaultModel || modelCatalog[defaultProvider][0]?.id || "";
      useCustomModel = !modelCatalog[defaultProvider].some((m) => m.id === model);
      zdr = privateContext;
    }
    settingsProvider = provider;
  });

  $effect(() => {
    if (privateContext && provider === "openrouter" && !zdr) {
      zdr = true;
    }
  });

  $effect(() => {
    const count = turns.length;
    if (count === 0) return;
    void tick().then(() => {
      if (transcriptEl) {
        transcriptEl.scrollTo({ top: transcriptEl.scrollHeight, behavior: "smooth" });
      }
    });
  });

  function saveKeyConfig() {
    if (persistSession && (isLocalhost || apiKey.trim())) {
      storage.saveByokConfig({
        provider,
        model,
        apiKey: apiKey.trim(),
        baseUrl: isLocalhost ? localhostBaseUrl.trim() || DEFAULT_LOCALHOST_BASE_URL : undefined,
        zdr: provider === "openrouter" ? zdr : undefined,
      });
    } else {
      storage.clearByokConfig();
    }
    showKeySetup = false;
  }

  function clearKey() {
    apiKey = "";
    storage.clearByokConfig();
  }

  function switchProvider(next: AutomatonProviderId) {
    provider = next;
    model = modelCatalog[next][0]?.id ?? "";
    useCustomModel = false;
    if (next === "openrouter" && privateContext) {
      zdr = true;
    }
  }

  function updateCatalog(next: AutomatonModelCatalog) {
    modelCatalog = next;
    storage.saveModelCatalog(next);
  }

  function updateModelPrice(
    prov: AutomatonProviderId,
    idx: number,
    field: "label" | "inputPer1M" | "outputPer1M",
    raw: string,
  ) {
    const list = modelCatalog[prov].map((m, i) => {
      if (i !== idx) return m;
      if (field === "label") return { ...m, label: raw };
      const num = Number(raw);
      return { ...m, [field]: Number.isFinite(num) && num >= 0 ? num : 0 };
    });
    updateCatalog({ ...modelCatalog, [prov]: list });
  }

  function removeModel(prov: AutomatonProviderId, idx: number) {
    if (modelCatalog[prov].length <= 1) return;
    const list = modelCatalog[prov].filter((_, i) => i !== idx);
    updateCatalog({ ...modelCatalog, [prov]: list });
    if (provider === prov && !list.some((m) => m.id === model) && !useCustomModel) {
      model = list[0]!.id;
    }
  }

  function addModelToCatalog() {
    const id = newModelId.trim();
    if (!id) return;
    const label = newModelLabel.trim() || id;
    const inputPer1M = Math.max(0, Number(newModelIn) || 0);
    const outputPer1M = Math.max(0, Number(newModelOut) || 0);
    const existing = modelCatalog[settingsProvider].filter((m) => m.id !== id);
    updateCatalog({
      ...modelCatalog,
      [settingsProvider]: [...existing, { id, label, inputPer1M, outputPer1M }],
    });
    newModelId = "";
    newModelLabel = "";
  }

  function resetProviderModels(prov: AutomatonProviderId) {
    const defaults = DEFAULT_MODEL_CATALOG[prov].map((m) => ({ ...m }));
    updateCatalog({ ...modelCatalog, [prov]: defaults });
    if (provider === prov && !useCustomModel) {
      model = defaults[0]!.id;
    }
  }

  function persistActiveSession(chatId: string, nextTurns: AutomatonChatTurn[], firstPrompt?: string) {
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalThinkingTokens = 0;
    let totalCostUsd = 0;
    let totalDurationMs = 0;
    for (const t of nextTurns) {
      if (t.usage) {
        totalInputTokens += t.usage.inputTokens;
        totalOutputTokens += t.usage.outputTokens;
        totalThinkingTokens += t.usage.thinkingTokens ?? 0;
        totalCostUsd += t.usage.costUsd;
      }
      if (t.durationMs) totalDurationMs += t.durationMs;
    }

    const now = Date.now();
    const prev = sessions.find((s) => s.id === chatId) ?? null;
    const rawTitle = prev?.title || firstPrompt || nextTurns[0]?.content || "Untitled chat";
    const sessionTitle = rawTitle.length > 68 ? `${rawTitle.slice(0, 67)}…` : rawTitle;

    const updated: AutomatonChatSession = {
      id: chatId,
      title: sessionTitle,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      provider,
      model,
      turns: nextTurns,
      totalInputTokens,
      totalOutputTokens,
      totalThinkingTokens,
      totalCostUsd,
      totalDurationMs,
    };

    sessions = [updated, ...sessions.filter((s) => s.id !== chatId)];
    storage.saveChatSessions(sessions);
  }

  function startNewChat() {
    activeChatId = null;
    turns = [];
    promptDraft = "";
  }

  async function selectChatSession(session: AutomatonChatSession) {
    activeChatId = session.id;
    provider = session.provider;
    model = session.model;
    useCustomModel = !modelCatalog[session.provider].some((m) => m.id === session.model);

    const needsLex = session.turns.some(
      (t) => t.role === "assistant" && !t.error && (!t.tokens || t.tokens.length === 0),
    );
    if (needsLex) {
      const { lexAutomatonMarkdown } = await import("./store.ts");
      turns = await Promise.all(
        session.turns.map(async (t) => {
          if (t.role === "assistant" && !t.error && (!t.tokens || t.tokens.length === 0)) {
            return { ...t, tokens: await lexAutomatonMarkdown(t.content) };
          }
          return t;
        }),
      );
    } else {
      turns = [...session.turns];
    }
    showHistory = false;
  }

  function deleteChatSession(id: string) {
    sessions = sessions.filter((s) => s.id !== id);
    storage.saveChatSessions(sessions);
    if (activeChatId === id) {
      activeChatId = null;
      turns = [];
    }
  }

  async function writeClipboard(text: string): Promise<boolean> {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // fallback below
      }
    }
    if (typeof document === "undefined") return false;
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }

  function flashCopied(key: string) {
    copiedKey = key;
    setTimeout(() => {
      if (copiedKey === key) copiedKey = null;
    }, 1600);
  }

  function formatTurnQa(turn: AutomatonChatTurn): string {
    const sections: string[] = [];
    if (turn.prompt) sections.push(`You:\n${turn.prompt}`);
    sections.push(`${title}:\n${turn.content}`);
    return sections.join("\n\n");
  }

  function formatTurnFull(turn: AutomatonChatTurn): string {
    const parts = [formatTurnQa(turn)];
    const metaBits: string[] = [];
    if (turn.durationMs && turn.durationMs > 0) metaBits.push(formatDuration(turn.durationMs));
    if (turn.usage && (turn.usage.inputTokens > 0 || turn.usage.outputTokens > 0)) {
      const thinkStr =
        turn.usage.thinkingTokens > 0
          ? ` (${turn.usage.thinkingTokens.toLocaleString()} thinking)`
          : "";
      metaBits.push(
        `${turn.usage.inputTokens.toLocaleString()} in / ${turn.usage.outputTokens.toLocaleString()} out${thinkStr} · ${formatUsd(turn.usage.costUsd)}`,
      );
    }
    if (metaBits.length > 0) {
      parts.push(`Metrics (${turn.model ?? model}): ${metaBits.join(" · ")}`);
    }
    if (turn.receipts && turn.receipts.length > 0) {
      const receiptsBlock = turn.receipts
        .map(
          (rc, idx) =>
            `${idx + 1}. ${rc.tool} [${rc.ok ? "OK" : "ERROR"}] — ${rc.summary}\n${JSON.stringify(
              { args: rc.args, output: rc.output },
              null,
              2,
            )}`,
        )
        .join("\n\n");
      parts.push(`Tool Calls (${turn.receipts.length}):\n\n${receiptsBlock}`);
    }
    return parts.join("\n\n");
  }

  async function copyTurn(turn: AutomatonChatTurn, mode: "qa" | "full") {
    const text = mode === "qa" ? formatTurnQa(turn) : formatTurnFull(turn);
    if (await writeClipboard(text)) flashCopied(`${turn.id}:${mode}`);
  }

  async function copyChat(session: AutomatonChatSession) {
    if (await writeClipboard(formatChatSessionText(session, title))) {
      flashCopied(`chat:${session.id}`);
    }
  }

  async function copyActiveChat() {
    if (activeSession) {
      await copyChat(activeSession);
      return;
    }
    if (turns.length === 0) return;
    const tempSession: AutomatonChatSession = {
      id: "active",
      title: turns[0]?.content.slice(0, 64) ?? `${title} Chat`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      provider,
      model,
      turns,
      totalInputTokens: activeTotals.inputTokens,
      totalOutputTokens: activeTotals.outputTokens,
      totalThinkingTokens: activeTotals.thinkingTokens,
      totalCostUsd: activeTotals.costUsd,
      totalDurationMs: activeTotals.durationMs,
    };
    if (await writeClipboard(formatChatSessionText(tempSession, title))) {
      flashCopied("chat:active");
    }
  }

  async function copyToolSchema() {
    const payload = JSON.stringify(
      {
        protocol: `WebMCP / @cosmkiwi/automaton (${namespace})`,
        tools: toMcpToolDefinitions(tools),
      },
      null,
      2,
    );
    if (await writeClipboard(payload)) {
      copiedSchema = true;
      setTimeout(() => (copiedSchema = false), 1600);
    }
  }

  function cancelActivePrompt() {
    activeAbortController?.abort();
  }

  async function sendPrompt(text?: string) {
    const query = (text ?? promptDraft).trim();
    if (!query || busy) return;

    if (!hasCredentials) {
      expanded = true;
      showKeySetup = true;
      promptDraft = query;
      return;
    }

    expanded = true;
    showHistory = false;
    showModelSettings = false;
    promptDraft = "";
    busy = true;
    liveElapsedMs = 0;

    const controller = new AbortController();
    activeAbortController = controller;
    const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const timer =
      typeof window !== "undefined"
        ? window.setInterval(() => {
            liveElapsedMs = Math.max(
              0,
              Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt),
            );
          }, 100)
        : null;

    const chatId = activeChatId ?? `chat-${Date.now()}`;
    activeChatId = chatId;

    const history = turns
      .filter((t) => !t.error && !t.cancelled)
      .map((t) => ({ role: t.role, content: t.content }));
    turns = [...turns, { id: `u-${Date.now()}`, role: "user", content: query }];
    persistActiveSession(chatId, turns, query);

    try {
      const [{ runAutomatonTurn }, { lexAutomatonMarkdown }] = await Promise.all([
        import("@cosmkiwi/automaton-core"),
        import("./store.ts"),
      ]);

      const res = await runAutomatonTurn({
        provider,
        model,
        apiKey: apiKey.trim(),
        baseUrl: isLocalhost ? localhostBaseUrl.trim() || DEFAULT_LOCALHOST_BASE_URL : undefined,
        privacy: provider === "openrouter" ? { zdr } : undefined,
        systemPrompt,
        tools,
        verifyDraft,
        maxIterations,
        threadId: chatId,
        abortController: controller,
        history,
        prompt: query,
      });

      if (res.cancelled) {
        turns = [
          ...turns,
          {
            id: `c-${Date.now()}`,
            role: "assistant",
            prompt: query,
            model,
            content: `Cancelled after ${formatDuration(res.durationMs)}.`,
            receipts: res.receipts,
            durationMs: res.durationMs,
            cancelled: true,
          },
        ];
        persistActiveSession(chatId, turns, query);
        return;
      }

      const modelCfg = modelCatalog[provider].find((m) => m.id === model);
      const costUsd = computeTurnCostUsd(res.usage, modelCfg);

      const fallbackReply = res.hitMaxIterations
        ? `Reached the maximum of ${maxIterations} tool steps before writing a final summary. Send "continue" or narrow the question to finish.`
        : "(Completed via tool calls.)";
      const finalReply = res.reply || fallbackReply;
      const tokens = await lexAutomatonMarkdown(finalReply);

      turns = [
        ...turns,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          prompt: query,
          model,
          content: finalReply,
          tokens,
          receipts: res.receipts,
          durationMs: res.durationMs,
          hitMaxIterations: res.hitMaxIterations,
          repaired: res.repaired,
          auditIssues: res.auditIssues,
          usage: { ...res.usage, costUsd },
        },
      ];
      persistActiveSession(chatId, turns, query);
    } catch (err) {
      const elapsed = Math.max(
        0,
        Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt),
      );
      if (controller.signal.aborted) {
        turns = [
          ...turns,
          {
            id: `c-${Date.now()}`,
            role: "assistant",
            prompt: query,
            model,
            content: `Cancelled after ${formatDuration(elapsed)}.`,
            durationMs: elapsed,
            cancelled: true,
          },
        ];
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        const corsHint =
          isLocalhost && /fetch|network|cors|failed/i.test(msg)
            ? "\n\nTip: For browser access to Ollama, set OLLAMA_ORIGINS=* (or enable CORS in LM Studio)."
            : "";
        turns = [
          ...turns,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            prompt: query,
            model,
            content: `Error: ${msg}${corsHint}`,
            durationMs: elapsed,
            error: true,
          },
        ];
      }
      persistActiveSession(chatId, turns, query);
    } finally {
      if (timer !== null) window.clearInterval(timer);
      activeAbortController = null;
      busy = false;
      liveElapsedMs = 0;
    }
  }
</script>

<section class="automaton-card" aria-label={title}>
  <div class="automaton-bar">
    <button
      type="button"
      class="automaton-toggle"
      aria-expanded={expanded}
      onclick={() => (expanded = !expanded)}
    >
      <span class="spark" aria-hidden="true">✦</span>
      <span class="bar-title">{title}</span>
      <span class="bar-sub">{subtitle}</span>
      {#if webMcpActive}
        <span class="mcp-badge" title={`Registered ${tools.length} tools via navigator.modelContext`}>
          WebMCP Active
        </span>
      {/if}
      {#if provider === "openrouter" && zdr}
        <span class="zdr-badge" title="OpenRouter Zero-Data-Retention enabled (data_collection: deny)">
          ZDR
        </span>
      {/if}
    </button>

    <div class="bar-right">
      <button
        type="button"
        class={["mini-btn", showHistory && "btn-active"]}
        onclick={() => {
          expanded = true;
          showHistory = !showHistory;
          if (showHistory) showModelSettings = false;
        }}
      >
        History ({sessions.length})
      </button>
      <button
        type="button"
        class={["mini-btn", showModelSettings && "btn-active"]}
        onclick={() => {
          expanded = true;
          showModelSettings = !showModelSettings;
          if (showModelSettings) {
            settingsProvider = provider;
            showHistory = false;
          }
        }}
      >
        Models &amp; Pricing
      </button>
      <button type="button" class="mini-btn" onclick={() => void copyToolSchema()}>
        {copiedSchema ? "Schema Copied ✓" : "Copy Tool / WebMCP Schema"}
      </button>
      <button
        type="button"
        class={["mini-btn", hasCredentials && "key-ok"]}
        onclick={() => {
          expanded = true;
          showKeySetup = !showKeySetup;
        }}
      >
        {hasCredentials ? `${provider}: ${model}` : "Set API Key (BYOK)"}
      </button>
    </div>
  </div>

  {#if expanded}
    <div class="automaton-body">
      {#if privateContext}
        <div class="privacy-banner" role="note">
          <strong>Private / Local Data Active:</strong> Prompts and tool outputs are sent directly to your selected provider.
          Use <strong>OpenRouter with Strict Privacy (ZDR)</strong> or <strong>Localhost (Ollama / LM Studio)</strong> to keep data off cloud training logs.
        </div>
      {/if}

      {#if showKeySetup || !hasCredentials}
        <div class="byok-box">
          <div class="byok-head">
            <div>
              <strong>Bring Your Own Key (OpenRouter / Gemini / OpenAI / Anthropic / Localhost)</strong>
              <p>
                Calls your chosen provider directly from the browser (key stays in memory /
                <code>sessionStorage</code>, zero backend proxy).
              </p>
            </div>
            {#if apiKey.trim()}
              <button type="button" class="mini-btn danger" onclick={clearKey}>Clear Key</button>
            {/if}
          </div>

          <div class="byok-row">
            <select
              aria-label="LLM Provider"
              value={provider}
              onchange={(e) =>
                switchProvider((e.currentTarget as HTMLSelectElement).value as AutomatonProviderId)}
            >
              {#each ALL_PROVIDERS as p (p)}
                <option value={p}>{PROVIDER_LABELS[p]}</option>
              {/each}
            </select>

            <select
              aria-label="Model preset"
              value={useCustomModel ? "__custom__" : model}
              onchange={(e) => {
                const v = (e.currentTarget as HTMLSelectElement).value;
                if (v === "__custom__") {
                  useCustomModel = true;
                } else {
                  useCustomModel = false;
                  model = v;
                }
              }}
            >
              {#each modelCatalog[provider] as m (m.id)}
                <option value={m.id}>
                  {m.label} (${m.inputPer1M.toFixed(2)} / ${m.outputPer1M.toFixed(2)})
                </option>
              {/each}
              <option value="__custom__">Custom model ID…</option>
            </select>

            {#if useCustomModel}
              <input
                type="text"
                class="model-input"
                aria-label="Custom model ID"
                placeholder="e.g. meta/muse-glimmer-1.5"
                bind:value={model}
              />
            {/if}

            {#if isLocalhost}
              <input
                type="url"
                class="key-input"
                aria-label="Localhost OpenAI-compatible Base URL"
                placeholder={DEFAULT_LOCALHOST_BASE_URL}
                bind:value={localhostBaseUrl}
              />
            {:else}
              <input
                type="password"
                class="key-input"
                placeholder={`Paste ${provider} API key…`}
                bind:value={apiKey}
              />
            {/if}

            {#if provider === "openrouter"}
              <label
                class="sess-chk"
                title="Enforces OpenRouter Zero-Data-Retention (provider.data_collection = deny, zdr = true)"
              >
                <input type="checkbox" bind:checked={zdr} />
                <span>Strict Privacy (ZDR)</span>
              </label>
            {/if}

            <label class="sess-chk">
              <input type="checkbox" bind:checked={persistSession} />
              <span>Keep for tab session</span>
            </label>

            <button type="button" class="send-btn" onclick={saveKeyConfig}>Save</button>
          </div>
        </div>
      {/if}

      {#if showModelSettings}
        <div class="panel-box">
          <div class="panel-head">
            <div>
              <strong>Models &amp; Token Pricing (USD per 1M tokens)</strong>
              <p>Saved locally in your browser. Used for model presets and chat cost estimates.</p>
            </div>
            <div class="panel-head-actions">
              <button
                type="button"
                class="mini-btn"
                onclick={() => resetProviderModels(settingsProvider)}
              >
                Reset {PROVIDER_LABELS[settingsProvider]} Defaults
              </button>
              <button type="button" class="mini-btn" onclick={() => (showModelSettings = false)}>
                Close
              </button>
            </div>
          </div>

          <div class="prov-tabs">
            {#each ALL_PROVIDERS as p (p)}
              <button
                type="button"
                class={["prov-tab", settingsProvider === p && "active"]}
                onclick={() => (settingsProvider = p)}
              >
                {PROVIDER_LABELS[p]} ({modelCatalog[p].length})
              </button>
            {/each}
          </div>

          <div class="model-table-wrap">
            <table class="model-table">
              <thead>
                <tr>
                  <th>Model ID</th>
                  <th>Display Label</th>
                  <th>Input $/1M</th>
                  <th>Output $/1M</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {#each modelCatalog[settingsProvider] as m, idx (m.id)}
                  <tr>
                    <td><code>{m.id}</code></td>
                    <td>
                      <input
                        type="text"
                        class="cell-input"
                        value={m.label}
                        onchange={(e) =>
                          updateModelPrice(
                            settingsProvider,
                            idx,
                            "label",
                            (e.currentTarget as HTMLInputElement).value,
                          )}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        class="cell-num"
                        value={m.inputPer1M}
                        onchange={(e) =>
                          updateModelPrice(
                            settingsProvider,
                            idx,
                            "inputPer1M",
                            (e.currentTarget as HTMLInputElement).value,
                          )}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        class="cell-num"
                        value={m.outputPer1M}
                        onchange={(e) =>
                          updateModelPrice(
                            settingsProvider,
                            idx,
                            "outputPer1M",
                            (e.currentTarget as HTMLInputElement).value,
                          )}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        class="copy-btn danger-txt"
                        disabled={modelCatalog[settingsProvider].length <= 1}
                        title="Remove model"
                        onclick={() => removeModel(settingsProvider, idx)}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>

          <form
            class="add-model-row"
            onsubmit={(e) => {
              e.preventDefault();
              addModelToCatalog();
            }}
          >
            <input
              type="text"
              class="cell-input"
              placeholder="Model ID (e.g. meta/muse-glimmer-1.5)"
              bind:value={newModelId}
            />
            <input
              type="text"
              class="cell-input"
              placeholder="Label (optional)"
              bind:value={newModelLabel}
            />
            <input type="number" step="0.05" min="0" class="cell-num" bind:value={newModelIn} />
            <input type="number" step="0.05" min="0" class="cell-num" bind:value={newModelOut} />
            <button type="submit" class="send-btn" disabled={!newModelId.trim()}>
              + Add Model
            </button>
          </form>
        </div>
      {/if}

      {#if showHistory}
        <div class="panel-box">
          <div class="panel-head">
            <div>
              <strong>Chat History ({sessions.length})</strong>
              <p>Saved locally in your browser. Click a chat to resume it, or start a new one.</p>
            </div>
            <div class="panel-head-actions">
              <button
                type="button"
                class="send-btn"
                onclick={() => {
                  startNewChat();
                  showHistory = false;
                }}
              >
                + New Chat
              </button>
              <button type="button" class="mini-btn" onclick={() => (showHistory = false)}>
                Close
              </button>
            </div>
          </div>

          {#if sessions.length === 0}
            <div class="empty-hist">No saved chats yet.</div>
          {:else}
            <div class="history-list">
              {#each sessions as s (s.id)}
                <div class={["hist-row", s.id === activeChatId && "active"]}>
                  <button
                    type="button"
                    class="hist-main"
                    onclick={() => void selectChatSession(s)}
                  >
                    <div class="hist-title">{s.title}</div>
                    <div class="hist-meta">
                      <span class="hist-badge">{s.model}</span>
                      <span>
                        {formatTokens(s.totalInputTokens)} in · {formatTokens(s.totalOutputTokens)} out
                      </span>
                      <span class="hist-cost">{formatUsd(s.totalCostUsd)}</span>
                      {#if s.totalDurationMs && s.totalDurationMs > 0}
                        <span>· {formatDuration(s.totalDurationMs)}</span>
                      {/if}
                    </div>
                  </button>
                  <div class="hist-actions">
                    <button type="button" class="copy-btn" onclick={() => void copyChat(s)}>
                      {copiedKey === `chat:${s.id}` ? "Copied ✓" : "Copy Chat"}
                    </button>
                    <button
                      type="button"
                      class="copy-btn danger-txt"
                      title="Delete chat"
                      onclick={() => deleteChatSession(s.id)}
                    >
                      ×
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      {#if starterPrompts.length > 0}
        <div class="starters">
          {#each starterPrompts as sp (sp)}
            <button
              type="button"
              class="starter-chip"
              disabled={busy}
              onclick={() => void sendPrompt(sp)}
            >
              {sp}
            </button>
          {/each}
        </div>
      {/if}

      {#if turns.length > 0}
        <div class="chat-stats-bar">
          <div class="chat-stats-left">
            <span class="stat-pill">{model}</span>
            <span class="stat-txt">
              {formatTokens(activeTotals.inputTokens)} in · {formatTokens(activeTotals.outputTokens)} out
              {#if activeTotals.thinkingTokens > 0}
                ({formatTokens(activeTotals.thinkingTokens)} thinking)
              {/if}
            </span>
            <span class="stat-cost">{formatUsd(activeTotals.costUsd)}</span>
            {#if activeTotals.durationMs > 0}
              <span class="stat-txt">· {formatDuration(activeTotals.durationMs)}</span>
            {/if}
          </div>
          <div class="chat-stats-right">
            <button type="button" class="copy-btn" onclick={() => void copyActiveChat()}>
              {copiedKey === `chat:${activeChatId ?? "active"}` ? "Copied Chat ✓" : "Copy Chat"}
            </button>
            <button type="button" class="copy-btn" onclick={startNewChat}>+ New Chat</button>
          </div>
        </div>

        <div class="transcript" bind:this={transcriptEl}>
          {#each turns as turn (turn.id)}
            <div class={["turn", turn.role, turn.error && "err", turn.cancelled && "cancelled"]}>
              <div class="turn-head">
                <div class="turn-role">
                  {turn.role === "user" ? "You" : title}
                  {#if turn.role === "assistant" && turn.durationMs && turn.durationMs > 0}
                    <span class="turn-time">· {formatDuration(turn.durationMs)}</span>
                  {/if}
                  {#if turn.role === "assistant" && turn.usage && (turn.usage.inputTokens > 0 || turn.usage.outputTokens > 0)}
                    <span class="turn-usage">
                      · {formatTokens(turn.usage.inputTokens)} in / {formatTokens(turn.usage.outputTokens)} out
                      {#if turn.usage.thinkingTokens > 0}
                        ({formatTokens(turn.usage.thinkingTokens)} thinking)
                      {/if}
                      · {formatUsd(turn.usage.costUsd)}
                    </span>
                  {/if}
                  {#if turn.repaired}
                    <span class="audit-ok">· Verified (repaired)</span>
                  {/if}
                </div>
                {#if turn.role === "assistant"}
                  <div class="turn-actions">
                    <button
                      type="button"
                      class="copy-btn"
                      onclick={() => void copyTurn(turn, "qa")}
                    >
                      {copiedKey === `${turn.id}:qa` ? "Copied Q&A ✓" : "Copy Q&A"}
                    </button>
                    <button
                      type="button"
                      class="copy-btn"
                      onclick={() => void copyTurn(turn, "full")}
                    >
                      {copiedKey === `${turn.id}:full` ? "Copied Full ✓" : "Copy Full"}
                    </button>
                  </div>
                {/if}
              </div>

              {#if turn.role === "assistant" && !turn.error && turn.tokens && turn.tokens.length > 0}
                <div class="turn-md">
                  <AutomatonMarkdown tokens={turn.tokens} {allowedSchemes} {onLinkClick} />
                </div>
              {:else}
                <div class="turn-text">{turn.content}</div>
              {/if}

              {#if turn.auditIssues && turn.auditIssues.length > 0}
                <div class="audit-warn">
                  <strong>Verification warning:</strong> {turn.auditIssues.join(" ")}
                </div>
              {/if}

              {#if turn.hitMaxIterations}
                <div class="max-iter-notice">
                  Reached max tool steps ({maxIterations}) — ask "continue" or narrow the query to finish.
                </div>
              {/if}

              {#if turn.receipts && turn.receipts.length > 0}
                <details class="receipts">
                  <summary>
                    {turn.receipts.length} deterministic tool call{turn.receipts.length === 1 ? "" : "s"}
                  </summary>
                  <div class="receipt-list">
                    {#each turn.receipts as rc (rc.id)}
                      <div class="receipt-item">
                        <div class="rc-head">
                          <code>{rc.tool}</code>
                          <span class={["rc-status", rc.ok ? "ok" : "fail"]}>
                            {rc.ok ? "OK" : "ERROR"}
                          </span>
                          <span class="rc-sum">{rc.summary}</span>
                        </div>
                        <pre class="rc-json">{JSON.stringify({ args: rc.args, output: rc.output }, null, 2)}</pre>
                      </div>
                    {/each}
                  </div>
                </details>
              {/if}
            </div>
          {/each}
        </div>
      {/if}

      <form
        class="prompt-row"
        onsubmit={(e) => {
          e.preventDefault();
          void sendPrompt();
        }}
      >
        <input
          type="text"
          class="prompt-input"
          {placeholder}
          bind:value={promptDraft}
          disabled={busy}
        />
        {#if busy}
          <span class="live-timer" aria-live="polite">
            Thinking… {formatDuration(liveElapsedMs)}
          </span>
          <button type="button" class="cancel-btn" onclick={cancelActivePrompt}>Cancel</button>
        {:else}
          <button type="submit" class="send-btn" disabled={!promptDraft.trim()}>Ask</button>
        {/if}
      </form>
    </div>
  {/if}
</section>

<style>
  .automaton-card {
    border: 1px solid var(--automaton-border, rgba(129, 140, 248, 0.32));
    border-radius: 12px;
    background: var(
      --automaton-bg,
      linear-gradient(135deg, rgba(15, 23, 42, 0.85), rgba(30, 27, 75, 0.45))
    );
    overflow: hidden;
  }

  .automaton-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 9px 14px;
  }

  .automaton-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border: none;
    background: transparent;
    color: var(--automaton-heading, #f8fafc);
    cursor: pointer;
    padding: 2px 0;
  }

  .spark {
    color: var(--automaton-accent, #38bdf8);
    font-size: 0.95rem;
  }

  .bar-title {
    font-size: 0.82rem;
    font-weight: 800;
  }

  .bar-sub {
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .mcp-badge,
  .zdr-badge {
    font-size: 0.64rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 2px 7px;
    border-radius: 999px;
  }

  .mcp-badge {
    background: rgba(16, 185, 129, 0.18);
    border: 1px solid rgba(16, 185, 129, 0.45);
    color: #6ee7b7;
  }

  .zdr-badge {
    background: rgba(56, 189, 248, 0.16);
    border: 1px solid rgba(56, 189, 248, 0.45);
    color: #7dd3fc;
  }

  .bar-right {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .mini-btn {
    border: 1px solid rgba(148, 163, 184, 0.28);
    background: rgba(2, 6, 23, 0.72);
    color: #cbd5e1;
    font-size: 0.7rem;
    font-weight: 600;
    padding: 5px 9px;
    border-radius: 7px;
    cursor: pointer;
  }

  .mini-btn:hover {
    border-color: rgba(148, 163, 184, 0.55);
    color: #ffffff;
  }

  .mini-btn.btn-active {
    border-color: rgba(56, 189, 248, 0.7);
    background: rgba(14, 116, 144, 0.25);
    color: #e0f2fe;
  }

  .mini-btn.key-ok {
    border-color: rgba(16, 185, 129, 0.48);
    color: #6ee7b7;
  }

  .mini-btn.danger {
    border-color: rgba(248, 113, 113, 0.5);
    color: #fca5a5;
  }

  .automaton-body {
    border-top: 1px solid rgba(148, 163, 184, 0.16);
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .privacy-banner {
    font-size: 0.73rem;
    line-height: 1.45;
    padding: 8px 11px;
    border-radius: 8px;
    background: rgba(245, 158, 11, 0.12);
    border: 1px solid rgba(245, 158, 11, 0.38);
    color: #fde68a;
  }

  .byok-box,
  .panel-box {
    background: rgba(2, 6, 23, 0.6);
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 10px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .byok-head,
  .panel-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
    font-size: 0.76rem;
    color: #f8fafc;
  }

  .byok-head p,
  .panel-head p {
    margin: 2px 0 0;
    font-size: 0.71rem;
    color: #94a3b8;
  }

  .panel-head-actions {
    display: flex;
    gap: 6px;
  }

  .byok-row,
  .add-model-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
  }

  .byok-row select,
  .byok-row input[type="text"],
  .byok-row input[type="password"],
  .byok-row input[type="url"],
  .cell-input,
  .cell-num,
  .prompt-input {
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(148, 163, 184, 0.28);
    color: #f8fafc;
    font-size: 0.74rem;
    padding: 6px 9px;
    border-radius: 7px;
  }

  .key-input,
  .model-input {
    flex: 1 1 180px;
  }

  .cell-num {
    width: 78px;
  }

  .sess-chk {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.72rem;
    color: #cbd5e1;
    cursor: pointer;
  }

  .prov-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .prov-tab {
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(15, 23, 42, 0.7);
    color: #cbd5e1;
    font-size: 0.7rem;
    padding: 4px 9px;
    border-radius: 6px;
    cursor: pointer;
  }

  .prov-tab.active {
    border-color: rgba(56, 189, 248, 0.7);
    background: rgba(14, 116, 144, 0.3);
    color: #f8fafc;
  }

  .model-table-wrap {
    overflow-x: auto;
  }

  .model-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.72rem;
    color: #e2e8f0;
  }

  .model-table th,
  .model-table td {
    padding: 4px 6px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.14);
    text-align: left;
  }

  .starters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .starter-chip {
    border: 1px solid rgba(56, 189, 248, 0.35);
    background: rgba(14, 116, 144, 0.16);
    color: #bae6fd;
    font-size: 0.71rem;
    padding: 4px 10px;
    border-radius: 999px;
    cursor: pointer;
  }

  .starter-chip:hover:not(:disabled) {
    background: rgba(14, 116, 144, 0.32);
    color: #ffffff;
  }

  .chat-stats-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 8px;
    background: rgba(2, 6, 23, 0.52);
    border: 1px solid rgba(148, 163, 184, 0.18);
    font-size: 0.72rem;
  }

  .chat-stats-left,
  .chat-stats-right,
  .turn-actions,
  .hist-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .stat-pill,
  .hist-badge {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.68rem;
    padding: 2px 6px;
    border-radius: 5px;
    background: rgba(56, 189, 248, 0.14);
    color: #7dd3fc;
  }

  .stat-txt {
    color: #94a3b8;
  }

  .stat-cost,
  .hist-cost {
    color: #6ee7b7;
    font-weight: 700;
  }

  .transcript {
    max-height: 460px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 9px;
    padding-right: 2px;
  }

  .turn {
    padding: 10px 12px;
    border-radius: 9px;
    border: 1px solid rgba(148, 163, 184, 0.18);
    background: rgba(15, 23, 42, 0.78);
    font-size: 0.78rem;
    line-height: 1.5;
    color: var(--automaton-text, #e2e8f0);
  }

  .turn.user {
    background: rgba(30, 41, 59, 0.65);
    border-color: rgba(56, 189, 248, 0.25);
  }

  .turn.err {
    border-color: rgba(248, 113, 113, 0.45);
    color: #fecaca;
  }

  .turn.cancelled {
    border-color: rgba(251, 191, 36, 0.35);
    color: #fde68a;
  }

  .turn-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    margin-bottom: 5px;
  }

  .turn-role {
    font-size: 0.71rem;
    font-weight: 700;
    color: #cbd5e1;
  }

  .turn-time,
  .turn-usage {
    font-weight: 500;
    color: #94a3b8;
  }

  .audit-ok {
    color: #6ee7b7;
    font-weight: 600;
  }

  .audit-warn,
  .max-iter-notice {
    margin-top: 7px;
    padding: 6px 9px;
    border-radius: 7px;
    font-size: 0.72rem;
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.35);
    color: #fde68a;
  }

  .turn-text {
    white-space: pre-wrap;
  }

  .receipts {
    margin-top: 8px;
    border-top: 1px solid rgba(148, 163, 184, 0.14);
    padding-top: 6px;
    font-size: 0.72rem;
    color: #94a3b8;
  }

  .receipts summary {
    cursor: pointer;
    color: #7dd3fc;
    font-weight: 600;
  }

  .receipt-list {
    margin-top: 6px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .receipt-item {
    background: rgba(2, 6, 23, 0.72);
    border: 1px solid rgba(148, 163, 184, 0.18);
    border-radius: 7px;
    padding: 7px 9px;
  }

  .rc-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 4px;
  }

  .rc-status {
    font-size: 0.64rem;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 4px;
  }

  .rc-status.ok {
    background: rgba(16, 185, 129, 0.2);
    color: #6ee7b7;
  }

  .rc-status.fail {
    background: rgba(248, 113, 113, 0.2);
    color: #fca5a5;
  }

  .rc-json {
    margin: 0;
    max-height: 180px;
    overflow: auto;
    font-size: 0.69rem;
    color: #cbd5e1;
  }

  .history-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 240px;
    overflow-y: auto;
  }

  .hist-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 9px;
    border-radius: 7px;
    border: 1px solid rgba(148, 163, 184, 0.18);
    background: rgba(15, 23, 42, 0.65);
  }

  .hist-row.active {
    border-color: rgba(56, 189, 248, 0.55);
  }

  .hist-main {
    flex: 1;
    text-align: left;
    border: none;
    background: transparent;
    color: #f8fafc;
    cursor: pointer;
    padding: 0;
  }

  .hist-title {
    font-size: 0.74rem;
    font-weight: 600;
  }

  .hist-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 3px;
    font-size: 0.68rem;
    color: #94a3b8;
  }

  .empty-hist {
    font-size: 0.73rem;
    color: #94a3b8;
  }

  .copy-btn {
    border: 1px solid rgba(148, 163, 184, 0.24);
    background: rgba(2, 6, 23, 0.65);
    color: #cbd5e1;
    font-size: 0.67rem;
    padding: 3px 7px;
    border-radius: 5px;
    cursor: pointer;
  }

  .copy-btn:hover:not(:disabled) {
    border-color: rgba(148, 163, 184, 0.55);
    color: #ffffff;
  }

  .danger-txt {
    color: #fca5a5;
  }

  .prompt-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .prompt-input {
    flex: 1;
  }

  .live-timer {
    font-size: 0.72rem;
    color: #7dd3fc;
    white-space: nowrap;
  }

  .send-btn,
  .cancel-btn {
    border: none;
    border-radius: 7px;
    font-size: 0.74rem;
    font-weight: 700;
    padding: 6px 13px;
    cursor: pointer;
  }

  .send-btn {
    background: #0284c7;
    color: #ffffff;
  }

  .send-btn:hover:not(:disabled) {
    background: #0369a1;
  }

  .send-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .cancel-btn {
    background: rgba(239, 68, 68, 0.22);
    border: 1px solid rgba(248, 113, 113, 0.5);
    color: #fecaca;
  }
</style>
