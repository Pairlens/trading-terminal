// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import i18n from '@/lib/i18n'

/** Format an ISO date or epoch-ms as a coarse relative time ("just now", "5m ago", "3h ago", "2d ago"). */
export function formatRelativeTime(when: string | number): string {
  const diff = Date.now() - new Date(when).getTime()
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 1) return i18n.t('time.justNow')
  if (minutes < 60) return i18n.t('time.minutesAgo', { n: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return i18n.t('time.hoursAgo', { n: hours })
  const days = Math.floor(hours / 24)
  return i18n.t('time.daysAgo', { n: days })
}

/** "now", "8 seconds ago", "2 minutes ago": for something that is counting. */
export function formatSecondsAgo(ms: number, language: string): string {
  const words = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return seconds < 60
    ? words.format(-seconds, 'second')
    : words.format(-Math.floor(seconds / 60), 'minute')
}

/**
 * The mirror, forwards: how long until a deadline ("in 5m", "in 3h", "in 2d").
 *
 * A prediction market's close is the one number that changes what a price
 * MEANS — 60¢ a month out and 60¢ an hour out are different bets — so the
 * event cards and the positions rows both read it. A deadline in the past
 * returns the closed reading rather than a negative one.
 */
export function formatTimeUntil(when: string | number): string {
  const diff = new Date(when).getTime() - Date.now()
  if (!Number.isFinite(diff)) return ''
  if (diff <= 0) return i18n.t('time.closed')
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return i18n.t('time.inMinutes', { n: Math.max(1, minutes) })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return i18n.t('time.inHours', { n: hours })
  return i18n.t('time.inDays', { n: Math.floor(hours / 24) })
}

/**
 * The calendar date a contract settles on, in the reader's own locale.
 *
 * The counterpart to `formatTimeUntil`, for the places that answer "when is
 * this decided" rather than "how long do I have". An order ticket is one of
 * them: a countdown beside a size field reads as urgency, and the number a
 * trader actually weighs a 68¢ price against is the date they get their
 * collateral back. The year appears only when it is not this one, which is
 * what keeps the line short enough to sit beside the outcome chip.
 */
export function formatResolutionDate(when: string | number): string {
  const date = new Date(when)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year:
      date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  })
}

/** "Dec 24, 06:00", in the reader's language, always on the 24 hour clock. */
export function shortMoment(ts: number, language: string): string {
  return new Intl.DateTimeFormat(language, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ts)
}

/** "06:00", on the reader's own clock. */
export function clockTime(ts: number, language: string): string {
  return new Intl.DateTimeFormat(language, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(ts)
}

/** "Dec 24". Days are counted in UTC, as the exchanges and the guards do. */
export function shortDay(ts: number, language: string): string {
  return new Intl.DateTimeFormat(language, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(ts)
}

/** "24 December", where the reader is. */
export const dayText = (at: number, language: string): string =>
  new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long' }).format(
    at,
  )

/** Past this, a day and a month alone would be read as the one next to now. */
const NEAR_MS = 300 * 86_400_000

/** "24 December", and "24 December 2023" when it is that long ago. */
export const dateText = (
  at: number,
  language: string,
  now = Date.now(),
): string =>
  Math.abs(at - now) < NEAR_MS
    ? dayText(at, language)
    : new Intl.DateTimeFormat(language, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(at)

/** "2h 14m": two hours in, the minutes are still the news. */
export function formatLife(ms: number): string {
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours >= 24) return `${Math.floor(hours / 24)}d`
  return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`
}
