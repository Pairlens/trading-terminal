// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The name of a day New York takes off.
 *
 * It names, it never decides: whether the market is closed comes from the
 * broker's calendar, always. This only puts a word on a date the broker has
 * already left out, and a closure it does not recognise (a day of mourning, a
 * storm) gets no name rather than a wrong one.
 */

export type UsHoliday =
  | 'newYear'
  | 'mlk'
  | 'presidents'
  | 'goodFriday'
  | 'memorial'
  | 'juneteenth'
  | 'independence'
  | 'labor'
  | 'thanksgiving'
  | 'christmas'

/** `isoDate` is a weekday; a holiday on a weekend is observed beside it. */
export function usHolidayOn(isoDate: string): UsHoliday | null {
  const date = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return null
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth() + 1
  const day = date.getUTCDate()
  const weekday = date.getUTCDay()
  const nth = Math.ceil(day / 7)

  const on = (m: number, d: number) => {
    if (month === m && day === d) return true
    const observed = new Date(Date.UTC(year, m - 1, d))
    const falls = observed.getUTCDay()
    // Saturday moves back to Friday, Sunday forward to Monday.
    observed.setUTCDate(d + (falls === 6 ? -1 : falls === 0 ? 1 : 0))
    return observed.toISOString().slice(0, 10) === isoDate
  }

  if (on(1, 1)) return 'newYear'
  if (on(6, 19)) return 'juneteenth'
  if (on(7, 4)) return 'independence'
  if (on(12, 25)) return 'christmas'
  if (weekday === 1) {
    if (month === 1 && nth === 3) return 'mlk'
    if (month === 2 && nth === 3) return 'presidents'
    if (month === 5 && day > 24) return 'memorial'
    if (month === 9 && nth === 1) return 'labor'
  }
  if (weekday === 4 && month === 11 && nth === 4) return 'thanksgiving'
  if (weekday === 5 && isoDate === goodFriday(year)) return 'goodFriday'
  return null
}

/** Two days before Easter Sunday (the anonymous Gregorian algorithm). */
function goodFriday(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(year, month - 1, day - 2)).toISOString().slice(0, 10)
}
