// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same level said another way.
 *
 * A step can hold "5% from the entry" or "49,778". Changing which one it is
 * should not change where it stands, so the number is worked out again for the
 * price the plan is drawn at. Without a price there is nothing to work it out
 * from, and the number stays as it was.
 */
import type { PlanSide } from './plan'

/** A price a person would type: five figures that count. */
export function tidyPrice(price: number): number {
  return Number(price.toPrecision(5))
}

/** Half a percent is close enough, and what dragging gives. */
const tidyPercent = (percent: number) => Math.round(percent * 10) / 10

/** How much one step of a drag changes a price of this size. */
export function priceStep(price: number): number {
  if (!(price > 0)) return 0.01
  return Number((10 ** (Math.floor(Math.log10(price)) - 2)).toPrecision(1))
}

/** An exit: which way it lies from the fill depends on the order's side. */
export function exitIn(
  mode: 'percent' | 'absolute',
  value: number,
  { entry, side, wins }: { entry: number; side: PlanSide; wins: boolean },
): number {
  if (!(entry > 0)) return value
  const sign = (side === 'buy') === wins ? 1 : -1
  if (mode === 'absolute') return tidyPrice(entry * (1 + (sign * value) / 100))
  return Math.max(0.1, tidyPercent(sign * (value / entry - 1) * 100))
}

export type LimitMode = 'offset-percent' | 'offset-absolute' | 'absolute'

export function limitIn(
  to: LimitMode,
  from: LimitMode,
  value: number,
  entry: number,
): number {
  if (to === from || !(entry > 0)) return value
  const price =
    from === 'absolute'
      ? value
      : from === 'offset-percent'
        ? entry * (1 + value / 100)
        : entry + value
  if (to === 'absolute') return tidyPrice(price)
  if (to === 'offset-percent') return tidyPercent((price / entry - 1) * 100)
  return Number((price - entry).toPrecision(4))
}

export type CheckType = 'price-above' | 'price-below' | 'percent-change'

export function checkIn(
  to: CheckType,
  from: CheckType,
  value: number,
  entry: number,
): number {
  const wasPercent = from === 'percent-change'
  const isPercent = to === 'percent-change'
  if (wasPercent === isPercent || !(entry > 0)) return value
  if (!isPercent) return tidyPrice(entry * (1 + value / 100))
  // Zero is not a move, and the engine refuses it.
  return tidyPercent((value / entry - 1) * 100) || 0.5
}
