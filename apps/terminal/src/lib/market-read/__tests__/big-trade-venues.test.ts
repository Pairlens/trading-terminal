// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { MAX_VENUES, pickTradeSources } from '../big-trade-venues'
import type { BulkTickersResponse } from '@pairlens/shared/instrument-types'

const venue = (
  market: string,
  pairs: Record<string, number>,
): BulkTickersResponse => ({
  market,
  ts: 0,
  tickers: Object.entries(pairs).map(([symbol, volume24h]) => ({
    symbol,
    volume24h,
    price: 1,
    change24h: 0,
  })),
})
const names = (sources: ReturnType<typeof pickTradeSources>) =>
  sources.map(({ market, pair }) => `${market}:${pair}`)

describe('pickTradeSources', () => {
  it('asks each venue for its busiest dollar pair, the charted one first', () => {
    const sources = pickTradeSources({
      market: 'okx',
      pair: 'BTC-USDT',
      venues: ['okx', 'coinbase', 'kraken', 'bitvavo'],
      snapshots: [
        venue('okx', { 'BTC-USDT': 500, 'BTC-USDC': 900 }),
        venue('coinbase', { 'BTC-USDT': 10, 'BTC-USD': 800 }),
        venue('kraken', { 'BTC-USD': 300 }),
        venue('bitvavo', { 'BTC-EUR': 200 }),
      ],
    })
    expect(names(sources)).toEqual([
      'okx:BTC-USDT',
      'coinbase:BTC-USD',
      'kraken:BTC-USD',
    ])
  })

  it('does not swap a quote that is not a dollar', () => {
    const sources = pickTradeSources({
      market: 'bitvavo',
      pair: 'BTC-EUR',
      venues: ['kraken'],
      snapshots: [venue('kraken', { 'BTC-USD': 300, 'BTC-EUR': 100 })],
    })
    expect(names(sources)).toEqual(['bitvavo:BTC-EUR', 'kraken:BTC-EUR'])
  })

  it('asks a perp venue by name, because nothing lists what it trades', () => {
    const sources = pickTradeSources({
      market: 'okx-futures',
      pair: 'BTC-USDT-USDT',
      venues: ['okx-futures', 'bybit-futures'],
      snapshots: [],
    })
    expect(names(sources)).toEqual([
      'okx-futures:BTC-USDT-USDT',
      'bybit-futures:BTC-USDT-USDT',
    ])
  })

  it('stops at the busiest few', () => {
    const many = Array.from({ length: 14 }, (_, i) => `venue${i}`)
    const sources = pickTradeSources({
      market: 'venue0',
      pair: 'BTC-USDT',
      venues: many,
      snapshots: many.map((name, i) => venue(name, { 'BTC-USDT': i })),
    })
    expect(sources).toHaveLength(MAX_VENUES)
    expect(sources[0].market).toBe('venue0')
    expect(sources[1].market).toBe('venue13')
  })
})
