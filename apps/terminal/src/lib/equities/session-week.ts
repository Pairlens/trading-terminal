// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The next few trading days as one picture: when each one opens, which one is
 * short and which one does not happen.
 *
 * The broker's calendar lists trading days only, so a holiday is a weekday it
 * leaves out. That absence is the most useful row on the panel, and the only
 * one the calendar never states, which is why this module exists.
 *
 * Bars share one time axis, in the exchange's own hours, so a 13:00 close is
 * visibly short next to a 16:00 one.
 */
import type { MarketSessionDay } from '@pairlens/shared/instrument-types'

import { dayEndMs, dayStartMs } from '@/lib/equities/session'
import { formatExchangeTime } from '@/lib/equities/session-labels'

const DAY_MS = 86_400_000

/** Under six hours of auction is a half day, and worth saying out loud. */
const HALF_DAY_MS = 6 * 3600_000

export function isHalfDay(day: MarketSessionDay): boolean {
  return day.closeMs - day.openMs < HALF_DAY_MS
}

export type SessionWeekDay = {
  /** ISO 'YYYY-MM-DD' in the exchange's own calendar. */
  date: string
  /** Null on a weekday the exchange takes off. */
  day: MarketSessionDay | null
  kind: 'past' | 'now' | 'next' | 'later' | 'closed'
}

/**
 * The session running now or the last one that ended, then what follows.
 *
 * Weekends are skipped rather than drawn: nobody needs telling. A weekday past
 * the last date the broker answered for is unknown, not closed, so the list
 * stops there.
 */
export function sessionWeek(
  days: ReadonlyArray<MarketSessionDay>,
  nowMs: number,
  count = 5,
): Array<SessionWeekDay> {
  const sorted = [...days].sort((a, b) => a.openMs - b.openMs)
  if (sorted.length === 0) return []

  const byDate = new Map(sorted.map((day) => [day.date, day]))
  const first =
    sorted.filter((day) => dayStartMs(day) <= nowMs).at(-1) ?? sorted[0]
  const last = sorted[sorted.length - 1]
  const next = sorted.find((day) => dayStartMs(day) > nowMs)

  const week: Array<SessionWeekDay> = []
  for (
    let at = Date.parse(`${first.date}T00:00:00Z`);
    week.length < count;
    at += DAY_MS
  ) {
    const date = new Date(at).toISOString().slice(0, 10)
    if (date > last.date) break
    const day = byDate.get(date) ?? null
    const weekday = new Date(at).getUTCDay()
    if (!day && (weekday === 0 || weekday === 6)) continue
    week.push({ date, day, kind: kindOf(day, next, nowMs) })
  }
  return week
}

function kindOf(
  day: MarketSessionDay | null,
  next: MarketSessionDay | undefined,
  nowMs: number,
): SessionWeekDay['kind'] {
  if (!day) return 'closed'
  if (nowMs >= dayEndMs(day)) return 'past'
  if (nowMs >= dayStartMs(day)) return 'now'
  return day === next ? 'next' : 'later'
}

export type SessionAxis = {
  /** Minutes past midnight on the exchange's clock. */
  start: number
  end: number
  /** The opens and closes worth a label, left to right. */
  marks: Array<number>
}

/** One axis for every row: the earliest start to the latest end among them. */
export function sessionAxis(
  days: ReadonlyArray<MarketSessionDay>,
  timeZone: string,
): SessionAxis | null {
  if (days.length === 0) return null
  const at = (ms: number) => exchangeMinutes(ms, timeZone)
  const start = Math.min(...days.map((day) => at(dayStartMs(day))))
  const end = Math.max(...days.map((day) => at(dayEndMs(day))))
  if (end <= start) return null

  const marks = new Set<number>([start, end])
  for (const day of days) {
    marks.add(at(day.openMs))
    marks.add(at(day.closeMs))
  }
  return { start, end, marks: [...marks].sort((a, b) => a - b) }
}

/** Where an instant falls on the axis, 0 to 1. */
export function axisFraction(
  axis: SessionAxis,
  ms: number,
  timeZone: string,
): number {
  const at = exchangeMinutes(ms, timeZone)
  return Math.min(1, Math.max(0, (at - axis.start) / (axis.end - axis.start)))
}

/** '9:30' for 570. */
export function minutesLabel(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
}

function exchangeMinutes(ms: number, timeZone: string): number {
  const [hours, minutes] = formatExchangeTime(ms, timeZone)
    .split(':')
    .map(Number)
  return hours * 60 + minutes
}
