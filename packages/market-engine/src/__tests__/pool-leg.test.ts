// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import {
  bestPool,
  coinOfPair,
  dayChangePct,
  legOf,
  sameSymbol,
  turnPoolStats,
} from '../pool-leg'
import type { PoolStats } from '@pairlens/shared/instrument-types'

const WETH = '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1'
const USDC = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831'

describe('legOf', () => {
  const pool = {
    base: { address: USDC, symbol: 'USDC' },
    quote: { address: WETH.toLowerCase(), symbol: 'WETH' },
  }

  it('finds the coin whichever side the pool names it on', () => {
    expect(legOf({ address: WETH }, pool)).toBe('quote')
    expect(legOf({ address: USDC }, pool)).toBe('base')
    expect(legOf({ symbol: 'ETH' }, pool)).toBe('quote')
  })

  it('says so when the pool does not hold it', () => {
    expect(legOf({ symbol: 'BTC' }, pool)).toBeNull()
    // The same name on another contract is another coin.
    expect(legOf({ address: '0xdead', symbol: 'WETH' }, pool)).toBeNull()
  })
})

describe('coinOfPair', () => {
  it('goes by address where there is one', () => {
    expect(coinOfPair(`${WETH}-USDC`)).toEqual({ address: WETH })
    expect(coinOfPair('ETH-USDC', WETH)).toEqual({
      address: WETH,
      symbol: 'ETH',
    })
    expect(coinOfPair('ETH-USDC')).toEqual({ address: null, symbol: 'ETH' })
  })
})

describe('sameSymbol', () => {
  it('reads a coin and its wrapped form as one', () => {
    expect(sameSymbol('eth', 'WETH')).toBe(true)
    expect(sameSymbol('WIF', '$WIF')).toBe(true)
  })

  it('never matches on nothing', () => {
    expect(sameSymbol('', '')).toBe(false)
    expect(sameSymbol(null, undefined)).toBe(false)
    expect(sameSymbol('USDC', 'USDC.e')).toBe(false)
  })
})

describe('bestPool', () => {
  type Pool = { name: string; volume: number; held?: number; quoted?: boolean }
  const pick = (pools: Array<Pool>) =>
    bestPool(pools, ({ volume, held = null, quoted = true }) => ({
      volumeUsd: volume,
      reserveUsd: held,
      quoted,
    }))?.name

  it('passes over a day-old pool with painted volume and nothing in it', () => {
    // Solana's SOL / USDC pools on 2026-12-25.
    expect(
      pick([
        { name: 'manifest', volume: 86_610_000, held: 10 },
        { name: 'orca', volume: 47_030_000, held: 15_493_000 },
      ]),
    ).toBe('orca')
    // The same pool, where the source leaves out what it holds.
    expect(
      pick([
        { name: 'manifest', volume: 86_610_000 },
        { name: 'orca', volume: 47_030_000, held: 15_493_000 },
      ]),
    ).toBe('orca')
  })

  it('passes over a pool whose worth is made up and nobody trades', () => {
    expect(
      pick([
        { name: 'painted', volume: 200, held: 426_000_000 },
        { name: 'real', volume: 14_550_000, held: 19_551_000 },
      ]),
    ).toBe('real')
  })

  it('prefers the currency asked for, unless next to nothing is there', () => {
    const other = { name: 'weth', volume: 900, held: 900, quoted: false }
    expect(pick([other, { name: 'usdc', volume: 500, held: 500 }])).toBe('usdc')
    expect(pick([other, { name: 'usdc', volume: 500, held: 2 }])).toBe('weth')
  })

  it('ranks by volume where a source does not say what a pool holds', () => {
    expect(
      pick([
        { name: 'small', volume: 500 },
        { name: 'large', volume: 900 },
      ]),
    ).toBe('large')
    expect(pick([])).toBeUndefined()
  })
})

describe('turnPoolStats', () => {
  const stats: PoolStats = {
    network: 'arbitrum',
    address: '0xpool',
    name: 'USDC / WETH 0.05%',
    dexName: 'uniswap_v3',
    baseSymbol: 'USDC',
    quoteSymbol: 'WETH',
    priceUsd: 1,
    quotePriceUsd: 1600,
    priceInQuote: 0.000625,
    change1hPct: 0.01,
    change24hPct: 0.02,
    volume1hUsd: 10,
    volume24hUsd: 240,
    reserveUsd: 3200,
    baseReserve: 1600,
    quoteReserve: 1,
    feeTier: 0.0005,
    trades24h: { buys: 3, sells: 7, buyers: 2, sellers: 5 },
    buyVolume24hUsd: 90,
    sellVolume24hUsd: 150,
    createdAt: null,
    fdvUsd: 60_000_000_000,
    source: 'dexpaprika',
  }

  it('tells the pool from its other coin', () => {
    expect(turnPoolStats(stats)).toEqual({
      ...stats,
      baseSymbol: 'WETH',
      quoteSymbol: 'USDC',
      priceUsd: 1600,
      quotePriceUsd: 1,
      priceInQuote: 1600,
      baseReserve: 1,
      quoteReserve: 1600,
      trades24h: { buys: 7, sells: 3, buyers: 5, sellers: 2 },
      buyVolume24hUsd: 150,
      sellVolume24hUsd: 90,
      // Measured of the dollar, so said of nobody.
      change1hPct: null,
      change24hPct: null,
      fdvUsd: null,
    })
  })
})

describe('dayChangePct', () => {
  const HOUR = 60 * 60_000
  const now = 1_798_228_800_000
  const bars = (count: number, open: number) =>
    Array.from({ length: count }, (_, i) => ({
      ts: now - (count - 1 - i) * HOUR,
      open,
      high: open,
      low: open,
      close: open,
      volume: 1,
    }))

  it('compares the price with the one a day ago', () => {
    expect(dayChangePct(bars(26, 1500), 1575, now)).toBeCloseTo(5, 6)
  })

  it('says nothing when the bars do not reach back a day', () => {
    expect(dayChangePct(bars(12, 1500), 1575, now)).toBeNull()
    expect(dayChangePct([], 1575, now)).toBeNull()
  })
})
