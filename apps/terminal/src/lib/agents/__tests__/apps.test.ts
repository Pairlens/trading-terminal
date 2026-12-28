// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { agentSetup } from '../apps'
import { AGENT_APPS } from '../connected'

const URL = 'http://127.0.0.1:47630/mcp'
const header = { Authorization: 'Bearer secret' }

test('every one of them is told the address and the token', () => {
  for (const app of AGENT_APPS) {
    const { text } = agentSetup(app, 47630, 'secret')
    expect([app, text.includes(URL)]).toEqual([app, true])
    expect([app, text.includes('Bearer secret')]).toEqual([app, true])
  }
})

test('Codex can read its lines', () => {
  const { file, text } = agentSetup('codex', 47630, 'secret')
  expect(file).toBe('~/.codex/config.toml')
  expect(Bun.TOML.parse(text)).toEqual({
    mcp_servers: { pairlens: { url: URL, http_headers: header } },
  })
})

test('and the others theirs', () => {
  for (const app of ['grok-build', 'other'] as const) {
    expect(JSON.parse(agentSetup(app, 47630, 'secret').text)).toEqual({
      mcpServers: { pairlens: { url: URL, headers: header } },
    })
  }
})

test('Claude Code forgets the old one before it takes the new one', () => {
  const once = agentSetup('claude-code', 47630, 'secret').text
  const again = agentSetup('claude-code', 47630, 'secret', true).text
  expect(once.split('\n')).toHaveLength(1)
  expect(again).toBe(`claude mcp remove --scope user pairlens\n${once}`)
})
