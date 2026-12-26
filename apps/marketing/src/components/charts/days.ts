// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Four average days on the stock market, to give the speed of the library a size.
// All four are the average trading day from January to November 2026, so they can
// stand next to each other.
//
// London: "Average Daily Volumes, Year to Date, Total" in the exchange's own
// factsheet, the trades on its order books.
//
// The US: the daily files that Cboe makes from the consolidated feeds, one line per
// exchange and day. NYSE is "NYSE (N)" and Nasdaq is "NASDAQ (Q)", so only what was
// traded on those two exchanges. The last one is the total of every line, trades
// off the exchanges included. Cboe asks to be named as "Cboe Exchange, Inc.".
//
// For newer numbers, take the same months from both and change MONTHS too.

export interface Day {
  id: 'london' | 'nyse' | 'nasdaq' | 'us'
  name: string
  /** "A whole day …" */
  on: string
  /** "All 796,002 trades of an average day …" */
  long: string
  trades: number
  /** Minutes from midnight, on the exchange's own clock. */
  opens: number
  closes: number
  city: string
  /** Milliseconds this very section needed on a cloud server: four cores of a
   * 2.8 GHz Xeon, no graphics card, the median of several runs. It is what a page
   * that runs nothing shows. */
  ours: number
}

export const DAYS: ReadonlyArray<Day> = [
  {
    id: 'london',
    name: 'London',
    on: 'on the LSE',
    long: 'on the London Stock Exchange',
    trades: 796_002,
    opens: 8 * 60,
    closes: 16 * 60 + 30,
    city: 'London',
    ours: 190,
  },
  {
    id: 'nyse',
    name: 'NYSE',
    on: 'on the NYSE',
    long: 'on the New York Stock Exchange',
    trades: 8_287_337,
    opens: 9 * 60 + 30,
    closes: 16 * 60,
    city: 'New York',
    ours: 1980,
  },
  {
    id: 'nasdaq',
    name: 'Nasdaq',
    on: 'on Nasdaq',
    long: 'on the Nasdaq exchange',
    trades: 23_982_638,
    opens: 9 * 60 + 30,
    closes: 16 * 60,
    city: 'New York',
    ours: 4360,
  },
  {
    id: 'us',
    name: 'All US stocks',
    on: 'on Wall Street',
    long: 'in US stocks',
    trades: 136_381_392,
    opens: 9 * 60 + 30,
    closes: 16 * 60,
    city: 'New York',
    ours: 23_300,
  },
]

export const MONTHS = 'January to November 2026'
export const SOURCES = {
  london:
    'https://docs.londonstockexchange.com/reports/secondary-markets/market-summary/Secondary%20Markets%20factsheet%20November%202026.pdf',
  us: 'https://www.cboe.com/us/equities/market_statistics/historical_market_volume/',
}

/** "0.35", "12.4", "127". It never gets wider than four figures. */
export function inSeconds(ms: number): string {
  const seconds = ms / 1000
  // 9.996 would become "10.00".
  if (seconds < 9.995) return seconds.toFixed(2)
  return seconds.toFixed(seconds < 99.95 ? 1 : 0)
}

/** "796,000 trades", "8.3 million trades". */
export function roughly(trades: number): string {
  if (trades < 1e6)
    return `${(Math.round(trades / 1000) * 1000).toLocaleString('en-US')} trades`
  const millions = trades / 1e6
  return `${millions < 10 ? millions.toFixed(1) : Math.round(millions)} million trades`
}

/** Minutes from midnight as "09:30". */
export function clock(minutes: number): string {
  const whole = Math.floor(minutes + 1e-6)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${two(Math.floor(whole / 60))}:${two(whole % 60)}`
}
