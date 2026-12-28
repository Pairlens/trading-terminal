// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which day it is for a US stock: the one New York is in.
 *
 * Reports, listings and government releases are dated by New York, so "Today"
 * beside one of them means New York's today, whatever the reader's clock says.
 * The UTC date is not that: from 19:00 or 20:00 in New York until midnight it is
 * already tomorrow, and for those hours the earnings calendar called a day
 * "Today" that the economic calendar next to it called "Tomorrow". Ask here
 * rather than taking a date from `toISOString()`.
 */

/** The zone US exchanges and federal agencies date everything in. */
export const NEW_YORK = 'America/New_York'

const DAY_MS = 86_400_000

const PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: NEW_YORK,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** The date in New York at an instant, ISO 'YYYY-MM-DD'. */
export function newYorkDay(atMs: number = Date.now()): string {
  const parts = PARTS.formatToParts(atMs)
  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${read('year')}-${read('month')}-${read('day')}`
}

/**
 * Whole days from one ISO date to another, negative when it is behind.
 *
 * Dates carry no clock, so both are read at UTC midnight, where every day has
 * 24 hours. NaN for a date nobody can read.
 */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  )
}

/**
 * Which day of a calendar a date is, so its heading can name it.
 *
 * Returns a kind rather than a string: the label has to be translated, and the
 * boundary between today and tomorrow is the one thing worth testing.
 */
export type CalendarDayKind = 'today' | 'tomorrow' | 'past' | 'later'

export function calendarDayKind(
  isoDate: string,
  today: string,
): CalendarDayKind {
  const days = daysBetween(today, isoDate)
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  return days < 0 ? 'past' : 'later'
}
