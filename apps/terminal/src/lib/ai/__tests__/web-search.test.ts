// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { resolveWebSearch } from '../web-search'
import type { PluginInstance, PluginManager } from '@pairlens/plugin-system'
import type { WebSearchRequest } from '@pairlens/shared/plugin-types'

const CONTEXT = { market: 'okx' }

function plugin(
  id: string,
  extra: Partial<PluginInstance> = {},
): PluginInstance {
  return {
    manifest: { id } as PluginInstance['manifest'],
    status: 'active',
    config: {},
    execute: async () => ({ results: [{ url: `https://${id}.example` }] }),
    ...extra,
  }
}

function manager(connected: PluginInstance | null) {
  return {
    getPluginForCapability: (capability: string) =>
      capability === 'ai:web-search' ? connected : null,
    getContext: () => CONTEXT,
  } as unknown as PluginManager
}

const REQUEST: WebSearchRequest = { objective: 'ETH unlocks' }

describe('who searches the web', () => {
  test('a search the user connected comes before the AI', async () => {
    const asked: Array<string> = []
    const ai = plugin('openai', {
      searchWeb: async () => {
        asked.push('openai')
        return { results: [] }
      },
    })
    const search = resolveWebSearch(manager(plugin('tavily')), {
      provider: ai,
      model: { id: 'gpt' },
    })
    expect(search?.ownSearch).toBe(false)
    expect(await search?.run(REQUEST)).toEqual({
      results: [{ url: 'https://tavily.example' }],
    })
    expect(asked).toEqual([])
  })

  test('without one, the AI that answers does it, told which model that is', async () => {
    let received: unknown
    const signal = new AbortController().signal
    const search = resolveWebSearch(manager(null), {
      provider: plugin('openai', {
        searchWeb: async (...args) => {
          received = args
          return { results: [] }
        },
      }),
      model: { id: 'gpt-6.2-sol' },
    })
    await search?.run(REQUEST, signal)
    expect(search?.ownSearch).toBe(true)
    expect(received).toEqual([REQUEST, { model: 'gpt-6.2-sol', signal }])
  })

  test('an AI that cannot search means there is no search', () => {
    expect(
      resolveWebSearch(manager(null), {
        provider: plugin('local'),
        model: { id: 'llama' },
      }),
    ).toBeNull()
    expect(resolveWebSearch(manager(null), null)).toBeNull()
  })
})
