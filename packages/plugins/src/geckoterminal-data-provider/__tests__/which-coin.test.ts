// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * ETH on Arbitrum, against what GeckoTerminal answered on 2026-12-25.
 *
 * Its two busiest pools there are `WBTC / WETH` and `USDC / WETH`. Everything
 * this source says about a pool is about the first coin, so the chart, the
 * price and the pool panes said ETH was worth 49,402 dollars, and an amount
 * typed in ETH was turned into dollars with that.
 */
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'

import {
  clearTokenDirectory,
  registerToken,
} from '@pairlens/market-engine/token-directory'

import {
  createGeckoterminalDataProviderPlugin,
  geckoterminalDataProviderManifest,
} from '../index'
import { clearPoolCache } from '../pool-resolver'
import { geckoLimiter } from '../rate-limiter'
import type { CapabilityId } from '@pairlens/plugin-system/types'
import type { CandleUpdate, TickerUpdate } from '@pairlens/market-engine/types'
import type { PoolStats, PoolTrade } from '@pairlens/shared/instrument-types'

const WETH = '0x82af49447d8a07e3bd95bd0d56f35241523fbab1'
const WBTC = '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f'
const USDC = '0xaf88d065e77c8cc2239327c5edb3a432268e5831'
const PRICE: Record<string, number> = {
  [WETH]: 1576,
  [WBTC]: 49_402,
  [USDC]: 1,
}

const HOUR_S = 3600

type Pool = {
  address: string
  name: string
  base: string
  quote: string
  volume: number
  reserve: number
}

const POOLS: Array<Pool> = [
  {
    address: '0xbtceth',
    name: 'WBTC / WETH 0.05%',
    base: WBTC,
    quote: WETH,
    volume: 14_620_000,
    reserve: 13_467_000,
  },
  {
    address: '0xusdceth',
    name: 'USDC / WETH 0.05%',
    base: USDC,
    quote: WETH,
    volume: 14_550_000,
    reserve: 19_551_000,
  },
]

function row(pool: Pool) {
  return {
    id: `arbitrum_${pool.address}`,
    attributes: {
      address: pool.address,
      name: pool.name,
      base_token_price_usd: String(PRICE[pool.base]),
      quote_token_price_usd: String(PRICE[pool.quote]),
      base_token_price_quote_token: String(
        PRICE[pool.base] / PRICE[pool.quote],
      ),
      price_change_percentage: { h1: '0.01', h24: '0.02' },
      volume_usd: { h1: '1000', h24: String(pool.volume) },
      reserve_in_usd: String(pool.reserve),
    },
    relationships: {
      base_token: { data: { id: `arbitrum_${pool.base}` } },
      quote_token: { data: { id: `arbitrum_${pool.quote}` } },
    },
  }
}

/** GeckoTerminal, as far as these pools go. It prices the first coin unless
 *  `token` says otherwise. */
function answer(url: URL, pools: Array<Pool>): unknown {
  const path = url.pathname
  if (
    path.endsWith(`/tokens/${WETH}/pools`) ||
    path.endsWith('/search/pools')
  ) {
    return { data: pools.map(row) }
  }
  const pool = pools.find((p) => path.includes(`/pools/${p.address}`))
  if (!pool) return null
  if (path.includes('/ohlcv/')) {
    // It takes a side or the address of one of the two coins, and refuses any
    // other token with a 400.
    const token = url.searchParams.get('token') ?? 'base'
    const coin = [pool.quote, 'quote'].includes(token)
      ? 'quote'
      : [pool.base, 'base'].includes(token)
        ? 'base'
        : null
    if (!coin) return null
    const price = PRICE[pool[coin]]
    const newest = Math.floor(Date.now() / 1000 / HOUR_S) * HOUR_S
    const limit = Number(url.searchParams.get('limit'))
    return {
      data: {
        attributes: {
          // A day ago it was worth 5% less.
          ohlcv_list: Array.from({ length: limit }, (_, i) => {
            const p = i >= 23 ? price / 1.05 : price
            return [newest - i * HOUR_S, p, p, p, p, 100]
          }),
        },
      },
    }
  }
  if (path.endsWith('/trades')) {
    // Somebody bought ETH: the pool's own words are that it sold USDC.
    return {
      data: [
        {
          id: 'trade-1',
          attributes: {
            block_timestamp: '2026-12-25T20:00:00Z',
            kind: 'sell',
            volume_in_usd: '1576',
            from_token_address: pool.base,
            to_token_address: pool.quote,
            from_token_amount: '1576',
            to_token_amount: '1',
            price_from_in_usd: '1',
            price_to_in_usd: '1576',
          },
        },
      ],
    }
  }
  return { data: row(pool) }
}

const realFetch = globalThis.fetch
let plugin = createGeckoterminalDataProviderPlugin(
  geckoterminalDataProviderManifest,
)

function venue(pools = POOLS) {
  globalThis.fetch = mock(async (input: unknown) => {
    const url = new URL(String(input))
    if (url.hostname !== 'api.geckoterminal.com') {
      return (realFetch as (i: unknown) => Promise<Response>)(input)
    }
    const body = answer(url, pools)
    return body
      ? Response.json(body)
      : new Response('not found', { status: 404 })
  }) as unknown as typeof fetch
}

const params = (
  capability: CapabilityId,
  pair: string,
  more: Record<string, unknown> = {},
) => ({
  capability,
  params: { pair, timeframe: '1h', market: 'arbitrum', limit: 30, ...more },
  context: {
    pair,
    market: 'arbitrum',
    timeframe: '1h',
    mode: 'live' as const,
    country: '',
  },
})

function first<T>(capability: CapabilityId, pair: string): Promise<T> {
  return new Promise((resolve) => {
    const stop = plugin.subscribe!(params(capability, pair), (data) => {
      queueMicrotask(() => stop())
      resolve(data as T)
    })
  })
}

beforeEach(() => {
  clearPoolCache()
  geckoLimiter.reset()
  clearTokenDirectory()
  registerToken({
    network: 'arbitrum',
    symbol: 'WETH',
    address: WETH,
    decimals: 18,
  })
  plugin = createGeckoterminalDataProviderPlugin(
    geckoterminalDataProviderManifest,
  )
  venue()
})
afterEach(async () => {
  await plugin.destroy?.()
  globalThis.fetch = realFetch
})

describe.each([
  ['by address', `${WETH}-USDC`],
  ['pinned by the search', 'WETH-USDC'],
])('ETH in a pool that names it second, opened %s', (_, pair) => {
  it('charts ETH', async () => {
    const { candles } = await first<CandleUpdate>('market-data:candles', pair)
    expect(candles.at(-1)?.close).toBe(1576)
    const page = (await plugin.execute(
      params('market-data:history', pair),
    )) as typeof candles
    expect(page.at(-1)?.close).toBe(1576)
  })

  it("shows ETH's price and the change of its own day", async () => {
    const { ticker } = await first<TickerUpdate>('market-data:ticker', pair)
    expect(ticker.last).toBe(1576)
    expect(ticker.change24h).toBeCloseTo(5, 1)
  })

  it('describes the pool from ETH', async () => {
    const stats = (await plugin.execute(
      params('market-data:pool-stats', pair),
    )) as PoolStats
    expect(stats).toMatchObject({
      address: '0xusdceth',
      baseSymbol: 'WETH',
      quoteSymbol: 'USDC',
      priceUsd: 1576,
      quotePriceUsd: 1,
    })
    expect(stats.priceInQuote).toBeCloseTo(1576, 6)
  })

  it('lists a purchase of ETH as a purchase', async () => {
    const trades = (await plugin.execute(
      params('market-data:pool-stats', pair, { action: 'trades' }),
    )) as Array<PoolTrade>
    expect(trades[0]).toMatchObject({
      side: 'buy',
      priceUsd: 1576,
      baseAmount: 1,
      quoteAmount: 1576,
    })
  })
})

describe('a pool somebody pinned', () => {
  it('keeps telling the pair from its own coin', async () => {
    const pinned = { poolAddress: '0xbtceth' }
    const stats = (await plugin.execute(
      params('market-data:pool-stats', `${WETH}-USDC`, pinned),
    )) as PoolStats
    expect(stats.priceUsd).toBe(1576)
    // The candles follow the pool that was pinned, and the coin of the pair.
    const page = (await plugin.execute(
      params('market-data:history', `${WETH}-USDC`),
    )) as Array<{ close: number }>
    expect(page.at(-1)?.close).toBe(1576)
  })

  it.each([
    ['its second coin', `${WETH}-USDC`, 1576],
    ['its first coin', `${WBTC}-WETH`, 49_402],
    // A list that gives no address calls the pool by its first coin.
    ['its first coin by name', 'WBTC-WETH', 49_402],
  ])('draws %s in the small chart of that pool', async (_, pair, price) => {
    const page = (await plugin.execute(
      params('market-data:history', pair, { poolAddress: '0xbtceth' }),
    )) as Array<{ close: number }>
    expect(page.at(-1)?.close).toBe(price)
  })

  it('opens the first coin as itself', async () => {
    const stats = (await plugin.execute(
      params('market-data:pool-stats', `${WBTC}-WETH`, {
        poolAddress: '0xbtceth',
      }),
    )) as PoolStats
    expect(stats.priceUsd).toBe(49_402)
    expect(stats.change24hPct).toBe(0.02)
  })
})

describe('a search that only finds other coins', () => {
  it('has no chart rather than the chart of one of them', async () => {
    const page = await plugin.execute(params('market-data:history', 'ARB-USDC'))
    expect(page).toEqual([])
  })
})
