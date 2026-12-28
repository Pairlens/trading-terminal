// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How each agent is told where Pairlens is. Checked against the makers' own
 * pages in December 2026:
 *
 *   Claude Code  https://code.claude.com/docs/en/mcp
 *   Codex        https://learn.chatgpt.com/docs/extend/mcp
 *   Grok Build   https://docs.grok.com/build/agents-window/mcp.md
 *
 * Grok Build is what Cursor has been called since 30 November 2026, and it
 * still reads Cursor's file. Claude and ChatGPT themselves are not here: they
 * reach an MCP server through the internet, and this one is not on it.
 */
import type { AgentApp } from './connected'

export type AgentSetup = {
  /** A file to put it in, or null for a line to run in a terminal. */
  file: string | null
  text: string
}

/** Names of products, so they read the same in every language. */
export const APP_NAMES: Record<Exclude<AgentApp, 'other'>, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  'grok-build': 'Grok Build (Cursor)',
}

export function agentSetup(
  app: AgentApp,
  port: number,
  token: string,
  /** It knows an older Pairlens, which Claude Code will not write over. */
  again = false,
): AgentSetup {
  const url = `http://127.0.0.1:${port}/mcp`
  switch (app) {
    case 'claude-code': {
      const add = `claude mcp add --transport http --scope user pairlens ${url} --header "Authorization: Bearer ${token}"`
      return {
        file: null,
        text: again ? `claude mcp remove --scope user pairlens\n${add}` : add,
      }
    }
    case 'codex':
      return {
        file: '~/.codex/config.toml',
        text: [
          '[mcp_servers.pairlens]',
          `url = "${url}"`,
          `http_headers = { Authorization = "Bearer ${token}" }`,
        ].join('\n'),
      }
    case 'grok-build':
      return { file: '~/.cursor/mcp.json', text: asJson(url, token) }
    case 'other':
      return { file: null, text: asJson(url, token) }
  }
}

const asJson = (url: string, token: string): string =>
  JSON.stringify(
    {
      mcpServers: {
        pairlens: { url, headers: { Authorization: `Bearer ${token}` } },
      },
    },
    null,
    2,
  )
