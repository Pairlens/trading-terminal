// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Two real days on the stock market, to give the speed of the library a size.
// Both numbers are what the markets publish themselves. The US one is the "Peak
// Transactions Per Day" of the trade feed for Tapes A and B, which is every US
// stock that is not listed on Nasdaq, on all the US exchanges together. Nasdaq's
// own feed publishes no number of trades, so this never says "all US stocks".

export interface Day {
  name: string
  trades: number
  what: string
  from: string
  after: string
  source: string
}

const US = 'https://www.nyse.com/publicdocs/ctaplan/CTA_SIP_Metrics_3Q_2026.pdf'

export const DAYS: ReadonlyArray<Day> = [
  {
    name: 'An average day in London',
    trades: 720_504,
    what: 'on the London Stock Exchange, in the',
    from: 'first half of 2025',
    after: '.',
    source:
      'https://docs.londonstockexchange.com/sites/default/files/reports/Secondary%20Markets%20factsheet%20June%202025.pdf',
  },
  {
    name: 'The busiest day in the US',
    trades: 135_700_000,
    what: 'in all US stocks that are not listed on Nasdaq, in',
    from: 'April 2025',
    after: '. No day since 2024 had more.',
    source: US,
  },
]

/** The most messages the US feed above had in one second, in July 2026. */
export const PEAK = 232_600

/** How long the trades of `day` take at `rate` ticks a second. */
export function inWords(rate: number, { trades }: Day): string {
  const seconds = trades / rate
  if (seconds < 9.95) {
    const short = seconds.toFixed(1)
    return short === '1.0' ? '1 second' : `${short} seconds`
  }
  const whole = Math.round(seconds)
  if (whole < 100) return `${whole} seconds`
  const minutes = Math.floor(whole / 60)
  const rest = whole % 60
  return `${minutes} min${rest ? ` ${rest} s` : ''}`
}

/** How many of those busiest seconds fit into one, rounded down. */
export const times = (rate: number) => Math.floor(rate / PEAK)
