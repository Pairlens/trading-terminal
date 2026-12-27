// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Three days on which a page moved a price, for the replay at the top of
// /browser. The candles are Binance's own, from its public archive
// (data-api.binance.vision). The words of the pages are quoted from the sources
// named in each day. `__tests__/clock.test.ts` holds what the captions say
// against the candles.
import candles from '@/data/browser-days.json'

export type DayId = 'x' | 'reddit' | 'youtube'

export interface Moment {
  /** UTC. The caption is there from this minute on. */
  at: string
  says: string
  /** On the chart and over the slider, for the ones worth jumping to. */
  mark?: { name: string; side: 'over' | 'under' }
}

export interface Day {
  id: DayId
  site: string
  coin: string
  pair: string
  every: string
  /** What the address bar of the panel types. */
  address: string
  /** Where the replay starts and ends, UTC. */
  from: string
  to: string
  /** How the start is called next to the percentage. */
  since: string
  /** Candles on the chart at once, and how many go by in a second. */
  slots: number
  speed: number
  /** The first one is there from the start. */
  moments: ReadonlyArray<Moment>
  source: { name: string; href: string }
}

export const DAYS: ReadonlyArray<Day> = [
  {
    id: 'x',
    site: 'X',
    coin: 'Bitcoin',
    pair: 'BTC/USDT',
    every: '1 minute',
    address: 'x.com/search?q=bitcoin+etf',
    from: '2024-01-09T21:05Z',
    to: '2024-01-09T21:45Z',
    since: 'since 21:05 UTC',
    slots: 50,
    speed: 3.2,
    moments: [
      {
        at: '2024-01-09T21:05Z',
        says: 'The decision on Bitcoin ETFs is due the next day.',
      },
      {
        at: '2024-01-09T21:11Z',
        says: 'The SEC’s account says the ETFs are approved.',
        mark: { name: 'The post', side: 'under' },
      },
      {
        at: '2024-01-09T21:26Z',
        says: 'The SEC’s chair says the post is false.',
        mark: { name: 'The correction', side: 'under' },
      },
    ],
    source: { name: 'SEC', href: 'https://www.sec.gov/secgov-x-account' },
  },
  {
    id: 'reddit',
    site: 'Reddit',
    coin: 'Dogecoin',
    pair: 'DOGE/USDT',
    every: '15 minutes',
    address: 'reddit.com/r/SatoshiStreetBets',
    from: '2021-01-28T00:00Z',
    to: '2021-01-29T17:45Z',
    since: 'since 28 January, 00:00 UTC',
    slots: 88,
    speed: 12,
    moments: [
      {
        at: '2021-01-28T00:00Z',
        says: 'A crypto group on Reddit picks Dogecoin.',
      },
      {
        at: '2021-01-28T15:00Z',
        says: 'By the afternoon it trades at more than twice the price.',
      },
      {
        at: '2021-01-29T04:00Z',
        says: 'At 04:00 it trades more than ten times higher.',
        mark: { name: 'The top', side: 'over' },
      },
      {
        at: '2021-01-29T10:00Z',
        says: 'By 10:00 more than half of that is gone.',
        mark: { name: 'The fall', side: 'under' },
      },
    ],
    source: {
      name: 'CNBC',
      href: 'https://www.cnbc.com/2021/01/29/dogecoin-cryptocurrency-rises-over-400percent-after-reddit-group-talks-it-up.html',
    },
  },
  {
    id: 'youtube',
    site: 'YouTube',
    coin: 'Ether',
    pair: 'ETH/USDT',
    every: '1 minute',
    address: 'youtube.com/kansascityfed',
    from: '2025-08-22T13:55Z',
    to: '2025-08-22T14:40Z',
    since: 'since 13:55 UTC',
    slots: 50,
    speed: 3.5,
    moments: [
      {
        at: '2025-08-22T13:55Z',
        says: 'The chair of the Fed is about to speak at Jackson Hole.',
      },
      {
        at: '2025-08-22T14:00Z',
        says: 'The speech starts, live on YouTube.',
        mark: { name: 'The speech', side: 'under' },
      },
      {
        at: '2025-08-22T14:17Z',
        says: 'At 14:17 Ether trades 8% higher.',
        mark: { name: 'The top', side: 'over' },
      },
    ],
    source: {
      name: 'Federal Reserve',
      href: 'https://www.federalreserve.gov/newsevents/speech/powell20250822a.htm',
    },
  },
]

/** Open, high, low, close, and the volume in thousands of dollars, one candle
 * after the other in a flat list. */
export const CANDLES: Record<
  DayId,
  { start: string; minutes: number; candles: ReadonlyArray<number> }
> = candles
