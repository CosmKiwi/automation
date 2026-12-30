<script lang="ts">
  import type { Token, Tokens } from "marked";
  import AutomationMarkdown from "./AutomationMarkdown.svelte";

  interface Props {
    tokens: Token[];
    /**
     * Explicit URL protocol allowlist (defaults to `["http:", "https:"]`).
     * Safe in-page `#anchor` links are always allowed.
     */
    allowedSchemes?: readonly string[];
    /** Optional custom link click handler (e.g. jump to `#row-123` or a catchment). */
    onLinkClick?: (href: string, text: string, event: MouseEvent) => void;
  }

  let {
    tokens,
    allowedSchemes = ["http:", "https:"],
    onLinkClick,
  }: Props = $props();

  function safeHref(raw: unknown): { href: string; isAnchor: boolean } | null {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("#")) {
      return /^#[a-zA-Z0-9_.:-]+$/.test(trimmed) ? { href: trimmed, isAnchor: true } : null;
    }
    try {
      const url = new URL(trimmed);
      if (allowedSchemes.includes(url.protocol)) {
        return { href: url.href, isAnchor: false };
      }
      return null;
    } catch {
      return null;
    }
  }

  function childTokens(token: Token): Token[] | null {
    if ("tokens" in token && Array.isArray(token.tokens) && token.tokens.length > 0) {
      return token.tokens as Token[];
    }
    return null;
  }
</script>

{#each tokens as token, idx (idx)}
  {#if token.type === "space"}
    <!-- block spacing handled via CSS -->
  {:else if token.type === "paragraph"}
    {@const p = token as Tokens.Paragraph}
    <p class="md-p">
      {#if p.tokens && p.tokens.length > 0}
        <AutomationMarkdown tokens={p.tokens} {allowedSchemes} {onLinkClick} />
      {:else}
        {p.text}
      {/if}
    </p>
  {:else if token.type === "heading"}
    {@const h = token as Tokens.Heading}
    <div class={["md-h", `md-h${Math.min(Math.max(h.depth, 1), 6)}`]}>
      {#if h.tokens && h.tokens.length > 0}
        <AutomationMarkdown tokens={h.tokens} {allowedSchemes} {onLinkClick} />
      {:else}
        {h.text}
      {/if}
    </div>
  {:else if token.type === "list"}
    {@const l = token as Tokens.List}
    {#if l.ordered}
      <ol class="md-list md-ol" start={typeof l.start === "number" ? l.start : 1}>
        {#each l.items as item, iIdx (iIdx)}
          <li class="md-li">
            {#if item.tokens && item.tokens.length > 0}
              <AutomationMarkdown tokens={item.tokens} {allowedSchemes} {onLinkClick} />
            {:else}
              {item.text}
            {/if}
          </li>
        {/each}
      </ol>
    {:else}
      <ul class="md-list md-ul">
        {#each l.items as item, iIdx (iIdx)}
          <li class="md-li">
            {#if item.tokens && item.tokens.length > 0}
              <AutomationMarkdown tokens={item.tokens} {allowedSchemes} {onLinkClick} />
            {:else}
              {item.text}
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  {:else if token.type === "blockquote"}
    {@const bq = token as Tokens.Blockquote}
    <blockquote class="md-quote">
      {#if bq.tokens && bq.tokens.length > 0}
        <AutomationMarkdown tokens={bq.tokens} {allowedSchemes} {onLinkClick} />
      {:else}
        {bq.text}
      {/if}
    </blockquote>
  {:else if token.type === "code"}
    {@const c = token as Tokens.Code}
    <pre class="md-pre"><code>{c.text}</code></pre>
  {:else if token.type === "table"}
    {@const t = token as Tokens.Table}
    <div class="md-table-wrap">
      <table class="md-table">
        <thead>
          <tr>
            {#each t.header as cell, cIdx (cIdx)}
              <th style:text-align={t.align[cIdx] ?? undefined}>
                {#if cell.tokens && cell.tokens.length > 0}
                  <AutomationMarkdown tokens={cell.tokens} {allowedSchemes} {onLinkClick} />
                {:else}
                  {cell.text}
                {/if}
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each t.rows as row, rIdx (rIdx)}
            <tr>
              {#each row as cell, cIdx (cIdx)}
                <td style:text-align={t.align[cIdx] ?? undefined}>
                  {#if cell.tokens && cell.tokens.length > 0}
                    <AutomationMarkdown tokens={cell.tokens} {allowedSchemes} {onLinkClick} />
                  {:else}
                    {cell.text}
                  {/if}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if token.type === "hr"}
    <hr class="md-hr" />
  {:else if token.type === "strong"}
    {@const s = token as Tokens.Strong}
    <strong class="md-strong">
      {#if s.tokens && s.tokens.length > 0}
        <AutomationMarkdown tokens={s.tokens} {allowedSchemes} {onLinkClick} />
      {:else}
        {s.text}
      {/if}
    </strong>
  {:else if token.type === "em"}
    {@const e = token as Tokens.Em}
    <em class="md-em">
      {#if e.tokens && e.tokens.length > 0}
        <AutomationMarkdown tokens={e.tokens} {allowedSchemes} {onLinkClick} />
      {:else}
        {e.text}
      {/if}
    </em>
  {:else if token.type === "del"}
    {@const d = token as Tokens.Del}
    <del>
      {#if d.tokens && d.tokens.length > 0}
        <AutomationMarkdown tokens={d.tokens} {allowedSchemes} {onLinkClick} />
      {:else}
        {d.text}
      {/if}
    </del>
  {:else if token.type === "codespan"}
    {@const cs = token as Tokens.Codespan}
    <code class="md-code">{cs.text}</code>
  {:else if token.type === "link"}
    {@const lk = token as Tokens.Link}
    {@const safe = safeHref(lk.href)}
    {#if safe}
      <a
        class="md-link"
        href={safe.href}
        target={safe.isAnchor || onLinkClick ? undefined : "_blank"}
        rel={safe.isAnchor || onLinkClick ? undefined : "noopener noreferrer"}
        onclick={(e) => {
          if (onLinkClick) onLinkClick(safe.href, lk.text, e);
        }}
      >
        {#if lk.tokens && lk.tokens.length > 0}
          <AutomationMarkdown tokens={lk.tokens} {allowedSchemes} {onLinkClick} />
        {:else}
          {lk.text}
        {/if}
      </a>
    {:else if lk.tokens && lk.tokens.length > 0}
      <AutomationMarkdown tokens={lk.tokens} {allowedSchemes} {onLinkClick} />
    {:else}
      {lk.text}
    {/if}
  {:else if token.type === "br"}
    <br />
  {:else if token.type === "escape"}
    {@const esc = token as Tokens.Escape}
    {esc.text}
  {:else if token.type === "text"}
    {@const kids = childTokens(token)}
    {#if kids}
      <AutomationMarkdown tokens={kids} {allowedSchemes} {onLinkClick} />
    {:else}
      {(token as Tokens.Text).text}
    {/if}
  {:else if token.type === "html"}
    <!-- Never use {@html}: render raw HTML tokens safely as escaped text -->
    {token.raw}
  {:else}
    {"text" in token && typeof token.text === "string" ? token.text : token.raw}
  {/if}
{/each}

<style>
  .md-p {
    margin: 0 0 0.55em;
    color: var(--automation-text, #e2e8f0);
  }

  .md-p:last-child {
    margin-bottom: 0;
  }

  .md-h {
    font-weight: 700;
    color: var(--automation-heading, #f8fafc);
    margin: 0.65em 0 0.35em;
    line-height: 1.3;
  }

  .md-h:first-child {
    margin-top: 0;
  }

  .md-h1 {
    font-size: 0.96rem;
  }

  .md-h2 {
    font-size: 0.88rem;
  }

  .md-h3,
  .md-h4,
  .md-h5,
  .md-h6 {
    font-size: 0.8rem;
  }

  .md-list {
    margin: 0.25em 0 0.6em;
    padding-left: 1.35em;
    color: var(--automation-text, #e2e8f0);
  }

  .md-list:last-child {
    margin-bottom: 0;
  }

  .md-li {
    margin: 0.18em 0;
  }

  .md-li > :global(.md-p) {
    margin: 0;
  }

  .md-strong {
    font-weight: 700;
    color: var(--automation-heading, #f8fafc);
  }

  .md-em {
    font-style: italic;
  }

  .md-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.72rem;
    background: rgba(2, 6, 23, 0.78);
    border: 1px solid rgba(148, 163, 184, 0.22);
    color: #7dd3fc;
    padding: 0.08em 0.35em;
    border-radius: 4px;
  }

  .md-pre {
    margin: 0.45em 0;
    padding: 8px 10px;
    border-radius: 7px;
    background: rgba(2, 6, 23, 0.85);
    border: 1px solid rgba(148, 163, 184, 0.2);
    overflow-x: auto;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.71rem;
    color: #cbd5e1;
  }

  .md-quote {
    margin: 0.45em 0;
    padding: 4px 10px;
    border-left: 3px solid rgba(56, 189, 248, 0.55);
    background: rgba(2, 6, 23, 0.45);
    color: #cbd5e1;
  }

  .md-table-wrap {
    margin: 0.5em 0;
    overflow-x: auto;
  }

  .md-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.73rem;
  }

  .md-table th,
  .md-table td {
    border: 1px solid rgba(148, 163, 184, 0.2);
    padding: 4px 8px;
  }

  .md-table th {
    background: rgba(2, 6, 23, 0.75);
    color: #f8fafc;
    font-weight: 700;
  }

  .md-hr {
    border: none;
    border-top: 1px solid rgba(148, 163, 184, 0.22);
    margin: 0.6em 0;
  }

  .md-link {
    color: var(--automation-accent, #38bdf8);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .md-link:hover {
    color: #7dd3fc;
  }
</style>
