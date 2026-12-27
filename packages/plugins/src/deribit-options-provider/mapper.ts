// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * From two thousand option contracts to what they say together.
 *
 * Pure: the numbers a panel shows are all made here, and tested here.
 */
import type {
  OptionsExpiry,
  OptionsVolatility,
} from '@pairlens/shared/instrument-types'
import type { RawOption, RawVolatility } from './client'

const YEAR_MS = 365 * 86_400_000
/** Contracts settle at 08:00 UTC on their day. */
const SETTLES_AT_HOUR = 8

const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
]

export type OptionContract = {
  coin: string
  expiry: number
  strike: number
  kind: 'call' | 'put'
  impliedVol: number
  openInterest: number
  underlying: number
}

/** Null for a name or a row this cannot stand behind. */
export function readContract(raw: RawOption): OptionContract | null {
  const named =
    /^([A-Z0-9]+)(?:_USDC)?-(\d{1,2})([A-Z]{3})(\d{2})-(\d+(?:d\d+)?)-([CP])$/.exec(
      raw.instrument_name,
    )
  if (!named) return null
  const [, coin, day, monthName, year, strike, kind] = named
  const month = MONTHS.indexOf(monthName)
  const underlying = Number(raw.underlying_price)
  if (month < 0 || !(underlying > 0)) return null
  return {
    coin,
    expiry: Date.UTC(2000 + Number(year), month, Number(day), SETTLES_AT_HOUR),
    // A cheap coin's strikes carry decimals, written 2d15 for 2.15.
    strike: Number(strike.replace('d', '.')),
    kind: kind === 'C' ? 'call' : 'put',
    impliedVol: Number(raw.mark_iv) || 0,
    openInterest: Number(raw.open_interest) || 0,
    underlying,
  }
}

/** One line per day the options of a coin settle on, soonest first. */
export function readExpiries(
  contracts: ReadonlyArray<OptionContract>,
  now: number,
): Array<OptionsExpiry> {
  const byDay = new Map<number, Array<OptionContract>>()
  for (const contract of contracts) {
    if (contract.expiry <= now) continue
    const day = byDay.get(contract.expiry)
    if (day) day.push(contract)
    else byDay.set(contract.expiry, [contract])
  }
  const expiries: Array<OptionsExpiry> = []
  for (const [expiry, day] of byDay) {
    const impliedVol = atTheMoney(day)
    if (impliedVol === null) continue
    const calls = openInterest(day, 'call')
    const puts = openInterest(day, 'put')
    expiries.push({
      expiry,
      underlying: day[0].underlying,
      impliedVol,
      expectedMovePct: impliedVol * Math.sqrt((expiry - now) / YEAR_MS),
      putCallRatio: calls > 0 ? puts / calls : null,
      maxPain: calls + puts > 0 ? maxPain(day) : null,
      openInterest: calls + puts,
    })
  }
  return expiries.sort((a, b) => a.expiry - b.expiry)
}

/**
 * The volatility at the price itself, read between the two strikes around it.
 * Far strikes cost more for reasons that have nothing to do with how far the
 * price is expected to go.
 */
function atTheMoney(day: ReadonlyArray<OptionContract>): number | null {
  const price = day[0].underlying
  const vols = new Map<number, Array<number>>()
  for (const { strike, impliedVol } of day) {
    if (!(impliedVol > 0)) continue
    vols.set(strike, [...(vols.get(strike) ?? []), impliedVol])
  }
  const at = [...vols]
    .map(([strike, both]) => ({
      strike,
      vol: both.reduce((sum, vol) => sum + vol, 0) / both.length,
    }))
    .sort((a, b) => a.strike - b.strike)
  const above = at.findIndex(({ strike }) => strike >= price)
  // The price outside every strike is a day nobody trades yet.
  if (above < 0 || (above === 0 && at[0].strike !== price)) return null
  if (above === 0) return at[0].vol
  const low = at[above - 1]
  const high = at[above]
  const along = (price - low.strike) / (high.strike - low.strike)
  return low.vol + (high.vol - low.vol) * along
}

function openInterest(
  day: ReadonlyArray<OptionContract>,
  kind: OptionContract['kind'],
): number {
  return day.reduce(
    (sum, one) => (one.kind === kind ? sum + one.openInterest : sum),
    0,
  )
}

/** The settlement price at which everybody who bought is paid the least. */
export function maxPain(day: ReadonlyArray<OptionContract>): number {
  const strikes = [...new Set(day.map(({ strike }) => strike))].sort(
    (a, b) => a - b,
  )
  let best = strikes[0]
  let least = Infinity
  for (const settles of strikes) {
    let paid = 0
    for (const { strike, kind, openInterest: held } of day) {
      const worth = kind === 'call' ? settles - strike : strike - settles
      if (worth > 0) paid += worth * held
    }
    if (paid < least) {
      least = paid
      best = settles
    }
  }
  return best
}

/** Where the volatility index is, within the lowest and highest it has been. */
export function readVolatility(
  rows: ReadonlyArray<RawVolatility>,
): OptionsVolatility | null {
  if (rows.length === 0) return null
  return {
    now: rows[rows.length - 1][4],
    low: Math.min(...rows.map((row) => row[3])),
    high: Math.max(...rows.map((row) => row[2])),
    since: rows[0][0],
  }
}
