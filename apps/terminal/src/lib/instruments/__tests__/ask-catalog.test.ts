// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system'
import { askCatalog } from '../ask-catalog'
import type {
  PluginExecuteParams,
  PluginInstance,
} from '@pairlens/plugin-system'

/** A plugin that lists one instrument, named after itself. */
function lister(
  id: string,
  markets: Array<string>,
  priority: number,
  fails = false,
): PluginInstance {
  return {
    manifest: {
      id,
      name: id,
      version: '1.0.0',
      description: '',
      author: '',
      capabilities: [
        {
          id: 'market-data:discovery',
          singleton: false,
          markets,
          priority,
          streaming: false,
        },
      ],
    },
    status: 'active',
    config: {},
    execute: async (_: PluginExecuteParams) => {
      if (fails) throw new Error(`${id} is down`)
      return { items: [{ symbol: id }], total: 1, hasMore: false }
    },
  } as unknown as PluginInstance
}

async function onSolana(...plugins: Array<PluginInstance>) {
  const manager = new PluginManager({ market: 'jupiter' })
  for (const plugin of plugins) {
    await manager.installPlugin(plugin.manifest, () => plugin, 'builtin')
    await manager.activatePlugin(plugin.manifest.id, {})
  }
  const ask = async (params: Record<string, unknown>) =>
    (await askCatalog(manager, params)).items.map((item) => item.symbol)
  return ask
}

describe('askCatalog', () => {
  test('a Solana token on the chart does not make the catalog Solana', async () => {
    const ask = await onSolana(
      lister('jupiter', ['jupiter'], 1),
      lister('catalog', ['*'], 99),
    )
    expect(await ask({})).toEqual(['catalog'])
    expect(await ask({ assetClass: 'crypto' })).toEqual(['catalog'])
  })

  test('a question that names the chain is the chain connector to answer', async () => {
    const ask = await onSolana(
      lister('jupiter', ['jupiter'], 1),
      lister('catalog', ['*'], 99),
    )
    expect(await ask({ market: 'jupiter' })).toEqual(['jupiter'])
    expect(await ask({ market: 'okx' })).toEqual(['catalog'])
  })

  test('the next one answers when the first is down', async () => {
    const ask = await onSolana(
      lister('cloud', ['*'], 5, true),
      lister('catalog', ['*'], 99),
    )
    expect(await ask({})).toEqual(['catalog'])
  })

  test('says why the first one failed when all of them did', async () => {
    const ask = await onSolana(
      lister('cloud', ['*'], 5, true),
      lister('catalog', ['*'], 99, true),
    )
    await expect(ask({})).rejects.toThrow('cloud is down')
  })
})
