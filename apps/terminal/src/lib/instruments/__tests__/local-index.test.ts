// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Pins the local index's contract: tier-first ranking (exact > prefix >
 * name-prefix > substring), positional output ranks (consumers sort by rank
 * and must preserve the tiered order), snapshot merging with synthesized
 * long-tail rows, and "absence is unknown" listing semantics.
 *
 * In bun there is no IndexedDB, so the venue-tables source resolves empty and
 * the snapshot source is seeded through the same in-memory KV fallback the
 * production code uses.
 */
import { beforeAll, describe, expect, test } from 'bun:test'
import { INSTRUMENTS_INDEX_SCHEMA_VERSION } from '@pairlens/shared/instrument-types'
import { writeKept } from '@pairlens/plugins/exchange-connector/market-lists'
import {
  INSTRUMENTS_SNAPSHOT_KV_KEY,
  getSymbolListings,
  listLocalPerps,
  rebuildLocalInstrumentIndex,
  searchLocalInstruments,
} from '../local-index'
import type {
  Instrument,
  InstrumentsIndexSnapshot,
} from '@pairlens/shared/instrument-types'

function catalogRow(
  symbol: string,
  name: string,
  rank: number,
  quote = 'USDT',
): Instrument {
  const base = symbol.split('-')[0]
  return {
    id: symbol,
    kind: 'cex-pair',
    market: '',
    symbol,
    name,
    base,
    quote,
    assetClass: 'crypto',
    categories: [],
    rank,
    featured: false,
  }
}

const CATALOG: Array<Instrument> = [
  catalogRow('BTC-USDT', 'Bitcoin', 1),
  catalogRow('ETH-USDT', 'Ethereum', 2),
  catalogRow('PEPE-USDT', 'Pepe', 20),
  catalogRow('OP-USDT', 'Optimism', 25),
  // A name-substring trap: "Ethereum Classic" must rank below prefix hits
  // for the query "eth" but above nothing relevant for "classic".
  catalogRow('ETC-USDT', 'Ethereum Classic', 30),
]

const SNAPSHOT: InstrumentsIndexSnapshot = {
  schemaVersion: INSTRUMENTS_INDEX_SCHEMA_VERSION,
  builtAt: 1_700_000_000_000,
  ccxtVersion: '4.5.71',
  venues: [
    { venue: 'gate', sweptAt: 1_700_000_000_000, status: 'ok', rows: 2 },
  ],
  pairs: [
    // Annotates an existing catalog row
    {
      symbol: 'PEPE-USDT',
      base: 'PEPE',
      quote: 'USDT',
      venues: { gate: 'PEPE_USDT', mexc: 'PEPEUSDT' },
    },
    // A long-tail listing the catalog has never heard of
    {
      symbol: 'TURBO-USDT',
      base: 'TURBO',
      quote: 'USDT',
      venues: { gate: 'TURBO_USDT' },
    },
    // What the server found at the Upbit in Korea.
    {
      symbol: 'BORA-KRW',
      base: 'BORA',
      quote: 'KRW',
      venues: { upbit: 'KRW-BORA' },
    },
    {
      symbol: 'SAND-USDT',
      base: 'SAND',
      quote: 'USDT',
      venues: { upbit: 'USDT-SAND' },
    },
    // The perp slice (schema v2): a settle-bearing row for a contract whose
    // venue tables have never been loaded locally.
    {
      symbol: 'WIF-USDT-USDT',
      base: 'WIF',
      quote: 'USDT',
      settle: 'USDT',
      venues: { 'bybit-futures': 'WIFUSDT', 'okx-futures': 'WIF-USDT-SWAP' },
    },
    // Two assets with a contract per settle currency, smallest first.
    {
      symbol: 'ETH-USDT-USDT',
      base: 'ETH',
      quote: 'USDT',
      settle: 'USDT',
      venues: { 'bybit-futures': 'ETHUSDT', 'okx-futures': 'ETH-USDT-SWAP' },
    },
    {
      symbol: 'BTC-USDC-USDC',
      base: 'BTC',
      quote: 'USDC',
      settle: 'USDC',
      venues: { 'okx-futures': 'BTC-USDC-SWAP' },
    },
    {
      symbol: 'BTC-USDT-USDT',
      base: 'BTC',
      quote: 'USDT',
      settle: 'USDT',
      venues: { 'bybit-futures': 'BTCUSDT', 'okx-futures': 'BTC-USDT-SWAP' },
    },
  ],
  tokens: [],
  equities: [],
}

const manager = {
  getPluginsForCapability: () => [
    {
      execute: async () => ({
        items: CATALOG,
        total: CATALOG.length,
        hasMore: false,
      }),
    },
  ],
  contextFor: ({ market }: { market: string | null }) => ({
    pair: '',
    market: market ?? '',
    timeframe: '1h',
    mode: 'paper' as const,
    country: '',
  }),
}

beforeAll(async () => {
  await writeKept(INSTRUMENTS_SNAPSHOT_KV_KEY, SNAPSHOT)
  await rebuildLocalInstrumentIndex(manager)
})

describe('searchLocalInstruments', () => {
  test('exact base match beats prefix and substring tiers', () => {
    const { items } = searchLocalInstruments('ETH')
    expect(items[0].symbol).toBe('ETH-USDT')
    // 'Ethereum Classic' is a name hit, never above the exact match
    const etc = items.findIndex((i) => i.symbol === 'ETC-USDT')
    expect(etc).toBeGreaterThan(0)
  })

  test('prefix beats substring: "PE" surfaces PEPE first', () => {
    const { items } = searchLocalInstruments('PE')
    expect(items[0].base).toBe('PEPE')
  })

  test('output ranks are positional, so rank-sorting consumers preserve order', () => {
    const { items } = searchLocalInstruments('USDT')
    expect(items.map((i) => i.rank)).toEqual(items.map((_, i) => i))
  })

  test('long-tail snapshot listings are searchable without any catalog entry', () => {
    const { items } = searchLocalInstruments('TURBO')
    expect(items.length).toBeGreaterThan(0)
    expect(items[0].symbol).toBe('TURBO-USDT')
    expect(items[0].kind).toBe('cex-pair')
  })

  // The server reads the Upbit in Korea, and ours are the ones around it.
  test('what only Korea trades is not found, and not said to be at Upbit', () => {
    expect(searchLocalInstruments('BORA').items).toEqual([])
    expect(getSymbolListings('BORA-KRW')).toBeNull()
    expect(getSymbolListings('SAND-USDT')?.snapshot).toEqual(['upbit'])
  })

  test('an unmatched query returns empty, not an error', () => {
    expect(searchLocalInstruments('ZZZZZZ').items).toEqual([])
  })

  test('a snapshot perp row indexes as a contract, never as a spot pair', () => {
    // The settle leg is the discriminator: without it the three-segment key
    // would rank as a spot pair and the picker's futures tab could not find
    // it at all.
    const { items } = searchLocalInstruments('WIF')
    expect(items[0].symbol).toBe('WIF-USDT-USDT')
    expect(items[0].assetClass).toBe('crypto-perp')
    expect(items[0].name).toBe('WIF perpetual')
    expect(items[0].kind).toBe('cex-pair')
  })
})

describe('listLocalPerps', () => {
  test('one contract per asset first, by the size of the asset', () => {
    const perps = listLocalPerps()
    expect(perps.map((inst) => inst.symbol)).toEqual([
      'BTC-USDT-USDT',
      'ETH-USDT-USDT',
      'WIF-USDT-USDT',
      'BTC-USDC-USDC',
    ])
    expect(perps.map((inst) => inst.rank)).toEqual([1, 2, 3, 4])
  })

  test('holds contracts only', () => {
    for (const inst of listLocalPerps()) {
      expect(inst.assetClass).toBe('crypto-perp')
    }
  })
})

describe('getSymbolListings', () => {
  test('snapshot evidence is reported separately from local evidence', () => {
    const listings = getSymbolListings('PEPE-USDT')
    expect(listings).not.toBeNull()
    expect(listings?.local).toEqual([])
    expect(listings?.snapshot?.sort()).toEqual(['gate', 'mexc'])
  })

  test('a pair the index knows nothing about is unknown, not unlisted', () => {
    expect(getSymbolListings('NOPE-USDT')).toBeNull()
  })

  test('perp snapshot evidence names the futures venues', () => {
    const listings = getSymbolListings('WIF-USDT-USDT')
    expect(listings?.local).toEqual([])
    expect(listings?.snapshot?.sort()).toEqual(['bybit-futures', 'okx-futures'])
  })

  test('catalog rows without listing evidence report empty evidence', () => {
    const listings = getSymbolListings('BTC-USDT')
    expect(listings).toEqual({ local: [], snapshot: [] })
  })
})
