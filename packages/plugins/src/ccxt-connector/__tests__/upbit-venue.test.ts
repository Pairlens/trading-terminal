// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Upbit's two ways to be silently wrong: a market id built the usual way round
 * (its ids are QUOTE-BASE) and a host left on ccxt's Korean default, which is a
 * different exchange with a different market list. Both are asserted here,
 * along with the manifest identity and the timeframes that need folding.
 */

import { describe, expect, it } from 'bun:test'
import {
  UPBIT_HISTORY_FOLD,
  upbitCcxtVenue,
  upbitLiveSource,
  upbitMarketConnectorManifest,
} from '../venues/upbit'
import {
  resolveUpbitHost,
  resolveUpbitQuoteCurrencies,
} from '../venues/upbit-regions'
import { fromCcxtSymbol, parseCcxtTicker, toCcxtSymbol } from '../parser'
import { assertTickerConformant } from '../../test-utils/conformance'
import { PUBLIC_CTX } from './url-context'
import type { CcxtExchangeLike } from '../types'

describe('upbit manifest parity', () => {
  const manifest = upbitMarketConnectorManifest

  it('keeps the native identity, including the display name', () => {
    expect(manifest.id).toBe('upbit-market-connector')
    expect(manifest.name).toBe('Upbit Market Connector')
    // 'Upbit Global' is what the store card reads; the terminal's venue label
    // comes from `name` minus the suffix, so the two differ on purpose.
    expect(manifest.description).toContain('Upbit Global')
    expect(manifest.metadata?.['abbr']).toBe('UPB')
    expect(manifest.metadata?.['gradient']).toBe('from-blue-500 to-blue-700')
  })

  it('advertises no trigger orders, because the venue has none at all', () => {
    expect(manifest.metadata?.['triggerOrders']).toBeUndefined()
  })

  it('is not desktop-gated — every regional host is CORS-open', () => {
    expect(manifest.metadata?.['requiresDesktop']).toBeUndefined()
    expect(upbitCcxtVenue.requiresDesktop).toBeUndefined()
  })
})

describe('upbit market ids are reversed', () => {
  it('synthesizes QUOTE-BASE while keeping the unified symbol BASE/QUOTE', () => {
    const market = upbitCcxtVenue.synthesizeMarket?.('BTC-USDT')
    expect(market).toMatchObject({
      id: 'USDT-BTC',
      symbol: 'BTC/USDT',
      base: 'BTC',
      quote: 'USDT',
      baseId: 'BTC',
      quoteId: 'USDT',
    })
  })

  it('round-trips the app pair through the ccxt symbol both ways', () => {
    const market = upbitCcxtVenue.synthesizeMarket?.('ETH-SGD')
    expect(market?.symbol).toBe(toCcxtSymbol('ETH-SGD'))
    expect(fromCcxtSymbol(market?.symbol ?? '')).toBe('ETH-SGD')
    // The reversal must not leak into the app-facing pair.
    expect(fromCcxtSymbol('SGD/ETH')).not.toBe('ETH-SGD')
  })
})

describe('upbit regional routing', () => {
  it('never leaves ccxt on the Korean host', () => {
    expect(resolveUpbitHost('')).toBe('sg-api.upbit.com')
    expect(resolveUpbitHost('sg')).toBe('sg-api.upbit.com')
    expect(resolveUpbitHost('ID')).toBe('id-api.upbit.com')
    expect(resolveUpbitHost('th')).toBe('th-api.upbit.com')
    expect(resolveUpbitHost('KR')).toBe('sg-api.upbit.com')
  })

  it('moves REST and the socket together through `hostname`', () => {
    const exchange = {
      hostname: 'api.upbit.com',
      urls: { api: {} },
    } as unknown as CcxtExchangeLike
    upbitCcxtVenue.applyUrls?.(exchange, 'ID', PUBLIC_CTX)
    expect(exchange.hostname).toBe('id-api.upbit.com')
  })

  it('keeps the region quote contract the native encodes', () => {
    expect(resolveUpbitQuoteCurrencies('ID')).toEqual(['IDR', 'BTC', 'USDT'])
    expect(resolveUpbitQuoteCurrencies('TH')).toEqual(['THB', 'BTC', 'USDT'])
    expect(resolveUpbitQuoteCurrencies('')).toEqual(['SGD', 'BTC', 'USDT'])
  })
})

describe('upbit candles', () => {
  it('takes every timeframe off the tape — watchOHLCV only does 1s', () => {
    expect(upbitLiveSource().kind).toBe('trades')
  })

  it('folds 2h, the one terminal timeframe the minutes endpoint lacks', () => {
    expect(UPBIT_HISTORY_FOLD).toEqual({ '2h': '1h' })
  })

  it('pages with an ISO cursor nudged off the inclusive boundary', () => {
    const endTs = Date.UTC(2026, 7, 10, 12)
    const params = upbitCcxtVenue.historyPageParams?.(endTs) ?? {}
    expect(params['to']).toBe(new Date(endTs - 1).toISOString())
  })

  it('asks for no more than the 200 the count parameter allows', () => {
    expect(upbitCcxtVenue.maxHistoryLimit).toBe(200)
  })
})

describe('upbit 24h change', () => {
  /**
   * A REST/WS ticker row as Upbit sends it (measured shape, 2026-08-11). The
   * venue's `signed_change_rate` is a FRACTION: -0.0016 means -0.16%. Up to
   * ccxt 4.5.71 that fraction came through as `percentage` and the connector
   * scaled it; 4.5.97 derives `percentage` from `opening_price` instead, so the
   * scaling came off. This runs ccxt's own parser so a bump that changes it
   * again fails here rather than on the watchlist.
   */
  const ROW = {
    market: 'SGD-BTC',
    trade_timestamp: 1765880000000,
    opening_price: 83507,
    high_price: 83900,
    low_price: 83000,
    trade_price: 83370,
    prev_closing_price: 83507,
    signed_change_price: -137,
    signed_change_rate: -0.001640581,
    acc_trade_volume_24h: 1.5,
    acc_trade_price_24h: 125000,
  }

  it('comes out of ccxt as a percent, so nothing scales it again', async () => {
    const Exchange =
      (await upbitCcxtVenue.loadExchangeClass()) as unknown as new (
        config: Record<string, unknown>,
      ) => {
        parseTicker: (
          ticker: unknown,
          market?: unknown,
        ) => Record<string, unknown>
      }
    const market = {
      id: 'SGD-BTC',
      symbol: 'BTC/SGD',
      base: 'BTC',
      quote: 'SGD',
    }
    const parsed = new Exchange({}).parseTicker(ROW, market)
    // (83370 - 83507) / 83507 = -0.16405%, not the raw -0.0016 fraction.
    expect(Number(parsed['percentage'])).toBeCloseTo(-0.16405, 4)
    const ticker = parseCcxtTicker(parsed)
    expect(ticker.change24h).toBeCloseTo(-0.16405, 4)
    assertTickerConformant(ticker, 'upbit ticker')
  })
})
