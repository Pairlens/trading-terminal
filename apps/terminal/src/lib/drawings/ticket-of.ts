// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a long or a short on the chart puts in the order ticket. */
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'
import type { TicketExits } from '@/lib/orders/ticket-exits'

export type DrawnOrder = {
  side: 'buy' | 'sell'
  /** Null for "at the market price". */
  price: number | null
  exits: TicketExits
}

/**
 * An entry this close to the price is meant to be the price: a thousandth of
 * it, and a fifth of the way to the nearest exit. A trade that is over within
 * a few dollars has an entry that means every one of them.
 */
const AT_THE_PRICE = 0.001
const OF_THE_WAY = 0.2
/** Enough candles to see every digit the exchange writes. */
const BARS = 120
const MOST_DIGITS = 12

/**
 * How many decimals the exchange gives a price here. A drawing knows none: its
 * lines are wherever the pointer was, down to a fraction of a pixel.
 */
export function decimalsOf(bars: ReadonlyArray<{ close: number }>): number {
  let most = 0
  for (const { close } of bars.slice(-BARS)) {
    const [digits, power = '0'] = String(close).split('e')
    const written = (digits.split('.')[1] ?? '').length - Number(power)
    most = Math.max(most, written)
  }
  return Math.min(most, MOST_DIGITS)
}

export function orderOfDrawing(
  drawing: DrawingObject,
  bars: ReadonlyArray<{ close: number }>,
): DrawnOrder | null {
  if (drawing.type !== 'long-position' && drawing.type !== 'short-position') {
    return null
  }
  const [entry, target] = drawing.points
  const last = bars.at(-1)?.close ?? null
  const decimals = decimalsOf(bars)
  const written = (price: number) => price.toFixed(decimals)
  const nearest = Math.min(
    ...[target.price, drawing.stop ?? Infinity].map((exit) =>
      Math.abs(exit - entry.price),
    ),
  )
  const isNow =
    last !== null &&
    Math.abs(entry.price - last) <=
      Math.min(last * AT_THE_PRICE, nearest * OF_THE_WAY)
  return {
    side: drawing.type === 'long-position' ? 'buy' : 'sell',
    price: isNow ? null : Number(written(entry.price)),
    exits: {
      target: written(target.price),
      stop: drawing.stop === undefined ? '' : written(drawing.stop),
    },
  }
}
