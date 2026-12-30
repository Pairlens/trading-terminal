// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a model writes for a pane, and the pair that ends up on it. */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from 'bun:test'

import { INSTRUMENTS_INDEX_SCHEMA_VERSION } from '@pairlens/shared/instrument-types'
import { writeKept } from '@pairlens/plugins/exchange-connector/market-lists'
import { findPair, paneReader } from '../board-panes'
import type { BoardPaneDeps } from '../board-panes'
import {
  INSTRUMENTS_SNAPSHOT_KV_KEY,
  rebuildLocalInstrumentIndex,
} from '@/lib/instruments/local-index'

const venue = (marketId: string, assetClass: string, desktopOnly = false) => ({
  marketId,
  displayName: marketId === 'okx' ? 'OKX' : marketId,
  assetClasses: [assetClass],
  desktopOnly,
})
let onScreen: { market?: string; pair?: string } | null
const deps: BoardPaneDeps = {
  getMarketData: () => ({
    availableMarkets: [
      venue('okx', 'crypto-spot'),
      venue('kraken', 'crypto-spot'),
      venue('coinbase', 'crypto-spot', true),
      venue('alpaca', 'stocks'),
      venue('bybit-futures', 'crypto-perp'),
      venue('jupiter', 'dex'),
    ],
  }),
  getFocus: () => onScreen,
}
const find = (pair: string, market?: string) => findPair({ pair, market }, deps)

beforeEach(() => {
  onScreen = { market: 'kraken', pair: 'BTC-USDT' }
})

describe('a pair by the way it is written', () => {
  test('a coin alone, on the exchange in use', () => {
    for (const written of ['ETH', 'eth', 'ETH-USDT', 'ETH/USDT'])
      expect([written, find(written)]).toEqual([
        written,
        { pairKey: 'ETH-USDT', market: 'kraken' },
      ])
  })

  test('a share and a perpetual go where those trade', () => {
    expect(find('AAPL')).toEqual({ pairKey: 'AAPL', market: 'alpaca' })
    expect(find('BTC-USDT-USDT')).toMatchObject({ market: 'bybit-futures' })
  })

  test('what is on screen is found, whatever it is', () => {
    const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263-USDC'
    onScreen = { market: 'jupiter', pair: mint }
    expect(find(mint)).toEqual({ pairKey: mint, market: 'jupiter' })
  })

  test('an exchange by its id or its name', () => {
    expect(find('ETH', 'okx')).toEqual({ pairKey: 'ETH-USDT', market: 'okx' })
    expect(find('ETH-USD', 'OKX')).toEqual({
      pairKey: 'ETH-USD',
      market: 'okx',
    })
  })

  test('says what is wrong instead of drawing an empty chart', () => {
    const error = (...args: Parameters<typeof find>) =>
      (find(...args) as { error?: string }).error
    expect(error('NOSUCHCOIN')).toContain('NOSUCHCOIN')
    expect(error('NOSUCHCOIN', 'okx')).toContain('NOSUCHCOIN-USDT')
    expect(error('ETH', 'nowhere')).toContain('nowhere')
    expect(error('ETH', 'coinbase')).toContain('desktop app')
  })
})

test('a timeframe is read the way people write it', () => {
  const read = paneReader(deps)
  expect(read({ timeframe: '1D' })).toEqual({
    overrides: { 'active-timeframe': '1d' },
  })
  expect(read({ pair: 'ETH', timeframe: '7q' })).toHaveProperty('error')
  expect(read({})).toEqual({ overrides: {} })
})

// Last, because from here on it is known who lists what.
describe('with the list of every exchange', () => {
  const nobody: Parameters<typeof rebuildLocalInstrumentIndex>[0] = {
    getPluginsForCapability: () => [],
    contextFor: () => ({
      pair: '',
      market: '',
      timeframe: '1h',
      mode: 'paper',
      country: '',
    }),
  }
  afterAll(async () => {
    await writeKept(INSTRUMENTS_SNAPSHOT_KV_KEY, null)
    await rebuildLocalInstrumentIndex(nobody)
  })

  beforeAll(async () => {
    const row = (base: string, quote: string, ...on: Array<string>) => ({
      symbol: `${base}-${quote}`,
      base,
      quote,
      venues: Object.fromEntries(on.map((id) => [id, `${base}${quote}`])),
    })
    await writeKept(INSTRUMENTS_SNAPSHOT_KV_KEY, {
      schemaVersion: INSTRUMENTS_INDEX_SCHEMA_VERSION,
      builtAt: 1_700_000_000_000,
      ccxtVersion: '4.5.99',
      venues: [],
      pairs: [
        row('ETH', 'USDT', 'okx', 'kraken'),
        row('TURBO', 'USDT', 'okx'),
        row('PEPE', 'USD', 'kraken'),
      ],
      tokens: [],
      equities: [],
    })
    await rebuildLocalInstrumentIndex(nobody)
  })

  test('a coin goes where it is listed, in what it is priced in there', () => {
    expect(find('TURBO')).toEqual({ pairKey: 'TURBO-USDT', market: 'okx' })
    expect(find('PEPE')).toEqual({ pairKey: 'PEPE-USD', market: 'kraken' })
    expect(find('ETH')).toEqual({ pairKey: 'ETH-USDT', market: 'kraken' })
  })

  test('a pair that nobody lists is not put on a chart', () => {
    expect(find('NOSUCHCOIN-USDT')).toHaveProperty('error')
  })
})
