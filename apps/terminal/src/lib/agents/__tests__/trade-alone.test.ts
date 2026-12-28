// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Only a person lets an agent trade without asking. Read from the source: what
 * this protects is that no tool, action or background job can ever say it.
 */
import { describe, expect, test } from 'bun:test'
import { Glob } from 'bun'

const SRC = `${import.meta.dir}/../../../`

async function whoUses(word: RegExp): Promise<Array<string>> {
  const found: Array<string> = []
  for await (const path of new Glob('**/*.{ts,tsx}').scan(SRC)) {
    if (path.includes('__tests__')) continue
    if (word.test(await Bun.file(SRC + path).text())) found.push(path)
  }
  return found.sort()
}

describe('who can say that an AI need not ask', () => {
  test('for an agent from outside: its card and the settings', async () => {
    expect(await whoUses(/\bletAgentTrade\(/)).toEqual([
      'components/agents/agent-orders.tsx',
      'components/settings/agents-section.tsx',
      'lib/agents/trade-alone.ts',
    ])
    expect(await whoUses(/\bletTradeAlone\b/)).toEqual([
      'lib/agents/connected.ts',
      'lib/agents/trade-alone.ts',
    ])
  })

  test('for the assistant: its card and the settings', async () => {
    expect(await whoUses(/\bgiveOk\(/)).toEqual([
      'components/copilot/copilot-order-card.tsx',
      'components/settings/risk-section.tsx',
      'lib/agents/trade-alone.ts',
      'lib/orders/standing-ok.ts',
    ])
  })
})
