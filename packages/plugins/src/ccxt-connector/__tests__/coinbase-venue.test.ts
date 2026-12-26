// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Coinbase's identity has to be byte-identical to the native connector's — the
 * plugin id is what credential provisioning derives
 * (`${market}-market-connector`) and the manifest is the only thing the
 * terminal reads to decide a venue exists, what it is called and whether it is
 * desktop-only. Everything else here is the venue's two measured quirks: the
 * REST candle window, and the inverted trade side.
 */

import { describe, expect, it } from 'bun:test'
import {
  COINBASE_HISTORY_FOLD,
  coinbaseCandleWindow,
  coinbaseCcxtVenue,
  coinbaseLiveSource,
  coinbaseMarketConnectorManifest,
} from '../venues/coinbase'
import { normalizeCcxtOrder } from '../orders'
import { parseCcxtTrade } from '../parser'
import { wireMarket } from '../../test-utils/order-wire'

describe('coinbase manifest parity', () => {
  const manifest = coinbaseMarketConnectorManifest

  it('keeps the native identity', () => {
    expect(manifest.id).toBe('coinbase-market-connector')
    expect(manifest.name).toBe('Coinbase Market Connector')
    expect(manifest.description).toBe(
      'Direct market data and trading via Coinbase Advanced Trade APIs',
    )
    expect(manifest.metadata?.['abbr']).toBe('CB')
    expect(manifest.metadata?.['requiresDesktop']).toBe(true)
    expect(manifest.metadata?.['triggerOrders']).toBe(true)
  })

  it('declares the venue capabilities the terminal scopes by market', () => {
    const byId = new Map(manifest.capabilities.map((c) => [c.id, c]))
    expect(byId.get('market-data:candles')?.markets).toEqual(['coinbase'])
    expect(byId.get('market-data:trades')?.streaming).toBe(true)
    // The bulk snapshot serves the whole app, behind first-party providers.
    expect(byId.get('market-data:ticker-snapshot')?.markets).toEqual(['*'])
    expect(byId.get('market-data:ticker-snapshot')?.priority).toBe(20)
    expect(byId.has('market-data:discovery')).toBe(false)
  })

  it('refuses in a CORS-constrained browser at the spec level too', () => {
    expect(coinbaseCcxtVenue.requiresDesktop).toBe(true)
  })
})

describe('coinbase candles', () => {
  it('has no candle channel, so every timeframe rides the tape', () => {
    expect(coinbaseLiveSource().kind).toBe('trades')
  })

  it('folds the two timeframes the venue does not serve', () => {
    expect(COINBASE_HISTORY_FOLD).toEqual({ '4h': '1h', '1w': '1d' })
  })

  it('sizes the REST window from the timeframe, in seconds', () => {
    const endTs = Date.UTC(2026, 7, 10, 12)
    const window = coinbaseCandleWindow('1h', 300, endTs)
    const start = Number(window['start'])
    const end = Number(window['end'])
    // Exclusive by a second: the venue returns the bar sitting on the cursor,
    // and one duplicated boundary bar latches `exhausted` for the session.
    expect(end).toBe(endTs / 1000 - 1)
    expect(end - start).toBe(3600 * 301)
  })

  it('never inverts the window, which the venue answers with a 400', () => {
    for (const timeframe of ['1m', '5m', '15m', '30m', '1h', '2h', '1d']) {
      const w = coinbaseCandleWindow(timeframe, 300, Date.UTC(2020, 0, 1))
      expect(Number(w['start'])).toBeLessThan(Number(w['end']))
    }
  })

  it('reads recent history when no cursor is given', () => {
    const window = coinbaseCandleWindow('1m', 300)
    expect(Number(window['end'])).toBeGreaterThan(Date.now() / 1000 - 5)
  })
})

describe('coinbase market ids', () => {
  it('synthesizes BASE-QUOTE, which is what the venue uses', () => {
    expect(coinbaseCcxtVenue.synthesizeMarket?.('BTC-USDT')).toMatchObject({
      id: 'BTC-USDT',
      symbol: 'BTC/USDT',
      base: 'BTC',
      quote: 'USDT',
      spot: true,
    })
  })
})

describe('coinbase trade side', () => {
  /**
   * Coinbase names the MAKER's side on `market_trades` (measured: 11.9%
   * agreement with the aggressor as sent, 88.1% inverted). Up to ccxt 4.5.71
   * the connector flipped it; since 4.5.97 ccxt's `parseTrade` flips a public
   * trade itself, so the connector's flip came off. This runs ccxt's own
   * parser so a bump that changes it again fails here rather than on the tape.
   */
  type TradeParser = {
    parseTrade: (trade: unknown, market?: unknown) => Record<string, unknown>
  }
  const MARKET = { id: 'BTC-USD', symbol: 'BTC/USD', base: 'BTC', quote: 'USD' }

  async function parser(): Promise<TradeParser> {
    const Exchange =
      (await coinbaseCcxtVenue.loadExchangeClass()) as unknown as new (
        config: Record<string, unknown>,
      ) => TradeParser
    return new Exchange({})
  }

  it('reports the aggressor on a public print', async () => {
    const exchange = await parser()
    const frame = (side: string) => ({
      trade_id: '1',
      product_id: 'BTC-USD',
      price: '100000.00',
      size: '0.01',
      side,
      time: '2026-12-16T10:00:00.000000Z',
    })
    // A resting BUY was hit, so the aggressor sold, and the other way round.
    expect(exchange.parseTrade(frame('BUY'), MARKET)['side']).toBe('sell')
    expect(exchange.parseTrade(frame('SELL'), MARKET)['side']).toBe('buy')
    expect(
      parseCcxtTrade(exchange.parseTrade(frame('BUY'), MARKET))?.side,
    ).toBe('sell')
  })

  it("leaves the user's own fills alone", async () => {
    // A fill carries order_id: its side is the user's order, not the maker's.
    const exchange = await parser()
    const fill = {
      entry_id: 'e1',
      trade_id: '1',
      order_id: 'o1',
      product_id: 'BTC-USD',
      price: '100000.00',
      size: '0.01',
      side: 'BUY',
      trade_time: '2026-12-16T10:00:00.000000Z',
    }
    expect(exchange.parseTrade(fill, MARKET)['side']).toBe('buy')
  })
})

describe('a stop loss and a take profit as one order', () => {
  it('comes back with its size and both prices', async () => {
    // ccxt does not know the type: size and prices were empty in the list.
    const Exchange = await coinbaseCcxtVenue.loadExchangeClass()
    const exchange = new Exchange({}) as any
    exchange.setMarkets([wireMarket(coinbaseCcxtVenue, false)])
    const raw = {
      order_id: 'an-exit',
      product_id: 'BTC-USD',
      side: 'SELL',
      status: 'OPEN',
      filled_size: '0',
      created_time: '2026-12-16T10:00:00.000000Z',
      order_type: 'BRACKET',
      order_configuration: {
        trigger_bracket_gtc: {
          base_size: '0.01',
          limit_price: '63000',
          stop_trigger_price: '57000',
        },
      },
    }
    const order = exchange.parseOrder(raw)
    expect(order.info).toBe(raw)
    expect(normalizeCcxtOrder(order)).toMatchObject({
      orderId: 'an-exit',
      side: 'sell',
      type: 'limit',
      size: '0.01',
      price: '63000',
      triggerPrice: '57000',
      status: 'live',
    })
  })
})
