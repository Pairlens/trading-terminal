// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Graduating shows coins that people trade, or it looks as if it had stopped.
 *
 * The rows below are copied from the feed of 30 December 2026. One wallet had
 * bought each of the dead ones close to 100% and left, and since the column
 * ranks by progress they held its first 14 places and never moved.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import {
  clearGemsCache,
  createMemecoinDataProviderPlugin,
  memecoinDataProviderManifest,
} from '../index'
import { clearRankedCache, clearSolPriceCache } from '../jupiter-client'
import { jupiterLimiter } from '../rate-limiter'
import type { LaunchpadListing } from '@pairlens/shared/instrument-types'

const GEMS = 'https://datapi.jup.ag/v1/pools/gems'
const LITE = 'https://lite-api.jup.ag/'
const SOL = 'So11111111111111111111111111111111111111112'

type Coin = {
  symbol: string
  curve: number
  mcap: number
  holders: number
  /** Dollars traded within the hour. Left out, as the feed leaves it out. */
  hour?: number
}

const DEAD: Array<Coin> = [
  { symbol: 'CATCOIN', curve: 99.1, mcap: 134_285, holders: 6 },
  { symbol: 'RAM', curve: 99.1, mcap: 33_981, holders: 2, hour: 0.83 },
  { symbol: 'KimchiBull', curve: 98.6, mcap: 11_910, holders: 1 },
  // Many wallets hold it, and nobody has traded it for more than an hour.
  { symbol: 'COLONY', curve: 93.2, mcap: 17_042, holders: 23 },
]
const TRADED: Array<Coin> = [
  { symbol: 'LEO', curve: 90.4, mcap: 15_048, holders: 280, hour: 39_721 },
  { symbol: 'FLUSH', curve: 95.1, mcap: 18_956, holders: 132, hour: 8_009 },
]

function assetOf(coin: Coin) {
  return {
    id: `${coin.symbol}MINT`,
    name: coin.symbol,
    symbol: coin.symbol,
    decimals: 6,
    launchpad: 'pump.fun',
    mcap: coin.mcap,
    liquidity: 9_000,
    holderCount: coin.holders,
    usdPrice: coin.mcap / 1e9,
    createdAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    ...(coin.hour === undefined
      ? { stats1h: null }
      : { stats1h: { buyVolume: coin.hour, numBuys: 3 } }),
  }
}

let realFetch: typeof globalThis.fetch
let gemsBodies: Array<Record<string, Record<string, unknown>>>
let gemsStatus: number

function answer(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function clear() {
  clearGemsCache()
  clearRankedCache()
  clearSolPriceCache()
  jupiterLimiter.reset()
}

beforeEach(() => {
  clear()
  gemsBodies = []
  gemsStatus = 200
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const coins = [...DEAD, ...TRADED]
    if (url.startsWith(GEMS)) {
      gemsBodies.push(JSON.parse(String(init?.body)))
      return answer(
        {
          recent: { pools: [] },
          aboutToGraduate: {
            pools: coins.map((coin) => ({
              id: `${coin.symbol}POOL`,
              chain: 'solana',
              liquidity: 9_000,
              bondingCurve: coin.curve,
              baseAsset: assetOf(coin),
            })),
          },
          graduated: { pools: [] },
        },
        gemsStatus,
      )
    }
    if (url.startsWith(LITE)) {
      return url.includes(SOL)
        ? answer([{ id: SOL, symbol: 'SOL', usdPrice: 94 }])
        : answer(coins.map(assetOf))
    }
    throw new Error(`unexpected host in the graduating test: ${url}`)
  }) as typeof globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
  clear()
})

async function graduating(): Promise<Array<string>> {
  const plugin = createMemecoinDataProviderPlugin(memecoinDataProviderManifest)
  const listing = (await plugin.execute({
    capability: 'market-data:launchpad',
    params: { action: 'graduating' },
    context: {} as never,
  })) as LaunchpadListing
  return listing.tokens.map((token) => token.symbol)
}

describe('the Graduating column', () => {
  test('leaves out coins that nobody trades any more', async () => {
    expect(await graduating()).toEqual(['FLUSH', 'LEO'])
  })

  test('asks the feed for traded coins, so the room goes to them', async () => {
    await graduating()
    expect(gemsBodies[0].aboutToGraduate).toMatchObject({
      minHolderCount: 10,
      minVolume1h: 100,
    })
    // A mint that is seconds old has no hour behind it.
    expect(gemsBodies[0].recent).not.toHaveProperty('minVolume1h')
  })

  test('holds to the same rule when the second source answers', async () => {
    gemsStatus = 404
    const symbols = await graduating()
    expect(symbols).toContain('FLUSH')
    for (const { symbol } of DEAD) expect(symbols).not.toContain(symbol)
  })
})
