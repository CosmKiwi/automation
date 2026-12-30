import {
  ALL_PROVIDERS,
  DEFAULT_LOCALHOST_BASE_URL,
  cloneDefaultCatalog,
  formatDuration,
  formatUsd,
  type AutomationModelCatalog,
  type AutomationProviderId,
  type AutomationToolReceipt,
  type AutomationTurnUsage,
} from "@cosmkiwi/automation-core";
import type { Token } from "marked";

export type AutomationMarkdownToken = Token;

export interface AutomationChatTurn {
  id: string;
  role: "user" | "assistant";
  content: string;
  tokens?: AutomationMarkdownToken[];
  prompt?: string;
  receipts?: AutomationToolReceipt[];
  error?: boolean;
  cancelled?: boolean;
  hitMaxIterations?: boolean;
  repaired?: boolean;
  auditIssues?: string[];
  model?: string;
  durationMs?: number;
  usage?: AutomationTurnUsage & { costUsd: number };
}

export interface AutomationChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  provider: AutomationProviderId;
  model: string;
  turns: AutomationChatTurn[];
  totalInputTokens: number;
  totalOutputTokens: number;
  totalThinkingTokens?: number;
  totalCostUsd: number;
  totalDurationMs?: number;
}

export interface AutomationByokSessionConfig {
  provider: AutomationProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string;
  zdr?: boolean;
}

export const MAX_SAVED_CHATS = 40;

/**
 * Strictly lazy-load `marked` only when lexing an assistant response or hydrating a saved session.
 * Guarantees 0 bytes of Markdown parser code on initial app load.
 */
export async function lexAutomationMarkdown(text: string): Promise<AutomationMarkdownToken[]> {
  if (!text) return [];
  const { Lexer } = await import("marked");
  return Lexer.lex(text, { gfm: true, breaks: false });
}

export interface AutomationStorage {
  loadByokConfig(): Partial<AutomationByokSessionConfig> | null;
  saveByokConfig(cfg: AutomationByokSessionConfig): void;
  clearByokConfig(): void;
  loadModelCatalog(): AutomationModelCatalog;
  saveModelCatalog(catalog: AutomationModelCatalog): void;
  loadChatSessions(): AutomationChatSession[];
  saveChatSessions(sessions: AutomationChatSession[]): void;
}

/**
 * Create namespaced browser storage helpers so multiple CosmKiwi apps on the same
 * origin (e.g. `cosm.kiwi/prism/`, `cosm.kiwi/nz-weather/`, `cosm.kiwi/hansard/`)
 * never collide on BYOK configs, model catalogs, or chat histories.
 */
export function createAutomationStorage(namespace: string): AutomationStorage {
  const safeNs = namespace.trim().replace(/[^a-zA-Z0-9_-]/g, "_") || "automation";
  const byokKey = `${safeNs}_byok_config_v1`;
  const modelsKey = `${safeNs}_models_v1`;
  const chatsKey = `${safeNs}_chats_v1`;

  return {
    loadByokConfig(): Partial<AutomationByokSessionConfig> | null {
      if (typeof window === "undefined") return null;
      try {
        const raw = window.sessionStorage.getItem(byokKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<AutomationByokSessionConfig>;
        return {
          ...(parsed.provider && ALL_PROVIDERS.includes(parsed.provider)
            ? { provider: parsed.provider }
            : {}),
          ...(typeof parsed.model === "string" ? { model: parsed.model } : {}),
          ...(typeof parsed.apiKey === "string" ? { apiKey: parsed.apiKey } : {}),
          ...(typeof parsed.baseUrl === "string" ? { baseUrl: parsed.baseUrl } : {}),
          ...(typeof parsed.zdr === "boolean" ? { zdr: parsed.zdr } : {}),
        };
      } catch {
        return null;
      }
    },

    saveByokConfig(cfg: AutomationByokSessionConfig): void {
      if (typeof window === "undefined") return;
      try {
        window.sessionStorage.setItem(
          byokKey,
          JSON.stringify({
            provider: cfg.provider,
            model: cfg.model,
            apiKey: cfg.apiKey,
            ...(cfg.baseUrl ? { baseUrl: cfg.baseUrl } : {}),
            ...(cfg.zdr !== undefined ? { zdr: cfg.zdr } : {}),
          }),
        );
      } catch {
        // ignore storage errors
      }
    },

    clearByokConfig(): void {
      if (typeof window === "undefined") return;
      try {
        window.sessionStorage.removeItem(byokKey);
      } catch {
        // ignore storage errors
      }
    },

    loadModelCatalog(): AutomationModelCatalog {
      const defaults = cloneDefaultCatalog();
      if (typeof window === "undefined") return defaults;
      try {
        const raw = window.localStorage.getItem(modelsKey);
        if (!raw) return defaults;
        const parsed = JSON.parse(raw) as Partial<AutomationModelCatalog>;
        for (const p of ALL_PROVIDERS) {
          const list = parsed[p];
          if (Array.isArray(list) && list.length > 0) {
            defaults[p] = list
              .filter((m) => m && typeof m.id === "string" && m.id.trim().length > 0)
              .map((m) => ({
                id: m.id.trim(),
                label:
                  typeof m.label === "string" && m.label.trim() ? m.label.trim() : m.id.trim(),
                inputPer1M: Number.isFinite(Number(m.inputPer1M))
                  ? Math.max(0, Number(m.inputPer1M))
                  : 0,
                outputPer1M: Number.isFinite(Number(m.outputPer1M))
                  ? Math.max(0, Number(m.outputPer1M))
                  : 0,
                ...(Array.isArray(m.schedules) ? { schedules: m.schedules } : {}),
              }));
          }
        }
      } catch {
        // ignore storage errors
      }
      return defaults;
    },

    saveModelCatalog(catalog: AutomationModelCatalog): void {
      if (typeof window === "undefined") return;
      try {
        window.localStorage.setItem(modelsKey, JSON.stringify(catalog));
      } catch {
        // ignore storage errors
      }
    },

    loadChatSessions(): AutomationChatSession[] {
      if (typeof window === "undefined") return [];
      try {
        const raw = window.localStorage.getItem(chatsKey);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
          .filter((s) => s && typeof s.id === "string" && Array.isArray(s.turns))
          .slice(0, MAX_SAVED_CHATS) as AutomationChatSession[];
      } catch {
        return [];
      }
    },

    saveChatSessions(sessions: AutomationChatSession[]): void {
      if (typeof window === "undefined") return;
      try {
        // Strip transient parsed Markdown AST tokens before persisting to keep localStorage compact
        const serializable = serializeChatSessions(sessions);
        window.localStorage.setItem(chatsKey, JSON.stringify(serializable));
      } catch {
        // ignore storage quota errors
      }
    },
  };
}

export function serializeChatSessions(
  sessions: readonly AutomationChatSession[],
): AutomationChatSession[] {
  return sessions.slice(0, MAX_SAVED_CHATS).map((s) => ({
    ...s,
    turns: s.turns.map(({ tokens: _t, ...rest }) => rest),
  }));
}

export function formatChatSessionText(
  session: AutomationChatSession,
  assistantLabel: string = "Automation",
): string {
  const thinkingPart =
    session.totalThinkingTokens && session.totalThinkingTokens > 0
      ? ` (${session.totalThinkingTokens.toLocaleString()} thinking)`
      : "";
  const headerLines = [
    `# ${session.title}`,
    `Model: ${session.provider} / ${session.model}`,
    `Tokens: ${session.totalInputTokens.toLocaleString()} in / ${session.totalOutputTokens.toLocaleString()} out${thinkingPart}`,
    `Total Cost: ${formatUsd(session.totalCostUsd)}`,
  ];
  if (session.totalDurationMs && session.totalDurationMs > 0) {
    headerLines.push(`Total Response Time: ${formatDuration(session.totalDurationMs)}`);
  }
  const header = headerLines.join("\n");

  const body = session.turns
    .map((t) => {
      const who = t.role === "user" ? "You" : `${assistantLabel}${t.model ? ` (${t.model})` : ""}`;
      const metaBits: string[] = [];
      if (t.durationMs && t.durationMs > 0) metaBits.push(formatDuration(t.durationMs));
      if (t.usage && (t.usage.inputTokens > 0 || t.usage.outputTokens > 0)) {
        const thinkStr =
          t.usage.thinkingTokens > 0 ? ` (${t.usage.thinkingTokens.toLocaleString()} thinking)` : "";
        metaBits.push(
          `${t.usage.inputTokens.toLocaleString()} in / ${t.usage.outputTokens.toLocaleString()} out${thinkStr} · ${formatUsd(t.usage.costUsd)}`,
        );
      }
      const meta = metaBits.length > 0 ? ` [${metaBits.join(" · ")}]` : "";
      return `${who}${meta}:\n${t.content}`;
    })
    .join("\n\n---\n\n");

  return `${header}\n\n${body}`;
}

export { DEFAULT_LOCALHOST_BASE_URL };
