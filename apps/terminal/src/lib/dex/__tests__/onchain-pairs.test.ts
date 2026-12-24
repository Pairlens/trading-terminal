// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { onchainPairs } from '../onchain-pairs'
import type { PoolListingEntry } from '@pairlens/shared/instrument-types'

import { quoteForPair } from '@/components/discovery/pair-quote'
import { entryToMarketRef } from '@/lib/market-ref/entry'

const WETH = '0x4200000000000000000000000000000000000006'

function pool(over: Partial<PoolListingEntry> = {}): PoolListingEntry {
  return {
    network: 'base',
    address: '0xpool',
    name: 'WETH / USDC',
    dexName: 'uniswap-v3-base',
    priceUsd: 1_500,
    change24hPct: 2.5,
    volume24hUsd: 5_000_000,
    reserveUsd: 2_000_000,
    baseSymbol: 'WETH',
    quoteSymbol: 'USDC',
    baseAddress: WETH,
    trades24h: { buys: 60, sells: 40, buyers: null, sellers: null },
    ...over,
  }
}

describe('onchainPairs', () => {
  it('carries the row its own figures', () => {
    const [row] = onchainPairs([{ market: 'base', pool: pool() }])
    expect(row).toMatchObject({
      symbol: 'WETH-USDC',
      chain: 'base',
      address: WETH,
      assetClass: 'dex',
      rank: 1,
      live: {
        price: 1_500,
        change24h: 2.5,
        volumeUsd: 5_000_000,
        liquidityUsd: 2_000_000,
        buys: 60,
        sells: 40,
        venue: 'Base · Uniswap V3',
      },
    })
  })

  it('opens on the token it showed, on its own chain', () => {
    const [row] = onchainPairs([{ market: 'base', pool: pool() }])
    expect(entryToMarketRef(row, 'jupiter')).toEqual({
      cls: 'dex',
      market: 'base',
      id: `${WETH}-USDC`,
    })
  })

  it('lists a pair once per chain, from its busiest pool', () => {
    const rows = onchainPairs([
      { market: 'base', pool: pool({ volume24hUsd: 1_000_000, priceUsd: 1 }) },
      { market: 'base', pool: pool({ volume24hUsd: 9_000_000, priceUsd: 2 }) },
      { market: 'base', pool: pool({ quoteSymbol: 'USDT' }) },
      { market: 'arbitrum', pool: pool({ volume24hUsd: 7_000_000 }) },
    ])
    expect(
      rows.map((row) => [row.chain, row.symbol, row.live?.volumeUsd]),
    ).toEqual([
      ['base', 'WETH-USDC', 9_000_000],
      ['arbitrum', 'WETH-USDC', 7_000_000],
      ['base', 'WETH-USDT', 5_000_000],
    ])
    expect(new Set(rows.map((row) => row.id)).size).toBe(3)
  })

  it('leaves out what cannot be opened or trusted', () => {
    expect(
      onchainPairs([
        { market: 'base', pool: pool({ baseAddress: null }) },
        { market: 'base', pool: pool({ priceUsd: null }) },
        { market: 'base', pool: pool({ reserveUsd: 12 }) },
      ]),
    ).toEqual([])
  })
})

describe('quoteForPair', () => {
  it('never prices a token by its ticker', () => {
    const [row] = onchainPairs([
      { market: 'base', pool: pool({ baseSymbol: 'PEPE' }) },
    ])
    const quotes = new Map([['PEPE-USDC', { price: 9, change24h: 1 }]])
    expect(quoteForPair(row, quotes, new Map())).toBeUndefined()
  })
})
