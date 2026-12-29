// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chart in market cap instead of price.
 *
 * The chart itself stays in price: candles, drawings, indicators, alerts and
 * orders. Market cap is price times one number, so the picture is the same and
 * only the text changes. That one number is what this file works out, from what
 * a source says about size and price at the same moment, and it refuses where
 * the source seems to talk about something else than what is on the chart.
 *
 * It is today's supply over the whole chart. What it says about last year is an
 * estimate wherever coins were made or burned since, and the switch says so.
 */

/** What the numbers of a chart mean. */
export type ChartValue = 'price' | 'marketCap'

export type CapScale = {
  /** Market cap per 1 on the chart. */
  supply: number
  /** The sign its money is written with. */
  sign: string
}

/** What a source says about one coin or company, at one moment. */
export type SizeReading = {
  price: number | null | undefined
  marketCap: number | null | undefined
}

/**
 * How many coins one on the chart stands for. Cheap ones trade by the thousand
 * on futures: 1000PEPE, 1MBABYDOGE, kBONK.
 */
export function coinOf(base: string): { coin: string; units: number } {
  const counted = /^(10{3,}|1M|k)(?=[A-Z])/.exec(base)?.[1]
  if (!counted) return { coin: base, units: 1 }
  return {
    coin: base.slice(counted.length),
    units: counted === 'k' ? 1_000 : counted === '1M' ? 1e6 : Number(counted),
  }
}

/** What a list of coins by ticker says about the coin a pair is of. */
export function sizeOfCoin(
  base: string,
  coins: ReadonlyMap<string, SizeReading>,
): { reading: SizeReading | null; units: number } {
  // As it is written first: there are coins whose name begins with a number.
  const listed = coins.get(base.toUpperCase())
  if (listed) return { reading: listed, units: 1 }
  const { coin, units } = coinOf(base)
  return { reading: coins.get(coin.toUpperCase()) ?? null, units }
}

const positive = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

/**
 * The scale, or null where the source and the chart do not agree on the price.
 *
 * Two coins share a ticker, a company with two kinds of shares counts one of
 * them and a chart can be in other money than the source: each of those shows
 * up as a price that does not fit, and a wrong size is worse than none.
 */
export function capScale({
  reading,
  chartPrice,
  sign,
  units = 1,
  within,
}: {
  reading: SizeReading | null | undefined
  /** A recent price from the chart. */
  chartPrice: number | null | undefined
  sign: string | null
  /** Coins in one of what is on the chart, see `coinOf`. */
  units?: number
  /** How many times higher or lower the two prices may be. */
  within: number
}): CapScale | null {
  if (!sign || !reading) return null
  const { price, marketCap } = reading
  if (!positive(price) || !positive(marketCap) || !positive(chartPrice)) {
    return null
  }
  const apart = chartPrice / units / price
  if (apart > within || apart < 1 / within) return null
  return { supply: Number((marketCap / price / units).toPrecision(6)), sign }
}

/**
 * The one in use goes on until another says something else.
 *
 * Sources round their price, so the same supply comes out a little different
 * after every read, and the whole axis would tremble with it.
 */
export function steadyScale(
  inUse: CapScale | null,
  found: CapScale | null,
): CapScale | null {
  if (!inUse || !found || inUse.sign !== found.sign) return found ?? inUse
  const moved = Math.abs(found.supply / inUse.supply - 1)
  return moved < 0.01 ? inUse : found
}
