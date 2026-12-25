// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A stock is spelled two ways in the app: the catalog says 'AAPL' and the
 * account's own positions say 'AAPL-USD'. An order has to work with both.
 *
 * The connector used to add '-USD' to whatever came, so an order that carried
 * the position's spelling was refused as "Alpaca does not trade AAPL-USD-USD".
 * The tests next door missed it because they start one step later, at
 * `placeAlpacaOrder`.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import {
  alpacaMarketConnectorManifest,
  createAlpacaMarketConnectorPlugin,
} from '../index'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

async function order(pair: string) {
  const sent: Array<{ symbol?: string }> = []
  globalThis.fetch = (async (_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)))
    return new Response(JSON.stringify({ id: '1' }))
  }) as typeof fetch
  const plugin = createAlpacaMarketConnectorPlugin(
    alpacaMarketConnectorManifest,
  )
  await plugin.initialize?.({
    credentialId: 'paper',
    apiKey: 'key',
    apiSecret: 'secret',
    mode: 'paper',
  })
  const result = await plugin.execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      pair,
      side: 'sell',
      type: 'market',
      size: '3',
      mode: 'paper',
    },
    context: {
      market: 'alpaca',
      pair,
      timeframe: '1h',
      mode: 'live',
      country: 'US',
    },
  })
  await plugin.destroy?.()
  return { sent, result }
}

describe('how a stock is spelled in an order', () => {
  it.each(['AAPL', 'AAPL-USD'])('%s sells Apple', async (pair) => {
    const { sent, result } = await order(pair)
    expect(result).toMatchObject({ success: true })
    expect(sent.map(({ symbol }) => symbol)).toEqual(['AAPL'])
  })

  it.each(['BTC-USDT', 'BTC-USD-USD'])(
    '%s is not a stock and nothing is sent',
    async (pair) => {
      const { sent, result } = await order(pair)
      expect(result).toMatchObject({ success: false })
      expect(sent).toEqual([])
    },
  )
})
