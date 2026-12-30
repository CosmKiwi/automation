import type { AutomationHistoryMessage, AutomationPruneOptions } from "./types.ts";

export const DEFAULT_MAX_HISTORY_MESSAGES = 10;
export const DEFAULT_MAX_PAYLOAD_CHARS = 4096;

/**
 * Compact an oversized JSON or text payload down to a concise summary so
 * multi-turn chats and repair passes do not balloon input token spend.
 */
export function compactPayload(
  raw: string,
  maxChars: number = DEFAULT_MAX_PAYLOAD_CHARS,
  summarize?: (raw: string, meta?: { role?: string; toolName?: string }) => string,
  meta?: { role?: string; toolName?: string },
): string {
  if (raw.length <= maxChars) return raw;
  if (summarize) {
    return summarize(raw, meta);
  }

  // Try structured JSON compaction first
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return JSON.stringify({
          _status: "PRUNED",
          originalChars: raw.length,
          count: parsed.length,
          sample: parsed.slice(0, 5),
        });
      }
      if (parsed && typeof parsed === "object") {
        const obj = parsed as Record<string, unknown>;
        const listKey = ["records", "results", "rows", "items"].find((k) =>
          Array.isArray(obj[k]),
        );
        if (listKey) {
          const arr = obj[listKey] as unknown[];
          return JSON.stringify({
            _status: "PRUNED",
            originalChars: raw.length,
            summary: `${arr.length} ${listKey}`,
            keys: Object.keys(obj),
            sample: arr.slice(0, 5),
          });
        }
        return JSON.stringify({
          _status: "PRUNED",
          originalChars: raw.length,
          keys: Object.keys(obj),
          preview: trimmed.slice(0, Math.min(600, Math.floor(maxChars / 2))),
        });
      }
    } catch {
      // fall through to plain-text truncation
    }
  }

  const headLen = Math.max(200, Math.floor(maxChars * 0.65));
  const tailLen = Math.max(100, Math.floor(maxChars * 0.2));
  const omitted = raw.length - headLen - tailLen;
  if (omitted <= 0) return raw;
  return `${raw.slice(0, headLen)}\n\n[PRUNED: ${omitted.toLocaleString()} chars omitted]\n\n${raw.slice(-tailLen)}`;
}

/**
 * Window and compact prior conversation turns before sending them to the LLM.
 * Never mutates the caller's input array.
 */
export function pruneToolHistory(
  history: readonly AutomationHistoryMessage[],
  options?: AutomationPruneOptions,
): AutomationHistoryMessage[] {
  const maxMessages = options?.maxMessages ?? DEFAULT_MAX_HISTORY_MESSAGES;
  const maxPayloadChars = options?.maxPayloadChars ?? DEFAULT_MAX_PAYLOAD_CHARS;

  const sliced = maxMessages > 0 ? history.slice(-maxMessages) : [];
  return sliced.map((msg) => ({
    role: msg.role,
    content: compactPayload(msg.content, maxPayloadChars, options?.summarize, {
      role: msg.role,
    }),
  }));
}
