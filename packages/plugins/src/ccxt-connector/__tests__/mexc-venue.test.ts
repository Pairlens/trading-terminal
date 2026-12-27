// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { isGeoRestrictedError } from '@pairlens/market-engine/errors'
import {
  MEXC_ADAPTER_INFO,
  mexcCcxtVenue,
  mexcMarketConnectorManifest,
} from '../venues/mexc'
import { isMexcBlocked, resolveMexcCcxtUrls } from '../venues/mexc-regions'
import { parseMexcMiniTicker, withMexcQuirks } from '../venues/mexc-exchange'
import { parseCcxtTicker } from '../parser'
import { PUBLIC_CTX } from './url-context'
import type { CcxtExchangeCtor } from '../types'

const BLOCKED = ['US', 'GB', 'UK', 'CA', 'CN', 'SG', 'HK']

describe('mexc manifest', () => {
  // Was `toEqual(nativeManifest)` until the native connector was deleted; the
  // identity it was guarding is pinned by value instead. See kucoin-venue.test.
  it('keeps the identity the terminal and stored user state key by', () => {
    expect(mexcMarketConnectorManifest.id).toBe('mexc-market-connector')
    expect(MEXC_ADAPTER_INFO.marketId).toBe('mexc')
    expect(MEXC_ADAPTER_INFO.displayName).toBe('MEXC')
  })

  it('declares no market-data:trades — the aggressor side is unmeasured', () => {
    const ids = mexcMarketConnectorManifest.capabilities.map((c) => c.id)
    expect(ids).not.toContain('market-data:trades')
    expect(ids).toContain('market-data:ticker-snapshot')
  })

  it('declares no trigger orders', () => {
    expect(
      mexcMarketConnectorManifest.metadata?.['triggerOrders'],
    ).toBeUndefined()
    expect(MEXC_ADAPTER_INFO.triggerOrders).toBeUndefined()
  })

  it('declares desktop-only in the spec half too', () => {
    expect(mexcCcxtVenue.requiresDesktop).toBe(true)
    expect(mexcMarketConnectorManifest.metadata?.['requiresDesktop']).toBe(true)
  })

  it('defaults to live mode, like the native', () => {
    expect(mexcCcxtVenue.defaultMode).toBe('live')
  })
})

describe('mexc region gate', () => {
  it('blocks the native seven, case-insensitively', () => {
    for (const code of BLOCKED) {
      expect(isMexcBlocked(code)).toBe(true)
      expect(isMexcBlocked(code.toLowerCase())).toBe(true)
      expect(resolveMexcCcxtUrls(code)).toBeNull()
    }
  })

  it('lets everyone else through', () => {
    expect(resolveMexcCcxtUrls('DE')).toEqual({
      rest: 'https://api.mexc.com',
      ws: 'wss://wbs-api.mexc.com/ws',
    })
    expect(resolveMexcCcxtUrls('')).not.toBeNull()
  })

  it('refuses market-data capabilities with a typed GeoRestrictedError', () => {
    for (const code of BLOCKED) {
      let thrown: unknown
      try {
        mexcCcxtVenue.geoCheck?.(code, 'market-data:candles')
      } catch (error) {
        thrown = error
      }
      expect(isGeoRestrictedError(thrown)).toBe(true)
      expect((thrown as Error).name).toBe('GeoRestrictedError')
    }
  })

  it('leaves non-market-data capabilities to the trading gate', () => {
    // Native parity: geoCheck only covers `market-data:*`; trading is refused
    // after slot resolution so a missing credential still reports as such.
    expect(() => mexcCcxtVenue.geoCheck?.('US', 'trading:orders')).not.toThrow()
  })

  it('refuses to even build an instance for a blocked region', () => {
    const exchange = { urls: { api: { spot: {}, ws: {} } } }
    expect(() =>
      mexcCcxtVenue.applyUrls?.(exchange as never, 'US', PUBLIC_CTX),
    ).toThrow(/not available in your region/)
  })

  it('points spot REST and the spot socket at the venue', () => {
    const exchange = {
      urls: { api: { spot: { public: '', private: '' }, ws: { spot: '' } } },
    }
    mexcCcxtVenue.applyUrls?.(exchange as never, 'DE', PUBLIC_CTX)
    expect(exchange.urls.api.spot).toEqual({
      public: 'https://api.mexc.com',
      private: 'https://api.mexc.com',
    })
    expect(exchange.urls.api.ws.spot).toBe('wss://wbs-api.mexc.com/ws')
  })
})

describe('mexc paging', () => {
  it('nudges the cursor and caps the page at the real spot limit', () => {
    expect(mexcCcxtVenue.historyPageParams?.(1_700_000_000_000)).toEqual({
      until: 1_699_999_999_999,
    })
    // Docs say 1000; the venue serves 500.
    expect(mexcCcxtVenue.maxHistoryLimit).toBe(500)
  })

  it('passes no orderbook depth — MEXC ignores it', () => {
    expect(mexcCcxtVenue.orderbookDepth).toBeUndefined()
  })
})

// ── miniTicker ───────────────────────────────────────────────────────────

/** A real frame, captured live 2026-08-11. */
const MINI_TICKER = {
  symbol: 'BTCUSDT',
  price: '63986.23',
  rate: '-0.0049',
  zonedRate: '0',
  high: '65372.97',
  low: '63824.58',
  volume: '439310138.69',
  quantity: '6808.38186171',
}

describe('parseMexcMiniTicker', () => {
  it('turns the fraction into a percent and keeps MEXC’s volume naming straight', () => {
    const parsed = parseMexcMiniTicker(
      MINI_TICKER,
      'BTC/USDT',
      1_786_408_745_035,
    )
    expect(parsed).toMatchObject({
      symbol: 'BTC/USDT',
      last: '63986.23',
      high: '65372.97',
      low: '63824.58',
      // `quantity` is base, `volume` is quote — the opposite of ccxt's names.
      baseVolume: '6808.38186171',
      quoteVolume: '439310138.69',
      percentage: -0.49,
      timestamp: 1_786_408_745_035,
    })
  })

  it('survives the bridge parser with a percent change and no fabricated spread', () => {
    const ticker = parseCcxtTicker(
      parseMexcMiniTicker(MINI_TICKER, 'BTC/USDT', 1_786_408_745_035),
    )
    expect(ticker.last).toBeCloseTo(63986.23, 6)
    expect(ticker.change24h).toBeCloseTo(-0.49, 6)
    expect(ticker.volume24h).toBeCloseTo(6808.38186171, 6)
    // The channel carries no top of book; 0 means "not provided".
    expect(ticker.bid).toBe(0)
    expect(ticker.ask).toBe(0)
    expect(ticker.ts).toBe(1_786_408_745_035)
  })

  it('drops a bad rate rather than reporting NaN', () => {
    const parsed = parseMexcMiniTicker(
      { ...MINI_TICKER, rate: '--' },
      'BTC/USDT',
      1_786_408_745_035,
    )
    expect(parsed['percentage']).toBeUndefined()
  })
})

const SPOT_MARKET = { id: 'BTCUSDT', symbol: 'BTC/USDT', spot: true }

function fakeMexcBase(state: {
  calls: Array<string>
  channels?: Array<string>
}) {
  class FakeMexc {
    options: Record<string, unknown> = {}
    markets: Record<string, unknown> = { 'BTC/USDT': SPOT_MARKET }
    tickers: Record<string, unknown> = {}
    async loadMarkets(): Promise<unknown> {
      return this.markets
    }
    market(): Record<string, unknown> {
      return SPOT_MARKET
    }
    safeMarket(): Record<string, unknown> {
      return SPOT_MARKET
    }
    safeTicker(ticker: Record<string, unknown>): Record<string, unknown> {
      return ticker
    }
    async watchSpotPublic(
      channel: string,
      messageHash: string,
    ): Promise<Record<string, unknown>> {
      state.channels?.push(`${messageHash} <- ${channel}`)
      return {}
    }
    handleProtobufMessage(): boolean {
      state.calls.push('handleProtobufMessage')
      return true
    }
    async unWatchTicker(): Promise<unknown> {
      state.calls.push('unWatchTicker')
      return undefined
    }
    async fetchSwapMarkets(): Promise<Array<unknown>> {
      state.calls.push('fetchSwapMarkets')
      return [{ id: 'BTC_USDT swap' }]
    }
    async watchOHLCV(): Promise<Array<Array<number>>> {
      state.calls.push('watchOHLCV')
      return [[1, 2, 3, 4, 5, 6]]
    }
    async watchTicker(): Promise<Record<string, unknown>> {
      state.calls.push('watchTicker')
      return {}
    }
    async watchOrderBook(): Promise<unknown> {
      state.calls.push('watchOrderBook')
      return { bids: [], asks: [] }
    }
    async watchTrades(): Promise<Array<unknown>> {
      state.calls.push('watchTrades')
      return []
    }
  }
  return withMexcQuirks(FakeMexc as unknown as CcxtExchangeCtor)
}

describe('withMexcQuirks', () => {
  it('takes the ticker off bookTicker and onto the 24h miniTicker channel', async () => {
    const state = {
      calls: [] as Array<string>,
      channels: [] as Array<string>,
    }
    const Exchange = fakeMexcBase(state)
    const exchange = new Exchange({})
    await exchange.watchTicker('BTC/USDT')
    expect(state.calls).not.toContain('watchTicker')
    expect(state.channels).toEqual([
      'ticker:BTC/USDT <- spot@public.miniTicker.v3.api.pb@BTCUSDT@UTC+0',
    ])
  })

  it('routes a miniTicker protobuf frame ccxt would have dropped', () => {
    const state = { calls: [] as Array<string> }
    const Exchange = fakeMexcBase(state)
    const exchange = new Exchange({}) as unknown as {
      handleProtobufMessage: (client: unknown, message: unknown) => boolean
      tickers: Record<string, unknown>
    }
    const resolved: Array<[unknown, string]> = []
    const client = {
      resolve: (value: unknown, hash: string) => resolved.push([value, hash]),
    }

    expect(
      exchange.handleProtobufMessage(client, {
        channel: 'spot@public.miniTicker.v3.api.pb@BTCUSDT@UTC+0',
        symbol: 'BTCUSDT',
        sendTime: '1786408745035',
        publicMiniTicker: MINI_TICKER,
      }),
    ).toBe(true)
    expect(state.calls).not.toContain('handleProtobufMessage')
    expect(resolved).toHaveLength(1)
    expect(resolved[0]?.[1]).toBe('ticker:BTC/USDT')
    expect(exchange.tickers['BTC/USDT']).toMatchObject({ percentage: -0.49 })
  })

  it('leaves every other protobuf channel to ccxt', () => {
    const state = { calls: [] as Array<string> }
    const Exchange = fakeMexcBase(state)
    const exchange = new Exchange({}) as unknown as {
      handleProtobufMessage: (client: unknown, message: unknown) => boolean
    }
    exchange.handleProtobufMessage(
      { resolve: () => {} },
      { channel: 'spot@public.kline.v3.api.pb@BTCUSDT@Min1' },
    )
    expect(state.calls).toEqual(['handleProtobufMessage'])
  })

  it('drops the swap market fan-out', async () => {
    const state = { calls: [] as Array<string> }
    const Exchange = fakeMexcBase(state)
    const exchange = new Exchange({}) as unknown as {
      fetchSwapMarkets: () => Promise<Array<unknown>>
    }
    expect(await exchange.fetchSwapMarkets()).toEqual([])
    expect(state.calls).toHaveLength(0)
  })
})

/**
 * On ccxt's own class. A fake kept saying yes while 4.5.99 changed how a
 * channel is given back, and what we sent would have opened it a second time.
 */
describe('mexc on the wire', () => {
  /** The ticker channel as MEXC sent it, 2026-12-27. */
  const FRAME =
    '0a2e73706f74407075626c69632e6d696e695469636b65722e76332e6170692e70624042544355534454405554432b301a074254435553445430b294b5b0ab34aa13790a0742544355534454120734393237362e321a062d302e30303222072d302e303031342a0834393732382e3931320834383638362e31353a0c3130373937333931352e3636420d323139312e37373636353238394a062d302e30303252072d302e303031325a0834393732382e3931620834383638362e3135'

  async function mexc() {
    const Mexc = await mexcCcxtVenue.loadExchangeClass()
    const sent: Array<Record<string, unknown>> = []
    const exchange = new Mexc({}) as unknown as {
      setMarkets: (markets: Array<unknown>) => void
      safeMarketStructure: (market: unknown) => unknown
      watch: unknown
      watchTicker: (symbol: string) => Promise<unknown>
      unWatchTicker: (symbol: string) => Promise<unknown>
      handleBinaryMessage: (client: unknown, frame: Uint8Array) => void
    }
    exchange.setMarkets([
      exchange.safeMarketStructure({
        ...SPOT_MARKET,
        base: 'BTC',
        quote: 'USDT',
        type: 'spot',
      }),
    ])
    exchange.watch = async (
      _url: string,
      _hash: string,
      frame: Record<string, unknown>,
    ) => {
      sent.push(frame)
      return {}
    }
    return { exchange, sent }
  }

  it('gives back the very channel it opened', async () => {
    const { exchange, sent } = await mexc()
    await exchange.watchTicker('BTC/USDT')
    await exchange.unWatchTicker('BTC/USDT')
    const params = ['spot@public.miniTicker.v3.api.pb@BTCUSDT@UTC+0']
    expect(sent).toMatchObject([
      { method: 'SUBSCRIPTION', params },
      { method: 'UNSUBSCRIPTION', params },
    ])
  })

  it('reads a binary frame into the ticker of the day', async () => {
    const { exchange } = await mexc()
    const resolved: Array<[unknown, string]> = []
    exchange.handleBinaryMessage(
      {
        resolve: (value: unknown, hash: string) => resolved.push([value, hash]),
      },
      Uint8Array.from(Buffer.from(FRAME, 'hex')),
    )
    expect(resolved).toHaveLength(1)
    expect(resolved[0]?.[1]).toBe('ticker:BTC/USDT')
    expect(parseCcxtTicker(resolved[0]?.[0] as never)).toMatchObject({
      last: 49276.2,
      change24h: -0.2,
      high24h: 49728.91,
      low24h: 48686.15,
      volume24h: 2191.77665289,
    })
  })
})
