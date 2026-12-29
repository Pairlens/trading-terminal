// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Crypto.com venue wiring, the ccxt defect the venue module repairs, and the
 * one it no longer has to.
 *
 * Both were caught by a live cross-venue comparison rather than by types: ccxt
 * reported BTC/USDT at `-0.0156%` while ByBit said `-1.58%` and Bitget
 * `-1.575%` for the same minute, and the bulk snapshot came back with 925 rows
 * against 582 listed spot pairs. Both are silent: the shapes are valid, the
 * numbers are wrong. ccxt 4.5.99 scales the change itself, which is why that
 * half is tested on ccxt's own class: only that notices when it changes back.
 */

import { beforeAll, describe, expect, it } from 'bun:test'
import { parseCcxtBulkTickerRow, parseCcxtTicker } from '../parser'
import {
  CRYPTOCOM_ADAPTER_INFO,
  applyCryptocomPaperUrls,
  cryptocomCcxtVenue,
  cryptocomMarketConnectorManifest,
  patchCryptocom,
} from '../venues/cryptocom'
import { PUBLIC_CTX } from './url-context'

function declaration(capability: string) {
  return cryptocomMarketConnectorManifest.capabilities.find(
    (entry) => entry.id === capability,
  )
}

/** The slice of ccxt's Crypto.com class the patch wraps. */
class FakeCryptocom {
  markets: Record<string, unknown> | undefined = {
    'BTC/USDT': { spot: true },
    'WAL/USD:USD': { spot: false, swap: true },
  }

  constructor(_config: Record<string, unknown>) {}

  async fetchTickers(): Promise<Record<string, unknown>> {
    return {
      'BTC/USDT': { last: 64000, percentage: -1.58 },
      'WAL/USD:USD': { last: 0.4, percentage: 2 },
    }
  }

  createOrderRequest(): Record<string, unknown> {
    return {}
  }
}

describe('cryptocom manifest', () => {
  it('keeps the native identity so persisted state and credentials still resolve', () => {
    expect(cryptocomMarketConnectorManifest.id).toBe(
      'cryptocom-market-connector',
    )
    expect(cryptocomMarketConnectorManifest.name).toBe(
      'Crypto.com Market Connector',
    )
    expect(CRYPTOCOM_ADAPTER_INFO.marketId).toBe('cryptocom')
    expect(CRYPTOCOM_ADAPTER_INFO.displayName).toBe('Crypto.com')
  })

  it('carries the native metadata the terminal reads for the venue card', () => {
    expect(cryptocomMarketConnectorManifest.metadata).toMatchObject({
      assetClass: 'crypto-spot',
      abbr: 'CDC',
      triggerOrders: true,
    })
    expect(cryptocomMarketConnectorManifest.metadata?.['requiresDesktop']).toBe(
      undefined,
    )
  })

  it('scopes the bulk snapshot to every market and the tape to cryptocom', () => {
    expect(declaration('market-data:ticker-snapshot')).toMatchObject({
      markets: ['*'],
      priority: 20,
    })
    expect(declaration('market-data:trades')).toMatchObject({
      markets: ['cryptocom'],
      streaming: true,
    })
  })
})

describe('cryptocom 24h change', () => {
  type Parsers = Record<
    'parseTicker' | 'parseWsTicker',
    (ticker: unknown) => Record<string, unknown>
  >
  /** `c` is a fraction: this is -1.58%, and 65027.43 a day ago. */
  const RAW = { i: 'BTC_USDT', a: '64000', c: '-0.0158' }
  let exchange: Parsers

  beforeAll(async () => {
    const Cryptocom = await cryptocomCcxtVenue.loadExchangeClass()
    exchange = new Cryptocom({}) as unknown as Parsers
  })

  // They are separate methods with a scaling each: the snapshot goes through
  // the first and the live chart header through the second.
  for (const parser of ['parseTicker', 'parseWsTicker'] as const) {
    it(`reaches the app as a percent through ccxt's ${parser}`, () => {
      const parsed = exchange[parser](RAW)
      expect(parsed['open']).toBeCloseTo(64000 / (1 - 0.0158), 6)
      const ticker = parseCcxtTicker(parsed)
      expect(ticker.change24h).toBe(-1.58)
      expect(ticker.last).toBe(64000)
    })
  }
})

describe('cryptocom bulk snapshot is the listing signal', () => {
  it('drops perpetuals, which would arrive as plausible-looking spot rows', async () => {
    const Patched = patchCryptocom(FakeCryptocom)
    const exchange = new Patched({})
    const tickers = await exchange.fetchTickers()
    expect(Object.keys(tickers)).toEqual(['BTC/USDT'])
  })

  it('is not something the shared parser can catch on its own', () => {
    // A perp's unified symbol loses its settlement suffix on the way to a
    // Pairlens pair, so it looks exactly like a listed spot pair.
    const row = parseCcxtBulkTickerRow('WAL/USD:USD', {
      last: 0.4,
      percentage: 2,
    })
    expect(row?.symbol).toBe('WAL-USD')
  })

  it('passes the tickers through untouched when no market table is loaded yet', async () => {
    const Patched = patchCryptocom(FakeCryptocom)
    const exchange = new Patched({})
    exchange.markets = undefined
    expect(Object.keys(await exchange.fetchTickers())).toHaveLength(2)
  })
})

describe('cryptocom urls', () => {
  it('points every REST section at production, whatever the mode', () => {
    const exchange = { urls: { api: { base: '', v1: '', v2: '' } } }
    cryptocomCcxtVenue.applyUrls?.(
      exchange as unknown as Parameters<
        NonNullable<typeof cryptocomCcxtVenue.applyUrls>
      >[0],
      '',
      PUBLIC_CTX,
    )
    expect(exchange.urls.api).toEqual({
      base: 'https://api.crypto.com',
      v1: 'https://api.crypto.com/exchange/v1',
      v2: 'https://api.crypto.com/v2',
    })
  })

  it('keeps the UAT sandbox opt-in, so paper charts still read the real market', () => {
    const exchange = {
      urls: { api: { base: 'https://api.crypto.com', v1: '', v2: '', ws: {} } },
    }
    applyCryptocomPaperUrls(exchange)
    expect(exchange.urls.api.base).toBe('https://uat-api.3ona.co')
    expect(exchange.urls.api.ws).toEqual({
      public: 'wss://uat-stream.3ona.co/exchange/v1/market',
      private: 'wss://uat-stream.3ona.co/exchange/v1/user',
    })
  })
})

describe('cryptocom venue config', () => {
  it('caps a page at the 300 candles the endpoint serves', () => {
    expect(cryptocomCcxtVenue.maxHistoryLimit).toBe(300)
  })

  it('nudges the inclusive `end_ts` cursor', () => {
    expect(cryptocomCcxtVenue.historyPageParams?.(1_700_000_000_000)).toEqual({
      until: 1_699_999_999_999,
    })
  })

  it('keeps 2h (served, absent from ccxt s table) and not 3d (not served)', () => {
    expect(cryptocomCcxtVenue.timeframeOverrides?.['2h']).toBe('2h')
    expect(cryptocomCcxtVenue.timeframeOverrides?.['3d']).toBe(undefined)
    expect(CRYPTOCOM_ADAPTER_INFO.supportedTimeframes).not.toContain('3d')
  })

  it('synthesizes the underscore market id a cold profile needs to subscribe', () => {
    expect(cryptocomCcxtVenue.synthesizeMarket?.('BTC-USDT')).toMatchObject({
      id: 'BTC_USDT',
      symbol: 'BTC/USDT',
      spot: true,
    })
  })
})
