// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Numbers as people write them. An order's price and size stay text from the
 * person to the exchange, and whatever has to be worked out on the way is
 * worked out here, exactly: 0.1 + 0.2 is 0.3.
 */

import type { PriceRule } from '../types'

/** `digits` divided by ten to the power of `places`. */
export type Decimal = { digits: bigint; places: number }

const WRITTEN = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d{1,3}))?$/

const power = (exponent: number): bigint => 10n ** BigInt(exponent)

/** Null for what is not a number. */
export function readDecimal(text: string): Decimal | null {
  const found = WRITTEN.exec(text.trim())
  if (!found) return null
  const [, sign, whole, part = '', exponent = '0'] = found
  const places = part.length - Number(exponent)
  const digits = BigInt(sign + whole + part)
  return places >= 0
    ? { digits, places }
    : { digits: digits * power(-places), places: 0 }
}

/** For numbers the library knows itself, such as the step of a market. */
export function decimal(value: string | number): Decimal {
  const read = readDecimal(String(value))
  if (!read) throw new Error(`Not a number: ${value}`)
  return read
}

/** As an exchange wants it: no zeros at the end, no exponent. */
export function writeDecimal({ digits, places }: Decimal): string {
  const sign = digits < 0n ? '-' : ''
  const all = String(digits < 0n ? -digits : digits).padStart(places + 1, '0')
  const at = all.length - places
  const part = all.slice(at).replace(/0+$/, '')
  const text = part ? `${all.slice(0, at)}.${part}` : all.slice(0, at)
  return text === '0' ? '0' : sign + text
}

const at = ({ digits, places }: Decimal, wanted: number): bigint =>
  digits * power(wanted - places)

export function compare(a: Decimal, b: Decimal): number {
  const places = Math.max(a.places, b.places)
  const difference = at(a, places) - at(b, places)
  return difference === 0n ? 0 : difference > 0n ? 1 : -1
}

export function plus(a: Decimal, b: Decimal): Decimal {
  const places = Math.max(a.places, b.places)
  return { digits: at(a, places) + at(b, places), places }
}

export const minus = (a: Decimal, b: Decimal): Decimal =>
  plus(a, { ...b, digits: -b.digits })

export const multiply = (a: Decimal, b: Decimal): Decimal => ({
  digits: a.digits * b.digits,
  places: a.places + b.places,
})

/** To so many places. What is left over is cut off. */
export function divide(a: Decimal, b: Decimal, places = 18): Decimal {
  const wide = Math.max(a.places, b.places)
  return { digits: (at(a, wide) * power(places)) / at(b, wide), places }
}

export type Rounding = 'near' | 'down' | 'up'

/** The multiple of `step` next to it. Only for numbers above zero. */
export function toStep(value: Decimal, step: Decimal, how: Rounding): Decimal {
  const places = Math.max(value.places, step.places)
  const wide = at(value, places)
  const size = at(step, places)
  const rest = wide % size
  const down = wide - rest
  const up =
    rest > 0n && (how === 'up' || (how === 'near' && rest * 2n >= size))
  return { digits: up ? down + size : down, places }
}

export const isMultiple = (value: Decimal, step: Decimal): boolean =>
  compare(toStep(value, step, 'down'), value) === 0

/**
 * How many digits after the point a price of this height may have. Below zero
 * it is so many zeros before the point.
 */
function placesOf(price: Decimal, rule: PriceRule): number {
  const places = rule.decimals ?? Infinity
  if (rule.figures === undefined) return places
  // Digits before the point, or minus the zeros right after it.
  const height = String(price.digits).length - price.places
  const left = rule.figures - height
  return Math.min(places, rule.wholeToo ? left : Math.max(0, left))
}

const stepOf = (places: number): Decimal =>
  places < 0 ? { digits: power(-places), places: 0 } : { digits: 1n, places }

const isAtTheEnd = (price: Decimal, { below }: PriceRule): boolean =>
  below !== undefined && compare(price, decimal(below)) >= 0

/**
 * The price nearest to this one that an exchange takes. One that is too high
 * for its market stays as it is, for the order to be refused with.
 */
export function fitPrice(
  price: Decimal,
  rule: PriceRule,
  how: Rounding,
): Decimal {
  const { below, ladder } = rule
  const fit = fitStep(price, rule, how)
  if (below === undefined || !isAtTheEnd(fit, rule)) return fit
  // What is left under it would be another price, or a worse one.
  if (how === 'up' || isAtTheEnd(price, rule)) return price
  const end = decimal(below)
  const top = ladder?.find(({ from }) => compare(end, decimal(from)) > 0)
  const { step } = top ?? rule
  return step === undefined ? fit : minus(end, decimal(step))
}

function fitStep(price: Decimal, rule: PriceRule, how: Rounding): Decimal {
  const places = placesOf(price, rule)
  const short = Number.isFinite(places)
    ? toStep(price, stepOf(places), how)
    : price
  const rung = rule.ladder?.find(
    ({ from }) => compare(short, decimal(from)) >= 0,
  )
  const { step } = rung ?? rule
  return step === undefined ? short : toStep(short, decimal(step), how)
}

export const isPrice = (price: Decimal, rule: PriceRule): boolean =>
  !isAtTheEnd(price, rule) &&
  compare(fitPrice(price, rule, 'down'), price) === 0
