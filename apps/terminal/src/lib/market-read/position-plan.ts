// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How much to buy, from how much being wrong may cost.
 *
 * The amount is whatever loses exactly that when the price goes from the entry
 * to the stop. Nothing here places an order: the panel hands the amount to the
 * ticket, and the ticket's own checks still apply to it.
 */
import { lowerToLimit } from '@/lib/risk/position-size'

export type PositionPlanInput = {
  /** What there is to lose from, in the quote currency. */
  capital: number
  /** How much of it one mistake may cost, in percent. */
  riskPct: number
  entry: number
  stop: number
  target: number
  /** The user's own cap on one position, in percent of the capital. 0 is off. */
  limitPct: number
}

export type PositionPlan = {
  side: 'buy' | 'sell'
  /** In the quote currency. */
  amount: number
  /** The same amount in the coin. */
  units: number
  lose: number
  win: number
  /** What the target pays for each 1 the stop costs. */
  ratio: number
  /** The amount as a percent of the capital. */
  share: number
  /** Over the user's own cap, and the most it allows. */
  most: number | null
}

export function planPosition(input: PositionPlanInput): PositionPlan | null {
  const { capital, riskPct, entry, stop, target, limitPct } = input
  if (![capital, riskPct, entry, stop, target].every((value) => value > 0)) {
    return null
  }
  const risked = Math.abs(entry - stop)
  // Both exits on one side of the entry is not a plan.
  if (risked === 0 || stop < entry !== target > entry) return null
  const lose = (capital * riskPct) / 100
  const units = lose / risked
  const amount = units * entry
  const share = (amount / capital) * 100
  return {
    side: stop < entry ? 'buy' : 'sell',
    amount,
    units,
    lose,
    win: units * Math.abs(target - entry),
    ratio: Math.abs(target - entry) / risked,
    share,
    most:
      limitPct > 0 && share > limitPct
        ? lowerToLimit({
            amount,
            ratioPct: share,
            limitPct,
            decimals: amount >= 1000 ? 0 : amount >= 1 ? 2 : 6,
          })
        : null,
  }
}

/** The same plan with another amount: smaller, so it loses and wins less. */
export function withAmount(plan: PositionPlan, amount: number): PositionPlan {
  const scale = amount / plan.amount
  return {
    ...plan,
    amount,
    units: plan.units * scale,
    lose: plan.lose * scale,
    win: plan.win * scale,
    share: plan.share * scale,
    most: null,
  }
}

/**
 * Where the lines start: the stop under the lowest price of the last days, the
 * target twice as far. A starting point to drag, not a suggestion to follow.
 */
export function startingLevels(
  price: number,
  recent: ReadonlyArray<{ low: number }>,
): { entry: number; stop: number; target: number } {
  const low = recent.reduce(
    (lowest, candle) => Math.min(lowest, candle.low),
    Infinity,
  )
  const under = (price - low * 0.998) / price
  // Between 2% and 8% away: closer is noise, further is not a stop.
  const away = Math.min(
    0.08,
    Math.max(0.02, Number.isFinite(under) ? under : 0),
  )
  const stop = price * (1 - away)
  return { entry: price, stop, target: price + (price - stop) * 2 }
}

/** To the digits a person would write at this price: 48,580, 0.4317. */
export function tidyPrice(price: number): number {
  return price > 0 ? Number(price.toPrecision(4)) : price
}
