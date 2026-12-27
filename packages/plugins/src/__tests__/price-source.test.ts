// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An exchange that does not answer has no other source for its prices.
 *
 * The on-chain data providers declare every market, so the plugin manager walks
 * to them when an exchange's own connector fails, and they read any market they
 * do not know as Solana. "BTC-USDT on Binance" was then answered with a Solana
 * pool that has the same name, and nothing said so: a bot warmed up on it, and
 * the assistant quoted it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system/manager'
import {
  createDexpaprikaDataProviderPlugin,
  dexpaprikaDataProviderManifest,
} from '../dexpaprika-data-provider'
import { clearPoolCache as clearPaprikaPools } from '../dexpaprika-data-provider/pool-resolver'
import {
  createGeckoterminalDataProviderPlugin,
  geckoterminalDataProviderManifest,
} from '../geckoterminal-data-provider'
import { clearPoolCache as clearGeckoPools } from '../geckoterminal-data-provider/pool-resolver'
import type { PluginManifest } from '@pairlens/plugin-system/types'

const PROVIDERS = [
  {
    manifest: geckoterminalDataProviderManifest,
    factory: createGeckoterminalDataProviderPlugin,
  },
  {
    manifest: dexpaprikaDataProviderManifest,
    factory: createDexpaprikaDataProviderPlugin,
  },
]

/** One of each kind: spot, futures, stocks, predictions, and a stranger. */
const NOT_CHAINS = [
  ['binance', 'BTC-USDT'],
  ['binance-futures', 'BTC-USDT-USDT'],
  ['alpaca', 'AAPL-USD'],
  ['kalshi', 'KXBTC-USD'],
  ['someone-elses-exchange', 'BTC-USDT'],
] as const

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
  clearGeckoPools()
  clearPaprikaPools()
})

/** Counts what goes out, and answers nothing useful. */
function watchFetch(): { urls: Array<string> } {
  const seen = { urls: [] as Array<string> }
  globalThis.fetch = ((input: RequestInfo | URL) => {
    seen.urls.push(input instanceof Request ? input.url : String(input))
    return Promise.resolve(Response.json({ data: [], results: [] }))
  }) as typeof fetch
  return seen
}

const exchange = (market: string): PluginManifest => ({
  id: `${market}-stand-in`,
  name: market,
  version: '1.0.0',
  author: 'test',
  description: '',
  capabilities: [
    {
      id: 'market-data:history',
      singleton: false,
      markets: [market],
      priority: 1,
      streaming: false,
    },
  ],
  config: {},
})

describe('the price of an exchange that does not answer', () => {
  for (const [market, pair] of NOT_CHAINS) {
    it(`${market} fails with its own error, and no pool is asked`, async () => {
      const seen = watchFetch()
      const manager = new PluginManager()
      await manager.installPlugin(exchange(market), (manifest) => ({
        manifest,
        status: 'installed',
        config: {},
        execute: () => Promise.reject(new Error('451 from the exchange')),
      }))
      await manager.activatePlugin(`${market}-stand-in`, {})
      for (const { manifest, factory } of PROVIDERS) {
        await manager.installPlugin(manifest, factory)
        await manager.activatePlugin(manifest.id, {})
      }

      await expect(
        manager.execute(
          'market-data:history',
          { pair, timeframe: '1h', limit: 10 },
          { market, pair },
        ),
      ).rejects.toThrow('451 from the exchange')
      expect(seen.urls).toEqual([])
    })
  }

  for (const { manifest, factory } of PROVIDERS) {
    for (const capability of [
      'market-data:candles',
      'market-data:ticker',
    ] as const) {
      it(`${manifest.id} opens no ${capability} stream for it`, () => {
        const seen = watchFetch()
        const plugin = factory(manifest)
        const context = new PluginManager().contextFor({
          market: 'okx',
          pair: 'BTC-USDT',
        })
        expect(() =>
          plugin.subscribe?.(
            { capability, params: { pair: 'BTC-USDT' }, context },
            () => {},
          ),
        ).toThrow("'okx'")
        expect(seen.urls).toEqual([])
      })
    }

    it(`${manifest.id} still answers for a chain`, async () => {
      const seen = watchFetch()
      const plugin = factory(manifest)
      const context = new PluginManager().contextFor({
        market: 'base',
        pair: 'WETH-USDC',
      })
      await plugin.execute({
        capability: 'market-data:history',
        params: { pair: 'WETH-USDC', timeframe: '1h', limit: 10 },
        context,
      })
      const asked = seen.urls.join(' ')
      expect(asked).toContain('base')
      expect(asked).not.toContain('solana')
    })
  }
})
