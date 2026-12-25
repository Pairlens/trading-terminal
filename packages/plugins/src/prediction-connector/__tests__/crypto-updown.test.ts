// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The crypto up/down classifier, pinned against both venues' real payloads.
 *
 * Every fixture below is copied from a live call — Kalshi's
 * `fetchEvents({ series_ticker: 'KXBTC15M' })` on 2026-08-20 and gamma's
 * `/events?series_slug=btc-up-or-down-hourly` on 2026-12-23, through ccxt's own
 * parsers — with only the fields the classifier reads kept. They pin the four
 * things that are venue facts rather than choices:
 *
 *  - Kalshi publishes the target as `floor_strike` and prices the book in
 *    `info`, leaving ccxt's unified outcome `price` undefined.
 *  - Polymarket fills the unified price, and publishes the target on the
 *    EVENT's metadata once the window has opened.
 *  - Kalshi labels the sides YES/NO and Polymarket Up/Down.
 *  - A gamma listing ordered by volume returns windows that settled months
 *    ago, so the clock is what decides whether a row is live.
 */
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test'

import {
  UPDOWN_SERIES_LIMIT,
  classifyUpDown,
  openWindows,
  sideOf,
} from '../crypto-updown'
import { fetchCryptoUpDownEvents } from '../events'
import { OutcomeKeyMap } from '../outcome-keys'
import { OutcomeResolver } from '../outcomes'
import { kalshiPredictionVenue } from '../venues/kalshi'
import {
  fetchPolymarketUpDownSeries,
  polymarketPredictionVenue,
} from '../venues/polymarket'
import { fakeExchange, memoryStorage } from './fake-exchange'
import type { PredictionExchangeLike } from '../types'
import type { UpDownSeriesSpec } from '../crypto-updown'
import type { PredictionEventSummary } from '@pairlens/shared/instrument-types'

const KALSHI_SPEC: UpDownSeriesSpec = {
  asset: 'BTC',
  spotPair: 'BTC-USD',
  horizon: '15m',
  settlementSource: 'CF Benchmarks RTI',
  scope: { series_ticker: 'KXBTC15M' },
  windowMs: 15 * 60_000,
  referenceBasis: 'venue',
  referenceExact: true,
}

const PM_HOURLY_SPEC: UpDownSeriesSpec = {
  asset: 'BTC',
  spotPair: 'BTC-USD',
  horizon: 'hourly',
  // Deliberately not what the market states, so a test can tell the two apart.
  settlementSource: 'series fallback',
  scope: { series_slug: 'btc-up-or-down-hourly' },
  windowMs: 60 * 60_000,
  referenceBasis: 'candle-open',
  referenceTimeframe: '1h',
  referenceExact: false,
}

const PM_DAILY_SPEC: UpDownSeriesSpec = {
  ...PM_HOURLY_SPEC,
  horizon: 'daily',
  scope: { series_slug: 'btc-up-or-down-daily' },
  windowMs: 24 * 60 * 60_000,
}

/** Kalshi KXBTC15M-26AUG192030, fields the classifier reads. */
const KALSHI_RAW = {
  id: 'KXBTC15M-26AUG192030',
  markets: [
    {
      id: 'KXBTC15M-26AUG192030-30',
      info: {
        floor_strike: 69506.94,
        open_time: '2026-08-20T00:15:00Z',
        close_time: '2026-08-20T00:30:00Z',
        last_price_dollars: '0.7200',
        yes_bid_dollars: '0.7200',
        yes_ask_dollars: '0.7300',
        no_bid_dollars: '0.2700',
        no_ask_dollars: '0.2800',
        status: 'active',
      },
    },
  ],
}

const KALSHI_SUMMARY: PredictionEventSummary = {
  id: 'KXBTC15M-26AUG192030',
  market: 'kalshi',
  title: 'BTC 15 min · $69,506.94 target',
  endMs: 1787185800000,
  markets: [
    {
      id: 'KXBTC15M-26AUG192030-30',
      title: 'BTC price up in next 15 mins?',
      outcomes: [
        { pairKey: 'KXBTC15M-26AUG192030-30', label: 'YES' },
        { pairKey: 'KXBTC15M-26AUG192030-30-NO', label: 'NO' },
      ],
    },
  ],
}

/** Polymarket btc-updown-1h-1798027200, through ccxt's own parsers. */
const PM_RAW = {
  id: 'btc-updown-1h-1798027200',
  info: { eventMetadata: { priceToBeat: 47183.542628017014 } },
  markets: [
    {
      id: '0x45034bdd',
      info: {
        slug: 'btc-updown-1h-1798027200',
        eventStartTime: '2026-12-23T12:00:00Z',
        resolutionSource:
          'https://data.chain.link/streams/btc-usd-twap-60s-streams',
      },
    },
  ],
}

/** The same window before it opens: gamma sends no metadata at all. */
const PM_RAW_UNOPENED = { ...PM_RAW, info: { eventMetadata: null } }

const PM_CLOSE = Date.parse('2026-12-23T13:00:00Z')

const PM_SUMMARY: PredictionEventSummary = {
  id: 'btc-updown-1h-1798027200',
  market: 'polymarket',
  title: 'Bitcoin Up or Down - December 23, 7:00AM-8:00AM ET',
  endMs: PM_CLOSE,
  markets: [
    {
      id: '0x45034bdd',
      title: 'Bitcoin Up or Down - December 23, 7:00AM-8:00AM ET',
      outcomes: [
        { pairKey: 'BITCOIN_UP_DOWN:UP', label: 'Up', price: 0.785 },
        { pairKey: 'BITCOIN_UP_DOWN:DOWN', label: 'Down', price: 0.215 },
      ],
    },
  ],
}

describe('sideOf', () => {
  it('reads both venues own vocabulary for the two sides', () => {
    expect(sideOf('Up')).toBe('up')
    expect(sideOf('YES')).toBe('up')
    expect(sideOf('Down')).toBe('down')
    expect(sideOf('no')).toBe('down')
    // A venue nobody has met yet gets no positional guess dressed as a read.
    expect(sideOf('Gavin Newsom')).toBe('unknown')
  })
})

describe('classifyUpDown — Kalshi', () => {
  const meta = classifyUpDown(KALSHI_RAW, KALSHI_SUMMARY, KALSHI_SPEC)!

  it('takes the published target as an exact reference', () => {
    expect(meta.referencePrice).toBe(69506.94)
    expect(meta.referenceBasis).toBe('venue')
    expect(meta.referenceExact).toBe(true)
    // Nothing for a terminal to go and read, so no candle is named.
    expect(meta.referenceTimeframe).toBeUndefined()
  })

  it('reads the window off the venue payload rather than the spec', () => {
    expect(meta.opensMs).toBe(Date.parse('2026-08-20T00:15:00Z'))
    expect(meta.closesMs).toBe(Date.parse('2026-08-20T00:30:00Z'))
  })

  it('prices both legs from info, which ccxt leaves off the outcome', () => {
    // The YES quotes, straight through.
    expect(meta.up.bid).toBeCloseTo(0.72, 6)
    expect(meta.up.ask).toBeCloseTo(0.73, 6)
    expect(meta.up.price).toBeCloseTo(0.72, 6)
    // The NO side reads its OWN quotes — 1 - yes_ask would be 0.27 and
    // 1 - yes_bid 0.28, so a subtraction would silently invert the spread.
    expect(meta.down.bid).toBeCloseTo(0.27, 6)
    expect(meta.down.ask).toBeCloseTo(0.28, 6)
    // The last print is YES-denominated and the other side did trade at its
    // complement.
    expect(meta.down.price).toBeCloseTo(0.28, 6)
  })

  it('keeps the pair keys an order addresses', () => {
    expect(meta.up.pairKey).toBe('KXBTC15M-26AUG192030-30')
    expect(meta.down.pairKey).toBe('KXBTC15M-26AUG192030-30-NO')
  })
})

describe('classifyUpDown — Polymarket', () => {
  /** The market's stated source, swapped for another address. */
  const sourced = (resolutionSource: unknown) => ({
    ...PM_RAW,
    markets: [
      {
        ...PM_RAW.markets[0],
        info: { ...PM_RAW.markets[0].info, resolutionSource },
      },
    ],
  })

  it('takes the published opening price as an exact reference', () => {
    const meta = classifyUpDown(PM_RAW, PM_SUMMARY, PM_HOURLY_SPEC)!
    expect(meta.referencePrice).toBe(47183.542628017014)
    expect(meta.referenceBasis).toBe('venue')
    expect(meta.referenceExact).toBe(true)
    expect(meta.referenceTimeframe).toBeUndefined()
  })

  it('names a candle, never exact, until that price is published', () => {
    const meta = classifyUpDown(PM_RAW_UNOPENED, PM_SUMMARY, PM_HOURLY_SPEC)!
    expect(meta.referencePrice).toBeUndefined()
    expect(meta.referenceBasis).toBe('candle-open')
    expect(meta.referenceTimeframe).toBe('1h')
    expect(meta.referenceExact).toBe(false)
  })

  it('names the source the market states, not the one the series assumes', () => {
    // The bug this exists for: the series said "Binance BTC/USDT" for months
    // after the venue had moved these contracts to Chainlink.
    const source = (stated: unknown) =>
      classifyUpDown(sourced(stated), PM_SUMMARY, PM_HOURLY_SPEC)!
        .settlementSource
    expect(source(PM_RAW.markets[0].info.resolutionSource)).toBe(
      'Chainlink BTC/USD 60s TWAP',
    )
    expect(source('https://data.chain.link/streams/eth-usd')).toBe(
      'Chainlink ETH/USD',
    )
    // The next move, to somewhere nobody here has heard of.
    expect(source('https://www.binance.com/en/trade/BTC_USDT')).toBe(
      'binance.com',
    )
    expect(source('')).toBe('series fallback')
    expect(source(undefined)).toBe('series fallback')
  })

  it('reads the window open off the market, and backs off the close without', () => {
    const daily = classifyUpDown(PM_RAW, PM_SUMMARY, PM_DAILY_SPEC)!
    expect(daily.closesMs).toBe(PM_CLOSE)
    expect(daily.opensMs).toBe(Date.parse('2026-12-23T12:00:00Z'))

    const bare = { ...PM_RAW, markets: [{ id: '0x45034bdd', info: {} }] }
    const derived = classifyUpDown(bare, PM_SUMMARY, PM_DAILY_SPEC)!
    expect(derived.opensMs).toBe(PM_CLOSE - 24 * 60 * 60_000)
  })

  it('uses the unified outcome price the venue does fill', () => {
    const meta = classifyUpDown(PM_RAW, PM_SUMMARY, PM_HOURLY_SPEC)!
    expect(meta.up.price).toBe(0.785)
    expect(meta.down.price).toBe(0.215)
  })
})

describe('classifyUpDown — refusals', () => {
  it('refuses a strike ladder wearing a directional name', () => {
    // Kalshi's hourly KXBTCD is 188 markets on one question. The nearest-the-
    // money row of a ladder is not an up/down contract.
    const ladder: PredictionEventSummary = {
      ...KALSHI_SUMMARY,
      markets: [
        KALSHI_SUMMARY.markets[0],
        { ...KALSHI_SUMMARY.markets[0], id: 'second-strike' },
      ],
    }
    expect(classifyUpDown(KALSHI_RAW, ladder, KALSHI_SPEC)).toBeNull()
  })

  it('refuses a market that is not two-sided', () => {
    const threeWay: PredictionEventSummary = {
      ...PM_SUMMARY,
      markets: [
        {
          ...PM_SUMMARY.markets[0],
          outcomes: [
            { pairKey: 'a', label: 'Up' },
            { pairKey: 'b', label: 'Down' },
            { pairKey: 'c', label: 'Flat' },
          ],
        },
      ],
    }
    expect(classifyUpDown(PM_RAW, threeWay, PM_HOURLY_SPEC)).toBeNull()
  })

  it('refuses a window whose close cannot be read', () => {
    const undated: PredictionEventSummary = {
      ...PM_SUMMARY,
      endMs: undefined,
      markets: [{ ...PM_SUMMARY.markets[0], endMs: undefined }],
    }
    expect(classifyUpDown(PM_RAW, undated, PM_HOURLY_SPEC)).toBeNull()
  })

  it('refuses a candle-based reference with no candle named', () => {
    const spec = { ...PM_HOURLY_SPEC, referenceTimeframe: undefined }
    expect(classifyUpDown(PM_RAW_UNOPENED, PM_SUMMARY, spec)).toBeNull()
  })

  it('refuses a zero-filled strike rather than targeting $0', () => {
    const zeroed = {
      ...KALSHI_RAW,
      markets: [
        {
          ...KALSHI_RAW.markets[0],
          info: { ...KALSHI_RAW.markets[0].info, floor_strike: 0 },
        },
      ],
    }
    // Falls back to the spec's basis, which for Kalshi names no candle.
    expect(classifyUpDown(zeroed, KALSHI_SUMMARY, KALSHI_SPEC)).toBeNull()
  })
})

describe('openWindows', () => {
  const at = (closesMs: number, id: string): PredictionEventSummary => ({
    ...PM_SUMMARY,
    id,
    upDown: {
      ...classifyUpDown(PM_RAW, PM_SUMMARY, PM_HOURLY_SPEC)!,
      closesMs,
    },
  })

  it('drops a settled window gamma still lists as active', () => {
    const now = 1787187600000
    // A May window, still listed three months on.
    const rows = openWindows(
      [at(now - 86_400_000, 'stale'), at(now + 60_000, 'live')],
      now,
    )
    expect(rows.map((r) => r.id)).toEqual(['live'])
  })

  it('orders by what settles soonest', () => {
    const now = 0
    const rows = openWindows(
      [at(3_000, 'third'), at(1_000, 'first'), at(2_000, 'second')],
      now,
    )
    expect(rows.map((r) => r.id)).toEqual(['first', 'second', 'third'])
  })
})

describe('fetchPolymarketUpDownSeries', () => {
  const asked: Array<Record<string, unknown>> = []
  const exchange = {
    fetchRawEventsList: (params: Record<string, unknown>) => {
      asked.push(params)
      return Promise.resolve([])
    },
    parseEventToMarkets: () => [],
    parseEvent: () => ({}),
  } as unknown as PredictionExchangeLike

  afterEach(() => {
    asked.length = 0
    setSystemTime()
  })

  it('asks for what ends next, not for what has traded most', async () => {
    // Volume left XRP's new hourly window behind tomorrow's placeholders for
    // six minutes after the hour, so the board showed one of those.
    setSystemTime(new Date('2026-12-23T14:00:01.000Z'))
    await fetchPolymarketUpDownSeries(exchange, PM_HOURLY_SPEC, 8)
    expect(asked[0]).toMatchObject({
      series_slug: 'btc-up-or-down-hourly',
      status: 'active',
      limit: 8,
      order: 'endDate',
      ascending: true,
      end_date_min: '2026-12-23T14:00:01.000Z',
    })
  })
})

describe('fetchCryptoUpDownEvents', () => {
  const ask = (
    fetchSeries: (spec: UpDownSeriesSpec) => Promise<Array<typeof KALSHI_RAW>>,
  ) =>
    fetchCryptoUpDownEvents(fakeExchange({}), {
      venue: {
        ...kalshiPredictionVenue,
        cryptoUpDown: {
          ...kalshiPredictionVenue.cryptoUpDown!,
          fetchSeries: (_exchange, spec) => fetchSeries(spec),
        },
      },
      resolver: new OutcomeResolver(
        kalshiPredictionVenue,
        new OutcomeKeyMap('kalshi', memoryStorage()),
      ),
    })

  it('says the venue refused when it refused everything', async () => {
    await expect(
      ask(() => Promise.reject(new Error('429 too many requests'))),
    ).rejects.toThrow('429')
  })

  it('keeps the slate when one asset is down', async () => {
    const page = await ask((spec) =>
      spec.asset === 'BTC'
        ? Promise.reject(new Error('429 too many requests'))
        : Promise.resolve([]),
    )
    expect(page.events).toEqual([])
  })
})

describe('the declared slates', () => {
  it('Kalshi runs the fifteen-minute series and nothing laddered', () => {
    const series = kalshiPredictionVenue.cryptoUpDown!.series
    expect(series.map((s) => s.asset)).toEqual([
      'BTC',
      'ETH',
      'SOL',
      'XRP',
      'DOGE',
    ])
    for (const spec of series) {
      expect(spec.horizon).toBe('15m')
      expect(spec.windowMs).toBe(15 * 60_000)
      // The hourly 'Directional' series are ladders — see the venue file.
      expect(String(spec.scope['series_ticker'])).toMatch(/15M$/)
      // Dollars, like the index it settles on.
      expect(spec.spotPair).toBe(`${spec.asset}-USD`)
    }
  })

  it('Polymarket runs four assets over two horizons', () => {
    const series = polymarketPredictionVenue.cryptoUpDown!.series
    expect(series).toHaveLength(8)
    expect(new Set(series.map((s) => s.asset))).toEqual(
      new Set(['BTC', 'ETH', 'SOL', 'XRP']),
    )
    // gamma abbreviates two of the four and spells out the others; the slugs
    // are not derivable from the asset, which is why they are declared.
    expect(series.map((s) => s.scope['series_slug'])).toContain(
      'solana-up-or-down-daily',
    )
    expect(series.map((s) => s.scope['series_slug'])).toContain(
      'btc-up-or-down-hourly',
    )
    for (const spec of series) {
      expect(spec.referenceBasis).toBe('candle-open')
      expect(spec.referenceTimeframe).toBe('1h')
      // A candle only ever stands in for the venue's own average.
      expect(spec.referenceExact).toBe(false)
      expect(spec.settlementSource).toBe(`Chainlink ${spec.asset}/USD 60s TWAP`)
      // Dollars, like the contract. Tether runs basis points away from them.
      expect(spec.spotPair).toBe(`${spec.asset}-USD`)
    }
  })

  it('asks for few enough windows that the live one leads', () => {
    expect(UPDOWN_SERIES_LIMIT).toBeLessThanOrEqual(10)
  })
})
