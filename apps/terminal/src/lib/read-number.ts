// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A number somebody typed, in the way they write numbers.
 *
 * The fields show amounts the way the system does, so in Spanish a field that
 * holds forty-six thousand reads "46.000", and typing starts from there. Read
 * as code reads numbers that is 46.
 */

/** What stands between the thousands here: "," or "." or something else. */
function thousands(locale?: string): string {
  const parts = new Intl.NumberFormat(locale).formatToParts(1_234_567.8)
  return parts.find((part) => part.type === 'group')?.value ?? ','
}

export function readNumber(typed: string, locale?: string): number | null {
  const found = /[+-]?[\d.,]*\d[\d.,]*/.exec(typed.replace(/[\s'’_%±]/g, ''))
  if (!found) return null
  const [text] = found
  const marks = text.match(/[.,]/g) ?? []
  const last = marks.at(-1)
  let decimal: string | undefined
  if (last && marks.some((mark) => mark !== last)) {
    // Both signs: the last one is the decimal one.
    decimal = last
  } else if (last && marks.length === 1) {
    // One sign, once: it groups when that is what it does here, and when it
    // stands where a group would end. "0,125" is no thousand anywhere.
    const groups =
      last === thousands(locale) && /^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(text)
    if (!groups) decimal = last
  }
  const plain = [...text]
    .map((sign) =>
      sign === decimal ? '.' : sign === '.' || sign === ',' ? '' : sign,
    )
    .join('')
  const value = Number(plain)
  return Number.isFinite(value) ? value : null
}

/** An amount above zero, "46.5k" included. */
export function readAmount(typed: string, locale?: string): number | null {
  const value = readNumber(typed, locale)
  if (value === null) return null
  const times = /k\s*$/i.test(typed) ? 1e3 : /m\s*$/i.test(typed) ? 1e6 : 1
  return value > 0 ? value * times : null
}
