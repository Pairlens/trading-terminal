// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Kalshi candles, driven through the REAL ccxt class.
 *
 * Kalshi leaves the candle in progress out of a window that ends now, and that
 * is the window ccxt asks for. It also publishes candles for Yes alone, and
 * ccxt hands those out for No as they are. Only the network is faked here, and it answers
 * as the venue does: the candles that END inside the window, plus the one in
 * progress when the window reaches past now, and never one after that.
 */

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
} from 'bun:test'
import { createPredictionConnectorPlugin } from '../index'
import { parsePredictionOhlcvBatch } from '../parser'
import {
  KALSHI_NO_SUFFIX,
  kalshiMarketConnectorManifest,
  kalshiPredictionVenue,
} from '../venues/kalshi'
import { pinCliPlatform } from './platform-pin'
import type { PredictionExchangeLike, PredictionVenueConfig } from '../types'

pinCliPlatform()

const TICKER = 'KXBTCD-26DEC2709-T49599.99'
const MINUTE_S = 60
const HOUR_S = 3_600
const DAY_S = 86_400
/** 2026-12-27T13:43:00Z, forty-three minutes into the contract's only hour. */
const NOW_S = Date.UTC(2026, 11, 27, 13, 43) / 1_000
const OPENED_S = Date.UTC(2026, 11, 27, 13) / 1_000
/** Midnight in New York, where Kalshi's day ends. */
const DAY_END_S = Date.UTC(2026, 11, 27, 5) / 1_000

/** What the venue answers for a contract that opened at `openedS`. */
function candlesticks(url: URL, openedS: number): Array<unknown> {
  const from = Number(url.searchParams.get('start_ts'))
  const to = Number(url.searchParams.get('end_ts'))
  const length = Number(url.searchParams.get('period_interval')) * MINUTE_S
  const anchor = length === DAY_S ? DAY_END_S : 0
  const endOf = (at: number) =>
    anchor + (Math.floor((at - anchor) / length) + 1) * length
  const rows: Array<unknown> = []
  for (let end = endOf(openedS); end <= endOf(NOW_S); end += length) {
    if (end < from || end > to) continue
    rows.push({
      end_period_ts: end,
      price: {
        open_dollars: '0.5000',
        high_dollars: '0.6100',
        low_dollars: '0.4000',
        close_dollars: '0.4200',
      },
      volume_fp: '10.00',
    })
  }
  return rows
}

function venueOpenedAt(openedS: number): {
  venue: PredictionVenueConfig
  requests: Array<URL>
} {
  const requests: Array<URL> = []
  const answer = async (input: string | URL | Request): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    requests.push(url)
    return Response.json({ candlesticks: candlesticks(url, openedS) })
  }
  const venue: PredictionVenueConfig = {
    ...kalshiPredictionVenue,
    loadExchangeClass: async () => {
      const Real = await kalshiPredictionVenue.loadExchangeClass()
      return class extends Real {
        constructor(config: Record<string, unknown>) {
          super(config)
          // Resolving an outcome is its own request and not under test.
          Object.assign(this, {
            loadOutcome: async () => ({}),
            outcome: (id: string) => ({
              outcomeId: id,
              label: id.endsWith(KALSHI_NO_SUFFIX) ? 'NO' : 'YES',
              info: { ticker: TICKER, seriesTicker: 'KXBTCD' },
            }),
          })
          // The host puts its own fetch here, so ours stays in front of it.
          Object.defineProperty(this, 'fetchImplementation', {
            get: () => answer,
            set: () => {},
          })
        }
      }
    },
  }
  return { venue, requests }
}

async function exchangeOf(
  venue: PredictionVenueConfig,
): Promise<PredictionExchangeLike> {
  const Exchange = await venue.loadExchangeClass()
  return new Exchange({ enableRateLimit: false })
}

describe('kalshi candles', () => {
  beforeEach(() => {
    setSystemTime(NOW_S * 1_000)
  })
  afterEach(() => {
    setSystemTime()
  })

  it('charts a contract that is younger than one candle', async () => {
    const { venue } = venueOpenedAt(OPENED_S)
    const exchange = await exchangeOf(venue)

    const candles = parsePredictionOhlcvBatch(
      await exchange.fetchOHLCV(TICKER, '1h', undefined, 200),
    )

    expect(candles.map((candle) => candle.ts)).toEqual([OPENED_S * 1_000])
  })

  it('tells the terminal such a contract is listed', async () => {
    // One candle is what the availability check asks for, and none is what
    // hides the book, the tape and the ticket.
    const { venue } = venueOpenedAt(OPENED_S)
    const plugin = createPredictionConnectorPlugin(
      venue,
      kalshiMarketConnectorManifest,
      { outcomeStorage: { getItem: () => null, setItem: () => {} } },
    )
    try {
      const probed = (await plugin.execute({
        capability: 'market-data:history',
        params: { pair: TICKER, timeframe: '1h', limit: 1 },
        context: {
          pair: TICKER,
          market: 'kalshi',
          timeframe: '1h',
          mode: 'paper',
          country: 'DE',
        },
      })) as Array<unknown>
      expect(probed.length).toBe(1)
    } finally {
      await plugin.destroy?.()
    }
  })

  for (const [timeframe, opened] of [
    ['1m', NOW_S],
    ['1h', OPENED_S],
    ['1d', DAY_END_S],
  ] as const) {
    it(`ends a ${timeframe} chart on the candle in progress`, async () => {
      const { venue } = venueOpenedAt(NOW_S - 40 * DAY_S)
      const exchange = await exchangeOf(venue)

      for (const limit of [3, 300]) {
        const candles = parsePredictionOhlcvBatch(
          await exchange.fetchOHLCV(TICKER, timeframe, undefined, limit),
        )
        expect(candles.at(-1)?.ts, `${limit} candles`).toBe(opened * 1_000)
      }
    })
  }

  it('charts the No side at what No costs', async () => {
    const { venue } = venueOpenedAt(OPENED_S)
    const exchange = await exchangeOf(venue)
    const chart = async (key: string) =>
      parsePredictionOhlcvBatch(
        await exchange.fetchOHLCV(key, '1h', undefined, 200),
      )

    const ts = OPENED_S * 1_000
    expect(await chart(TICKER)).toEqual([
      { ts, open: 0.5, high: 0.61, low: 0.4, close: 0.42, volume: 10 },
    ])
    expect(await chart(`${TICKER}${KALSHI_NO_SUFFIX}`)).toEqual([
      { ts, open: 0.5, high: 0.6, low: 0.39, close: 0.58, volume: 10 },
    ])
  })

  it('leaves the window alone while scrolling back', async () => {
    const { venue, requests } = venueOpenedAt(NOW_S - 40 * DAY_S)
    const exchange = await exchangeOf(venue)
    const end = OPENED_S - 300 * HOUR_S

    await exchange.fetchOHLCV(TICKER, '1h', (end - 200 * HOUR_S) * 1_000, 200)

    expect(requests.length).toBe(1)
    expect(Number(requests[0].searchParams.get('start_ts'))).toBe(
      end - 200 * HOUR_S,
    )
    expect(Number(requests[0].searchParams.get('end_ts'))).toBe(end)
  })
})
